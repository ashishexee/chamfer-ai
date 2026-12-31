import type { Request, Response } from 'express';
import {
  generateCadQueryCodeStream,
  fastSyntaxCheck,
  classifyError,
  inspectWithVision,
  checkClarification,
  enhancePrompt,
  type ParameterSchema,
  type PhaseProgress,
  type StreamCallbacks,
  type LLMResult,
} from '../services/llm';
import {
  buildValidationRepairFeedback,
  candidateRank,
  hasValidationFailure,
  selectBestCandidate,
  selectFeedbackImages,
} from '../services/cad-validation';
import {
  buildAcceptanceBlock,
  buildQaRepairFeedback,
  type QaResult,
  type ValidationContract,
} from '../services/validation-contract';
import { config, type ReasoningEffort } from '../config';
import { RETRY_TEMPLATE } from '../lib/loader';
import { expandPrompt } from '../services/prompt-expander';
import { checkVisionSupport } from '../services/vision';
import { startHeartbeat } from '../lib/heartbeat';
import {
  createSession,
  getSession,
  addMessageToSession,
  updateSession,
  deleteSession,
} from '../services/session';
import type { SessionMessage } from '../services/session';

const MAX_RETRIES = 3;
/**
 * Independent budget for vision-FIX regenerations. A model that executes fine
 * but gets rejected by the visual reviewer burns a vision-fix retry, NOT a
 * code-retry slot — so a shape problem never silently eats the attempts
 * reserved for broken/failed code.
 */
const MAX_VISION_FIXES = config.visionRetryLimit;

async function callCadServer(endpoint: string, body: Record<string, unknown>) {
  const res = await fetch(`${config.cadServerUrl}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

function sendSSE(res: Response, event: string, data: unknown) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

// Retry feedback categories that already carry their own targeted
// instructions (vision verdicts, geometry diagnostics, missing-code
// notices). These bypass the generic RETRY_TEMPLATE — re-classifying them
// would produce a mismatched "fix hint".
const TARGETED_RETRY_CATEGORIES = new Set(['VISION_FIX', 'GEOMETRY_FEEDBACK', 'QA_FEEDBACK', 'NO_CODE']);

function buildTargetedRetry(feedback: string, code: string): string {
  const codeBlock = code && code.length > 0
    ? `\n\nThe code from the previous attempt:\n\n\`\`\`python\n${code}\n\`\`\`\n`
    : '';
  return `${feedback}${codeBlock}\nFix ONLY what is broken — the smallest change possible. Return ONLY a JSON object with keys "code", "parameters", "description", "tags". No thinking text. Start with '{' and end with '}'.`;
}

/**
 * Syntax failures are mechanical: the parser has already reported the exact
 * line, column and grammar problem. Say that plainly, include the complete
 * script, and forbid a redesign — otherwise the model rewrites the model and
 * repeats the same typo.
 */
function buildSyntaxRetry(feedback: string, code: string): string {
  const codeBlock = code && code.length > 0
    ? `\n\nThe complete script that failed:\n\n\`\`\`python\n${code}\n\`\`\`\n`
    : '';
  return `The previous CadQuery script was rejected by Python's parser BEFORE it ran.

${feedback}
${codeBlock}
Fix ONLY the reported syntax error. Re-check every parenthesis, bracket and brace, every quote, and the indentation at the reported line. Keep the design, parameters and structure unchanged.

Return ONLY a JSON object with keys "code", "parameters", "description", "tags". No markdown fences around the JSON, no thinking text, no explanations. Start with '{' and end with '}'.`;
}

interface CadResult {
  success: boolean;
  error?: string;
  /** Source actually executed, with params substituted in. */
  code?: string;
  parameters?: unknown[];
  has_stl?: boolean;
  has_step?: boolean;
  has_glb?: boolean;
  stl_base64?: string;
  step_base64?: string;
  glb_base64?: string;
  validation?: {
    volume?: number;
    surface_area?: number;
    bounding_box?: { size?: number[]; min?: number[]; max?: number[] };
    is_valid?: boolean;
    brep_valid?: boolean;
    is_watertight?: boolean;
    mesh_manifold?: boolean;
    has_volume?: boolean;
    warnings?: string[];
    errors?: string[];
  };
  inspection?: {
    shape_type?: string;
    solid_count?: number;
    shell_count?: number;
    face_count?: number;
    edge_count?: number;
    vertex_count?: number;
    volume?: number;
    surface_area?: number;
    has_volume?: boolean;
    is_valid?: boolean;
    is_solid?: boolean;
    is_watertight?: boolean;
    is_closed?: boolean;
    bounding_box?: { size?: number[]; min?: number[]; max?: number[]; center?: number[] };
    center_of_mass?: number[];
    topology?: {
      betti?: { b0: number; b1: number; b2: number };
      euler_characteristic?: number;
      triangles?: number;
      vertices?: number;
      flaps_cancelled?: number;
    } | null;
    diagnostics?: Record<string, unknown>;
    qa?: QaResult;
    warnings?: string[];
    errors?: string[];
    all_clear?: boolean;
  };
  snapshots?: Record<string, string>;
  png_snapshots?: Record<string, string>;
  dim_views?: Record<string, string>;
  design?: Record<string, any> | null;
}

interface CandidateSnapshot {
  rank: number;
  code: string;
  parameters: Record<string, ParameterSchema>;
  description: string;
  tags: string[];
  rawResponse: string;
  reasoning: string;
  cadResult: CadResult;
  validation: CadResult['validation'];
  inspection: CadResult['inspection'];
  reasoningEffort?: LLMResult['reasoningEffort'];
  zeroG?: LLMResult['zeroG'];
  stats?: LLMResult['stats'];
}

export async function handleGenerate(req: Request, res: Response): Promise<void> {
  const { prompt, provider, enableVision, answers, answerList, clarificationProvider, images, sessionId, editMode, reasoningEffort } = req.body as {
    prompt?: string;
    provider?: string;
    enableVision?: boolean;
    answers?: string;
    answerList?: Array<{ question: string; answer: string }>;
    clarificationProvider?: string;
    images?: string[];
    sessionId?: string;
    editMode?: boolean;
    reasoningEffort?: string;
  };

  if (!prompt) { res.status(400).json({ error: 'Prompt is required' }); return; }
  if (provider && !config.providers[provider]) { res.status(400).json({ error: `Unknown provider: ${provider}` }); return; }

  const providerId = provider || '0g';
  const providerConfig = config.providers[providerId] || config.providers['0g'];
  const supportsVision = providerConfig.supportsVision && enableVision === true;

  // Per-request reasoning depth. Honoured only when the model advertises a
  // graded scale and the value is one it accepts; anything else silently falls
  // back to the provider default rather than sending a value the API rejects.
  const reasoningOverride: ReasoningEffort | undefined =
    reasoningEffort && providerConfig.reasoningEfforts?.includes(reasoningEffort as ReasoningEffort)
      ? (reasoningEffort as ReasoningEffort)
      : undefined;

  // Validate images if provided
  if (images && images.length > 0) {
    const visionCheck = checkVisionSupport(images, providerConfig.supportsVision);
    if (!visionCheck.valid) {
      res.status(400).json({ error: visionCheck.error });
      return;
    }
  }

  // Get or create session
  let session = sessionId ? getSession(sessionId) : undefined;
  if (!session && sessionId) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  if (!session) {
    session = createSession();
  }

  // effectivePrompt starts as raw user input — expandPrompt() runs AFTER clarifier
  let effectivePrompt = prompt;
  let validationContract: ValidationContract | null = null;

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    // Tell nginx not to buffer this response, even before its config is updated.
    'X-Accel-Buffering': 'no',
  });

  // Models that keep reasoning server-side (e.g. Muse) stream zero bytes while
  // thinking; idle heartbeats keep nginx proxy_read_timeout and the browser
  // from dropping the connection mid-generation.
  startHeartbeat(res, config.sseHeartbeatMs);

  let code = '';
  let parameters: Record<string, ParameterSchema> = {};
  let description = '';
  let tags: string[] = [];
  let rawResponse = '';
  let reasoning = '';
  let lastError = '';
  let lastErrorCategory = '';

  // ── Helper to emit structured workflow steps ──
  const step = (id: string, icon: string, label: string, detail: string, status: 'running' | 'done' | 'error' = 'running') => {
    sendSSE(res, 'step', { id, icon, label, detail, status });
  };
  const stepDone = (id: string, detail?: string) => {
    sendSSE(res, 'step', { id, status: 'done', detail });
  };
  const stepError = (id: string, detail: string) => {
    sendSSE(res, 'step', { id, status: 'error', detail });
  };

  // ── STEP 0: Clarification (skip if user already provided answers, edit mode, or follow-up in existing session) ──
  // Check if this is a follow-up in an existing session (has previous messages)
  const isFollowUp = session.messages.length > 0;
  
  if (editMode) {
    console.log(`[ROUTE] Edit mode: skipping clarifier, using previous code context`);
    step('clarify', 'help-circle', 'Edit mode', 'Using previous design context');
    stepDone('clarify', 'Proceeding with edit — previous code loaded');
  } else if (answers) {
    effectivePrompt = `${answers}\n\n${effectivePrompt}`;
    console.log(`[ROUTE] Using clarified prompt: "${effectivePrompt.slice(0, 100)}..."`);
    step('clarify', 'help-circle', 'Clarification received', 'Using your answers to refine the prompt');
    stepDone('clarify');
  } else if (isFollowUp) {
    // Skip clarification for follow-up messages in existing sessions
    // The context from previous messages is sufficient
    console.log(`[ROUTE] Follow-up in existing session (${session.messages.length} messages), skipping clarifier`);
    step('clarify', 'help-circle', 'Context preserved', 'Using previous conversation context');
    stepDone('clarify', 'Proceeding with full context');
  } else {
    step('clarify', 'help-circle', 'Checking specifications', 'Analyzing if your request needs more details');
    try {
      const clarification = await checkClarification(effectivePrompt, clarificationProvider || providerId, images);
      if (!clarification.isClear && clarification.questions.length > 0) {
        console.log(`[ROUTE] Clarification needed: ${clarification.questions.length} questions`);
        stepDone('clarify', `${clarification.questions.length} questions to refine your request`);

        // Store clarification questions in session for context tracking
        addMessageToSession(session.id, {
          role: 'system',
          content: `Clarification asked: ${clarification.questions.map(q => q.question).join(', ')}`,
          clarificationHistory: {
            questions: clarification.questions.map(q => q.question),
            answers: '',
            timestamp: Date.now(),
          },
        });

        sendSSE(res, 'clarify', {
          questions: clarification.questions,
          originalPrompt: prompt,
        });
        res.end();
        return;
      }
      stepDone('clarify', 'Request is clear — proceeding with generation');
    } catch (err) {
      console.error(`[ROUTE] Clarification check failed: ${err}`);
      stepDone('clarify', 'Proceeding with original prompt');
    }
  }

  // ── STEP 2: Enhance the request into a detailed design specification ──
  // Runs for fresh requests and for the answers turn (not edit/follow-up).
  // The original images are still attached to the generator below.
  if (!editMode && !isFollowUp) {
    step('enhance', 'sparkles', 'Enhancing the prompt', 'Turning your request into a detailed design specification');
    try {
      const enhanced = await enhancePrompt({
        prompt,
        images,
        answers,
        answerList,
        providerId: clarificationProvider || providerId,
      });
      validationContract = enhanced.contract;
      effectivePrompt = [enhanced.prompt, buildAcceptanceBlock(validationContract)]
        .filter(Boolean)
        .join('\n\n');
      console.log(
        `[ROUTE] ENHANCED PROMPT (post-enhancer, contract=${validationContract ? 'yes' : 'no'}):\n${effectivePrompt}`,
      );
      stepDone(
        'enhance',
        validationContract?.expected_topology
          ? 'Design specification + topology acceptance criteria ready'
          : 'Design specification ready',
      );
    } catch (err) {
      console.error(`[ROUTE] Enhancement failed: ${err}`);
      stepDone('enhance', 'Proceeding with the original prompt');
    }
  }

  // Fallback: expand vague prompts with default dimensions if the enhancer
  // returned the prompt unchanged (i.e. it failed).
  const expandedPrompt = expandPrompt(effectivePrompt);
  if (expandedPrompt !== effectivePrompt) {
    effectivePrompt = expandedPrompt;
    console.log(`[ROUTE] Prompt expanded: "${effectivePrompt.slice(0, 100)}..."`);
  }

  // Add user message to session with clarification context if present
  const userMessage: any = {
    role: 'user',
    content: effectivePrompt,
    images,
  };
  
  // If answers provided, store the clarification Q&A in the message
  if (answers) {
    // Find the last clarification history from session
    const lastClarification = [...session.messages].reverse().find(m => m.clarificationHistory);
    if (lastClarification?.clarificationHistory) {
      userMessage.clarificationHistory = {
        ...lastClarification.clarificationHistory,
        answers: answers,
        timestamp: Date.now(),
      };
    }
  }
  
  // Snapshot the LLM history BEFORE appending the current message, so the
  // prompt is sent exactly once (as the current user message) — capturing
  // after the append would include it here too and double-prompt the model.
  const sessionHistory: SessionMessage[] = [...session.messages];

  addMessageToSession(session.id, userMessage);

  // If edit mode, include previous code context
  let previousCodeForRetry: string | undefined;
  if (editMode && session.currentCode) {
    previousCodeForRetry = session.currentCode;
    console.log(`[ROUTE] Edit mode: including previous code (${previousCodeForRetry.length} chars)`);
  }

  // Initial analysis step
  const analyzeDetail = expandedPrompt !== prompt
    ? `Expanded "${prompt}" → "${expandedPrompt}"`
    : 'Extracting dimensions, features, and parameters from your prompt';
  step('analyze', 'search', 'Analyzing request', analyzeDetail);

  let attempt = 0;
  let visionFixes = 0;
  // Last actual visual-review verdict; undefined = vision never ran / no verdict.
  let visionPassed: boolean | undefined;
  let validationUnresolved = false;
  let qaUnresolved = false;
  let qaWarning = '';
  let currentQa: QaResult | null = null;
  let lastIsoImage: string | undefined;
  let bestCandidate: CandidateSnapshot | null = null;
  let currentRank = -1;

  while (attempt < MAX_RETRIES) {
    console.log(`[ROUTE] Attempt ${attempt + 1}/${MAX_RETRIES} (vision fixes used: ${visionFixes}/${MAX_VISION_FIXES})`);
    sendSSE(res, 'attempt', { attempt: attempt + 1, maxRetries: MAX_RETRIES });

    // Build error feedback for retry. `lastError` (not `attempt > 0`) marks a
    // retry, because vision-fix regenerations consume their own budget and
    // leave the code-attempt counter untouched.
    let errorFeedback: string | undefined;
    if (lastError) {
      if (lastErrorCategory === 'SYNTAX') {
        // The AST checker already produced a line/column/caret diagnostic.
        // Bypass classifyError so it is never downgraded to a generic hint.
        errorFeedback = buildSyntaxRetry(lastError, code);
        console.log(`[ROUTE] Retry ${attempt}: SYNTAX (parser detail)`);
      } else if (TARGETED_RETRY_CATEGORIES.has(lastErrorCategory)) {
        // Vision verdicts / geometry diagnostics / no-code notices already
        // contain targeted instructions — pass them through with the code
        // instead of re-classifying into the generic template.
        errorFeedback = buildTargetedRetry(lastError, code);
        console.log(`[ROUTE] Retry ${attempt}: ${lastErrorCategory} (targeted feedback)`);
      } else {
        const { category, hint } = classifyError(lastError);
        lastErrorCategory = category;
        errorFeedback = RETRY_TEMPLATE
          .replace('{error_message}', lastError)
          .replace('{error_class}', category)
          .replace('{hint}', hint)
          .replace('{code}', code);
        console.log(`[ROUTE] Retry ${attempt}: ${category} error`);
      }
    } else if (editMode && previousCodeForRetry && !lastError) {
      // Edit mode: include previous code as context for the first attempt
      errorFeedback = `Previous code:\n\n\`\`\`python\n${previousCodeForRetry}\n\`\`\`\n\nThe user wants to modify this design. Please update the code according to the new request: "${effectivePrompt}". Return the complete updated JSON with all fields (code, parameters, description, tags).`;
    }

    try {
      // Phase progress is available on every route retry — not just the first
      // attempt — so the analyze step never sits frozen through a long loop.
      const phaseCallbacks: StreamCallbacks = {
        onPhase: (progress: PhaseProgress) => {
          const phase = `Phase ${progress.attempt}/${progress.maxAttempts}`;
          if (progress.stage === 'context') {
            step(
              'analyze', 'search', 'Loading references',
              `${phase} · ${progress.detail ?? 'additional context'}`,
              'running',
            );
          } else {
            step(
              'analyze', 'code', 'Generating code',
              progress.stage === 'truncated'
                ? `${phase} · ${progress.detail ?? 'retrying truncated output'}`
                : phase,
              'running',
            );
          }
        },
        onReasoning: () => {},
        onContent: () => {},
        onDone: () => {},
        onError: () => {},
      };

      const feedbackImages = selectFeedbackImages({
        supportsVision,
        lastErrorCategory,
        iso: lastIsoImage,
      });
      if (!feedbackImages) lastIsoImage = undefined;

      const result = await generateCadQueryCodeStream({
        prompt: effectivePrompt,
        images,
        feedbackImages,
        sessionHistory,
        previousCode: lastError ? code : (editMode ? previousCodeForRetry : undefined),
        errorFeedback,
        repair: !!lastError,
        providerId,
        reasoningEffort: reasoningOverride,
        callbacks: !lastError ? {
          ...phaseCallbacks,
          onReasoning: (chunk) => sendSSE(res, 'reasoning', { chunk }),
          onContent: () => {},
          onDone: (r) => sendSSE(res, 'llm-done', { codeLength: r.code.length }),
          onError: (err) => sendSSE(res, 'llm-error', { error: err }),
        } : phaseCallbacks,
      });

      code = result.code;
      parameters = result.parameters;
      description = result.description;
      tags = result.tags;
      rawResponse = result.rawResponse;
      reasoning = result.reasoning;

      // Close the analyze step on every successful attempt, including retries —
      // otherwise the phase-progress detail would stay "Running" forever.
      stepDone(
        'analyze',
        lastError
          ? 'Recovered after a retry with the previous error as context'
          : 'Identified the requested geometry type and parameters',
      );

      if (!code || code.length < 20) {
        lastError = 'Your previous response did not contain valid Python code in the "code" field. Output ONLY a JSON object where "code" is a complete CadQuery Python script (as a JSON string).';
        lastErrorCategory = 'NO_CODE';
        stepError('generate', 'No Python code found in response');
        sendSSE(res, 'retry', { reason: lastError, category: 'NO_CODE', hint: 'Output JSON with a valid "code" field.' });
        attempt++;
        continue;
      }

      step('generate', 'code', 'Writing CadQuery code', `Drafting parametric Python script with ${Object.keys(parameters).length} adjustable parameters`);
      stepDone('generate', 'CadQuery script ready');

      // ── FAST AST SYNTAX CHECK ──
      step('syntax', 'shield-check', 'Checking syntax', 'Validating Python code before execution');
      const astResult = await fastSyntaxCheck(code);
      if (!astResult.valid) {
        const syntaxDetail = astResult.error || 'Syntax check failed';
        // A broken/missing checker is an infrastructure problem, not a defect
        // in the model's code. Do not burn a repair attempt (or tell the model
        // to "fix syntax") — hand the code to the sandbox, which validates it.
        const checkerUnavailable = /^(Python syntax checker failed|Failed to run Python AST check|Python syntax check timed out)/.test(syntaxDetail);
        if (checkerUnavailable) {
          console.warn(`[ROUTE] AST checker unavailable: ${syntaxDetail.replace(/\n/g, ' | ').slice(0, 300)}`);
          stepDone('syntax', 'AST checker unavailable — the sandbox will validate instead');
        } else {
          lastError = syntaxDetail;
          lastErrorCategory = 'SYNTAX';
          // Keep the whole line/column/caret diagnostic. The timeline is
          // collapsed by default, so show it in full when the user expands
          // the failed step.
          stepError('syntax', lastError.slice(0, 1000));
          console.log(`[ROUTE] AST check failed: ${lastError.replace(/\n/g, ' | ').slice(0, 400)}`);
          sendSSE(res, 'retry', {
            reason: lastError,
            category: 'SYNTAX',
            hint: 'Fix the Python syntax at the reported line and column.',
            attempt: attempt + 1,
          });
          attempt++;
          continue;
        }
      } else {
        stepDone('syntax', 'Python syntax is valid');
      }

      // ── Execute on CAD server ──
      const wantSvgSnapshots = attempt === 0 || attempt === MAX_RETRIES - 1;
      const wantPngSnapshots = supportsVision;
      step('execute', 'cpu', 'Executing CadQuery', `Running code in sandbox${wantPngSnapshots ? ' and rendering snapshots for visual inspection' : ''}`);
      sendSSE(res, 'executing', {
        message: `Executing CadQuery...${wantPngSnapshots ? ' (with visual inspection)' : wantSvgSnapshots ? ' (rendering snapshots)' : ''}`,
        visionEnabled: supportsVision,
      });

      const cadResult = await callCadServer('/execute', {
        code,
        render_snapshots: wantSvgSnapshots,
        render_png: wantPngSnapshots,
        render_dim_views: true,
        qa_contract: validationContract,
      }) as CadResult;

      console.log(`[ROUTE] CAD result: success=${cadResult.success}`);

      if (!cadResult.success) {
        const errorMsg = cadResult.error || 'Unknown execution error';
        const { category, hint } = classifyError(errorMsg);
        lastError = errorMsg;
        lastErrorCategory = category;
        stepError('execute', `${category}: ${errorMsg.slice(0, 80)}`);
        console.log(`[ROUTE] Error [${category}]: ${errorMsg.slice(0, 120)}`);
        sendSSE(res, 'retry', { reason: errorMsg, category, hint, attempt: attempt + 1 });
        attempt++;
        continue;
      }

      stepDone('execute', 'CadQuery executed successfully');
      lastIsoImage = supportsVision ? cadResult.png_snapshots?.iso : undefined;

      // ── Execution succeeded — check validation + inspection ──
      step('inspect', 'ruler', 'Inspecting geometry', `Checking volume, dimensions, faces, and B-rep validity`);
      const validation = cadResult.validation;
      const inspection = cadResult.inspection;
      const validationFeedback = buildValidationRepairFeedback(validation, inspection);
      const hasGeometryFailure = hasValidationFailure(validation, inspection);
      if (!hasGeometryFailure) validationUnresolved = false;
      const kinWarnings: string[] = Array.isArray(cadResult.design?.kinematics?.warnings)
        ? cadResult.design!.kinematics!.warnings
        : [];
      const designFeedback = kinWarnings.length > 0
        ? `Kinematics warnings:\n- ${kinWarnings.join('\n- ')}`
        : '';

      currentRank = candidateRank(validation, inspection, inspection?.qa);
      if (currentRank >= 0) {
        bestCandidate = selectBestCandidate(bestCandidate, {
          rank: currentRank,
          code,
          parameters,
          description,
          tags,
          rawResponse,
          reasoning,
          cadResult,
          validation,
          inspection,
          reasoningEffort: result.reasoningEffort,
          zeroG: result.zeroG,
          stats: result.stats,
        });
      }

      if (inspection) {
        sendSSE(res, 'inspection', { inspection, visionEnabled: supportsVision });
      }
      stepDone('inspect', inspection
        ? `Valid ${inspection.shape_type?.toLowerCase() || 'solid'}, ${inspection.face_count} faces, ${inspection.bounding_box?.size?.map((s: number) => `${s.toFixed(1)}mm`).join('x') || 'unknown'}`
        : 'Inspection complete');

      // Stream SVG snapshots
      if (cadResult.snapshots && Object.keys(cadResult.snapshots).length > 0) {
        step('snapshots', 'camera', 'Rendering snapshots', 'Generating multi-view SVG renders');
        sendSSE(res, 'snapshots', { snapshots: cadResult.snapshots });
        stepDone('snapshots', `${Object.keys(cadResult.snapshots).length} views rendered`);
      }

      // Stream 2D dimensional views
      if (cadResult.dim_views && Object.keys(cadResult.dim_views).length > 0) {
        step('dimviews', 'ruler', 'Drawing dimensional views', 'Projecting top/front/side outlines');
        sendSSE(res, 'dim-views', { dimViews: cadResult.dim_views });
        stepDone('dimviews', `${Object.keys(cadResult.dim_views).length} orthographic views with dimensions`);
      }

      currentQa = (inspection?.qa as QaResult | undefined) ?? null;

      // Check hard validation failures (warnings/advisories never trigger repair)
      if (hasGeometryFailure || designFeedback) {
        if (attempt < MAX_RETRIES - 1) {
          console.log(`[ROUTE] Validation issues — feeding back to LLM`);
          step('repair', 'wrench', 'Repairing model', `Fixing ${inspection?.errors?.length || validation?.errors?.length || 0} geometry issues and retrying`);
          lastError = [validationFeedback, designFeedback].filter(Boolean).join('\n\n');
          lastErrorCategory = 'GEOMETRY_FEEDBACK';
          sendSSE(res, 'validation-warning', {
            warnings: validation?.warnings || [],
            errors: validation?.errors || [],
            inspection,
          });
          stepDone('repair', 'Repair instructions sent — retrying');
          attempt++;
          continue;
        }

        validationUnresolved = true;
        step('repair', 'wrench', 'Repairing model', 'Validation still reports issues after the retry budget', 'error');
        stepError('repair', validationFeedback.slice(0, 300));
        sendSSE(res, 'validation-warning', {
          warnings: validation?.warnings || [],
          errors: validation?.errors || [],
          inspection,
        });
      }

      // Reference-free topology QA: only meaningful when the solid is valid.
      // Mismatch is NOT a validity failure — it may drive repair + surface warnings.
      const qa = !hasGeometryFailure ? currentQa : null;
      const qaFailed = qa?.enabled === true && qa.passed === false;
      if (!qaFailed) {
        qaUnresolved = false;
        qaWarning = '';
      } else if (qa) {
        qaWarning = (qa.failures || []).join('; ');
        if (attempt < MAX_RETRIES - 1) {
          console.log(`[ROUTE] Topology QA mismatch — feeding back to LLM: ${qaWarning.slice(0, 160)}`);
          step('repair', 'wrench', 'Repairing model', 'Fixing topology QA mismatches and retrying');
          lastError = buildQaRepairFeedback(qa);
          lastErrorCategory = 'QA_FEEDBACK';
          sendSSE(res, 'validation-warning', {
            warnings: qa.failures || [],
            inspection,
          });
          stepDone('repair', 'QA repair instructions sent — retrying');
          attempt++;
          continue;
        }
        qaUnresolved = true;
        step('repair', 'wrench', 'Repairing model', 'Topology QA still reports mismatches after the retry budget', 'error');
        stepError('repair', qaWarning.slice(0, 300));
        sendSSE(res, 'validation-warning', {
          warnings: qa.failures || [],
          inspection,
        });
      }

      // ── VISUAL INSPECTION (own retry budget, separate from code retries) ──
      if (supportsVision && cadResult.png_snapshots && Object.keys(cadResult.png_snapshots).length > 0) {
        step('vision', 'eye', 'Visual inspection', 'Model reviewing rendered snapshots to verify correctness');
        sendSSE(res, 'vision-check', { message: 'Visually inspecting rendered model...' });

        const visionResult = await inspectWithVision(
          effectivePrompt,
          code,
          cadResult.png_snapshots,
          inspection,
          providerId,
        );

        sendSSE(res, 'vision-result', {
          needsFix: visionResult.needsFix,
          feedback: visionResult.feedback,
        });

        // Record the ACTUAL verdict — delivery honesty depends on it, not on
        // whether vision merely ran.
        visionPassed = !visionResult.needsFix;

        if (visionResult.needsFix && visionFixes < MAX_VISION_FIXES) {
          console.log(`[ROUTE] Vision inspection: NEEDS_FIX (${visionFixes + 1}/${MAX_VISION_FIXES}) — ${visionResult.feedback.slice(0, 120)}`);
          step('vision', 'eye', 'Visual inspection', `Model found issues: ${visionResult.feedback.slice(0, 60)}`, 'error');
          lastError = `Visual inspection found issues with your model:\n${visionResult.feedback}\n\nThe rendered snapshots show that the model doesn't fully match the user's request. Fix the code and return the complete updated JSON.`;
          lastErrorCategory = 'VISION_FIX';
          visionFixes++;
          continue;
        }

        if (visionResult.needsFix) {
          // Vision budget exhausted — deliver, but honestly flagged.
          console.log(`[ROUTE] Vision inspection: NEEDS_FIX — budget exhausted, delivering unverified`);
          step('vision', 'eye', 'Visual inspection', `Model found issues: ${visionResult.feedback.slice(0, 60)}`, 'error');
          sendSSE(res, 'validation-warning', {
            message: `⚠️ Visual check flagged unresolved issues: ${visionResult.feedback}`,
          });
        } else {
          stepDone('vision', 'Model confirmed the render looks correct');
          console.log(`[ROUTE] Vision inspection: PASSED`);
        }
      }

      // ── SUCCESS ──
      const delivered = bestCandidate && bestCandidate.rank > currentRank ? bestCandidate : null;
      const deliveredCad = delivered?.cadResult ?? cadResult;
      const finalCode = delivered?.code ?? code;
      const finalParameters = delivered?.parameters ?? parameters;
      const finalDescription = delivered?.description ?? description;
      const finalTags = delivered?.tags ?? tags;
      const finalRawResponse = delivered?.rawResponse ?? rawResponse;
      const finalReasoning = delivered?.reasoning ?? reasoning;
      const finalValidation = delivered?.validation ?? validation;
      const finalInspection = delivered?.inspection ?? inspection;

      // Update session with the delivered candidate's code and parameters
      updateSession(session.id, {
        currentCode: finalCode,
        currentParameters: finalParameters,
        currentDescription: finalDescription,
        currentTags: finalTags,
      });
      addMessageToSession(session.id, {
        role: 'assistant',
        content: finalRawResponse,
        code: finalCode,
        parameters: finalParameters,
        inspection: finalInspection,
      });

      step('deliver', 'package-check', 'Preparing deliverables', 'Packaging STEP, STL, GLB, and snapshots for download');
      console.log(`[ROUTE] SUCCESS on attempt ${attempt + 1}${supportsVision ? (visionPassed ? ' (vision-verified)' : ' (vision NOT verified)') : ''}${delivered ? ' (delivered earlier best valid attempt)' : ''}`);
      stepDone('deliver', 'Files packaged and ready');

      const finalQa = (finalInspection as any)?.qa ?? currentQa;
      const finalQaFailed = finalQa?.enabled === true && finalQa?.passed === false;
      const unresolvedFields: Record<string, unknown> = {};
      const unresolvedWarnings: string[] = [];
      if (!delivered && validationUnresolved) {
        unresolvedFields.validationUnresolved = true;
        unresolvedWarnings.push(
          `Geometry validation still reports unresolved issues: ${validationFeedback.replace(/\s+/g, ' ').slice(0, 300)}`,
        );
      }
      if (finalQaFailed || (!delivered && qaUnresolved)) {
        unresolvedFields.qaUnresolved = true;
        const failureText = Array.isArray(finalQa?.failures) && finalQa.failures.length > 0
          ? finalQa.failures.join('; ')
          : qaWarning;
        unresolvedWarnings.push(
          `Topology QA still reports mismatches: ${failureText.replace(/\s+/g, ' ').slice(0, 300)}`,
        );
      }
      if (unresolvedWarnings.length > 0) {
        unresolvedFields.warning = unresolvedWarnings.join(' ');
      }

      sendSSE(res, 'done', {
        success: true,
        sessionId: session.id,
        code: finalCode,
        parameters: finalParameters,
        description: finalDescription,
        tags: finalTags,
        message: finalRawResponse,
        reasoning: finalReasoning,
        provider: providerId,
        reasoningEffort: delivered?.reasoningEffort ?? result.reasoningEffort,
        hasStl: deliveredCad.has_stl,
        hasStep: deliveredCad.has_step,
        hasGlb: deliveredCad.has_glb,
        stlBase64: deliveredCad.stl_base64,
        stepBase64: deliveredCad.step_base64,
        glbBase64: deliveredCad.glb_base64,
        validation: finalValidation,
        inspection: finalInspection,
        qa: finalQa,
        validationContract,
        snapshots: deliveredCad.snapshots || {},
        dimViews: deliveredCad.dim_views || {},
        design: deliveredCad.design ?? null,
        // True only when the vision reviewer explicitly passed this model —
        // not merely when a vision-capable provider ran the check.
        visionVerified: delivered ? false : visionPassed === true,
        ...unresolvedFields,
        ...((delivered?.zeroG ?? result.zeroG) ? { zeroG: delivered?.zeroG ?? result.zeroG } : {}),
        ...((delivered?.stats ?? result.stats) ? { stats: delivered?.stats ?? result.stats } : {}),
      });
      res.end();
      return;

    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(`[ROUTE] Error: ${msg}`);
      sendSSE(res, 'error', { error: msg });
      res.end();
      return;
    }
  }

  // ── All retries exhausted ──
  if (bestCandidate) {
    console.log(`[ROUTE] Returning best valid attempt after ${MAX_RETRIES} attempts. Last error: ${lastErrorCategory}`);
    const bc = bestCandidate;
    if (bc.inspection) sendSSE(res, 'inspection', { inspection: bc.inspection });
    if (bc.cadResult.snapshots) sendSSE(res, 'snapshots', { snapshots: bc.cadResult.snapshots });
    if (bc.cadResult.dim_views) sendSSE(res, 'dim-views', { dimViews: bc.cadResult.dim_views });

    updateSession(session.id, {
      currentCode: bc.code,
      currentParameters: bc.parameters,
      currentDescription: bc.description,
      currentTags: bc.tags,
    });
    addMessageToSession(session.id, {
      role: 'assistant',
      content: bc.rawResponse,
      code: bc.code,
      parameters: bc.parameters,
      inspection: bc.inspection,
      error: lastError,
      errorCategory: lastErrorCategory,
    });

    step('deliver', 'package-check', 'Preparing deliverables', 'Packaging best valid attempt');
    stepDone('deliver', 'Best valid attempt packaged');

    sendSSE(res, 'done', {
      success: true,
      sessionId: session.id,
      code: bc.code,
      parameters: bc.parameters,
      description: bc.description,
      tags: bc.tags,
      message: bc.rawResponse,
      reasoning: bc.reasoning,
      provider: providerId,
      bestEffort: true,
      warning: 'Delivered the best valid attempt after later attempts failed.',
      hasStl: bc.cadResult.has_stl,
      hasStep: bc.cadResult.has_step,
      hasGlb: bc.cadResult.has_glb,
      stlBase64: bc.cadResult.stl_base64,
      stepBase64: bc.cadResult.step_base64,
      glbBase64: bc.cadResult.glb_base64,
      validation: bc.validation,
      inspection: bc.inspection,
      qa: (bc.inspection as any)?.qa ?? null,
      validationContract,
      snapshots: bc.cadResult.snapshots || {},
      dimViews: bc.cadResult.dim_views || {},
      design: bc.cadResult.design ?? null,
      visionVerified: false,
      ...(bc.reasoningEffort ? { reasoningEffort: bc.reasoningEffort } : {}),
      ...(bc.zeroG ? { zeroG: bc.zeroG } : {}),
      ...(bc.stats ? { stats: bc.stats } : {}),
    });
  } else if (code) {
    console.log(`[ROUTE] Returning best-effort result after ${MAX_RETRIES} attempts. Last error: ${lastErrorCategory}`);
    let bestEffortData: any = {};
    try {
      const finalResult = await callCadServer('/execute', {
        code,
        render_snapshots: true,
        render_png: false,
        render_dim_views: true,
        qa_contract: validationContract,
      }) as CadResult;
      if (finalResult.success) {
        bestEffortData = {
          hasStl: finalResult.has_stl,
          hasStep: finalResult.has_step,
          hasGlb: finalResult.has_glb,
          stlBase64: finalResult.stl_base64,
          stepBase64: finalResult.step_base64,
          glbBase64: finalResult.glb_base64,
          parameters: finalResult.parameters || [],
          validation: finalResult.validation,
          inspection: finalResult.inspection,
          snapshots: finalResult.snapshots || {},
          dimViews: finalResult.dim_views || {},
          design: finalResult.design ?? null,
        };
        if (finalResult.inspection) sendSSE(res, 'inspection', { inspection: finalResult.inspection });
        if (finalResult.snapshots) sendSSE(res, 'snapshots', { snapshots: finalResult.snapshots });
        if (finalResult.dim_views) sendSSE(res, 'dim-views', { dimViews: finalResult.dim_views });
      }
    } catch {}

    // Update session even for best-effort
    updateSession(session.id, {
      currentCode: code,
      currentParameters: parameters,
      currentDescription: description,
      currentTags: tags,
    });
    addMessageToSession(session.id, {
      role: 'assistant',
      content: rawResponse,
      code,
      parameters,
      error: lastError,
      errorCategory: lastErrorCategory,
    });

    step('deliver', 'package-check', 'Preparing deliverables', 'Packaging best-effort result');
    stepDone('deliver', 'Best-effort deliverables packaged');

    sendSSE(res, 'done', {
      success: true,
      sessionId: session.id,
      code,
      parameters,
      description,
      tags,
      message: rawResponse,
      reasoning,
      provider: providerId,
      bestEffort: true,
      warning: lastErrorCategory === 'SYNTAX'
        ? `The generated code still has a Python syntax error after ${MAX_RETRIES} attempts: ${lastError.replace(/\s+/g, ' ').slice(0, 300)}`
        : `Model generated but had issues after ${MAX_RETRIES} attempts. Last error category: ${lastErrorCategory}.`,
      validationContract,
      ...bestEffortData,
    });
  } else {
    sendSSE(res, 'error', { error: `Failed after ${MAX_RETRIES} attempts. Last error: ${lastError}` });
  }
  res.end();
}

export async function handleUpdateParams(req: Request, res: Response): Promise<void> {
  try {
    const { code, params, qaContract, color_overrides } = req.body as {
      code?: string;
      params?: Record<string, number>;
      qaContract?: ValidationContract | null;
      color_overrides?: Record<string, string>;
    };
    if (!code) { res.status(400).json({ error: 'Code is required' }); return; }
    if (!params && !color_overrides) { res.status(400).json({ error: 'Params are required' }); return; }

    console.log(`[PARAMS] Updating with params: ${JSON.stringify(params ?? {})}${color_overrides ? ' (color overrides)' : ''}`);
    const cadResult = await callCadServer('/update-params', {
      code,
      params: params ?? {},
      ...(color_overrides ? { color_overrides } : {}),
      render_snapshots: true,
      render_png: false,
      render_dim_views: true,
      qa_contract: qaContract ?? null,
    }) as CadResult;
    console.log(`[PARAMS] CAD result: success=${cadResult.success}, has_stl=${cadResult.has_stl}, has_step=${cadResult.has_step}`);

    if (!cadResult.success) {
      console.log(`[PARAMS] Error: ${cadResult.error}`);
      res.status(500).json({ success: false, error: cadResult.error });
      return;
    }

    res.json({
      success: true,
      // Echo the substituted source so the client's code preview tracks the model.
      code: cadResult.code,
      parameters: cadResult.parameters || [],
      hasStl: cadResult.has_stl, hasStep: cadResult.has_step, hasGlb: cadResult.has_glb,
      stlBase64: cadResult.stl_base64, stepBase64: cadResult.step_base64, glbBase64: cadResult.glb_base64,
      validation: cadResult.validation,
      inspection: cadResult.inspection,
      snapshots: cadResult.snapshots || {},
      dimViews: cadResult.dim_views || {},
      design: cadResult.design ?? null,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`[PARAMS] Exception: ${msg}`);
    res.status(500).json({ success: false, error: msg });
  }
}

export function handleListProviders(_req: Request, res: Response): void {
  const providers = Object.entries(config.providers).map(([id, p]) => ({
    id,
    name: p.name || id,
    model: p.model,
    hasKey: !!p.apiKey,
    supportsVision: p.supportsVision,
    maxContextTokens: p.maxContextTokens,
    isZeroG: p.isZeroG || false,
    // Graded reasoning scale, when the model exposes one. Absent means the UI
    // should render no reasoning control for this model.
    reasoningEfforts: p.reasoningEfforts,
    defaultReasoningEffort: p.reasoningEffort,
  }));
  res.json({ providers });
}

// ─── Session Management Endpoints ──────────────────────────────────────

export function handleGetSession(req: Request, res: Response): void {
  const { id } = req.params;
  const session = getSession(id);
  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  res.json({
    id: session.id,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    messages: session.messages,
    currentCode: session.currentCode,
    currentDescription: session.currentDescription,
    currentTags: session.currentTags,
  });
}

export function handleDeleteSession(req: Request, res: Response): void {
  const { id } = req.params;
  const deleted = deleteSession(id);
  if (deleted) {
    res.json({ success: true, message: 'Session deleted' });
  } else {
    res.status(404).json({ error: 'Session not found' });
  }
}

// ─── Standalone Clarification Endpoint ─────────────────────────────────

export async function handleClarify(req: Request, res: Response): Promise<void> {
  const { prompt, provider, images } = req.body as {
    prompt?: string;
    provider?: string;
    images?: string[];
  };

  if (!prompt) { res.status(400).json({ error: 'Prompt is required' }); return; }
  if (provider && !config.providers[provider]) { res.status(400).json({ error: `Unknown provider: ${provider}` }); return; }
  const providerId = provider || '0g';

  try {
    console.log(`[CLARIFY] Checking: "${prompt}" with provider: ${providerId}`);
    const clarification = await checkClarification(prompt, providerId, images);
    console.log(`[CLARIFY] Result: is_clear=${clarification.isClear}, questions=${clarification.questions.length}`);
    res.json({
      isClear: clarification.isClear,
      questions: clarification.questions,
      needsClarification: !clarification.isClear && clarification.questions.length > 0,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`[CLARIFY] Exception: ${msg}`);
    res.status(500).json({ error: msg });
  }
}
