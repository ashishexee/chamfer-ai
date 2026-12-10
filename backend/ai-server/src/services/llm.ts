import OpenAI from 'openai';
import { spawn } from 'child_process';
import { config, type ProviderConfig, type ReasoningEffort } from '../config';
import { buildPromptWithRefs, validateRequestedFiles } from '../lib/loader';
import { CLARIFIER_SYSTEM_PROMPT } from './clarifier-prompt';
import { ENHANCER_SYSTEM_PROMPT } from './enhancer-prompt';
import { getProviderDispatcher, startFirstByteWatchdog, isAbortError, isProviderTimeout } from '../lib/http';

/**
 * `reasoning_effort` for a provider call. A per-request override — the level the
 * user picked in the UI — wins when present; otherwise the provider's configured
 * default applies. Providers declaring neither send no parameter at all.
 */
function reasoningParams(
  provider: ProviderConfig,
  override?: ReasoningEffort,
): Record<string, string> {
  const effort = override ?? provider.reasoningEffort;
  return effort ? { reasoning_effort: effort } : {};
}

const EFFORT_LADDER: ReasoningEffort[] = ['max', 'xhigh', 'high', 'medium', 'low', 'minimal'];

/** Next lower reasoning level, or undefined when the model has no lower gear. */
export function lowerReasoningEffort(effort?: ReasoningEffort): ReasoningEffort | undefined {
  if (!effort) return undefined;
  const idx = EFFORT_LADDER.indexOf(effort);
  return idx >= 0 && idx < EFFORT_LADDER.length - 1 ? EFFORT_LADDER[idx + 1] : undefined;
}

/** A 400/422 that names reasoning_effort means the model rejects that level. */
export function isEffortRejection(err: any, effort?: ReasoningEffort): boolean {
  if (!effort) return false;
  const status = err?.status ?? err?.response?.status;
  const message = String(err?.message ?? '');
  const param = String(err?.param ?? err?.error?.param ?? '');
  return (
    (status === 400 || status === 422) &&
    (/effort/i.test(message) || /reasoning_effort/i.test(message) || param === 'reasoning_effort')
  );
}

/** A provider that doesn't understand max_tokens (or wants max_completion_tokens). */
export function isMaxTokensRejection(err: any): boolean {
  const status = err?.status ?? err?.response?.status;
  const message = String(err?.message ?? '');
  const param = String(err?.param ?? err?.error?.param ?? '');
  return (
    (status === 400 || status === 422) &&
    (/max_(completion_)?tokens/i.test(message) ||
      param === 'max_tokens' ||
      param === 'max_completion_tokens')
  );
}

/** Streaming errors that must NOT be retried — the provider is wedged/dead. */
class FatalStreamError extends Error {}

// ─── JSON Response Extraction ────────────────────────────────────────

export interface CadQueryResult {
  code: string | null;
  parameters: Record<string, ParameterSchema>;
  description: string;
  tags: string[];
  context_needed?: string[];
  reason?: string;
}

export interface ParameterSchema {
  type: 'int' | 'float' | 'bool' | 'string' | 'enum' | 'color';
  default: number | string | boolean;
  min?: number;
  max?: number;
  step?: number;
  description?: string;
  options?: string[];
}

export function extractJSONFromResponse(text: string): { data: CadQueryResult | null; error: string | null } {
  // Strip markdown fences if present
  let clean = text.trim();
  
  // Remove ```json or ``` fences
  const jsonFenceMatch = clean.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```\s*$/);
  if (jsonFenceMatch) {
    clean = jsonFenceMatch[1].trim();
  }
  
  // Strategy 1: Try to parse as-is first (sometimes it works)
  try {
    const parsed = JSON.parse(clean);
    
    // Handle context_needed responses (progressive loading)
    if (parsed.context_needed && Array.isArray(parsed.context_needed)) {
      return {
        data: {
          code: parsed.code || null,
          parameters: parsed.parameters || {},
          description: parsed.description || '',
          tags: parsed.tags || [],
          context_needed: parsed.context_needed,
          reason: parsed.reason || '',
        },
        error: null,
      };
    }
    
    // Handle normal code responses
    if (parsed.code && typeof parsed.code === 'string' && parsed.parameters && typeof parsed.parameters === 'object') {
      return {
        data: {
          code: parsed.code,
          parameters: parsed.parameters || {},
          description: parsed.description || '',
          tags: parsed.tags || [],
        },
        error: null,
      };
    }
  } catch {
    // Continue to strategy 2
  }
  
  // Strategy 2: Extract code block and reconstruct JSON
  // This is more robust for LLM-generated code with special characters
  const reconstructed = extractAndReconstructJSON(clean);
  if (reconstructed) {
    return {
      data: reconstructed,
      error: null,
    };
  }
  
  // Strategy 3: Find first { and last } and try standard repair
  const firstBrace = clean.indexOf('{');
  const lastBrace = clean.lastIndexOf('}');
  
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return { data: null, error: 'No JSON object found in response' };
  }
  
  let jsonStr = clean.slice(firstBrace, lastBrace + 1);
  
  // Try to repair common LLM JSON errors
  // Remove trailing commas before } or ]
  jsonStr = jsonStr.replace(/,(\s*[}\]])/g, '$1');
  
  // Fix single quotes used as JSON string delimiters (common LLM mistake)
  jsonStr = jsonStr.replace(/'([^']*)':/g, '"$1":');
  
  try {
    const parsed = JSON.parse(jsonStr);
    
    // Validate required fields
    if (!parsed.code || typeof parsed.code !== 'string') {
      return { data: null, error: 'Missing or invalid "code" field in JSON' };
    }
    if (!parsed.parameters || typeof parsed.parameters !== 'object') {
      return { data: null, error: 'Missing or invalid "parameters" field in JSON' };
    }
    
    return {
      data: {
        code: parsed.code,
        parameters: parsed.parameters || {},
        description: parsed.description || '',
        tags: parsed.tags || [],
      },
      error: null,
    };
  } catch (e) {
    return { data: null, error: `JSON parse error: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/**
 * Robust extraction: finds the code block by looking for the "parameters" key that follows it,
 * then reconstructs valid JSON from the parts.
 */
function extractAndReconstructJSON(text: string): CadQueryResult | null {
  try {
    // Find the code key
    const codeKeyMatch = text.match(/"code"\s*:\s*/);
    if (!codeKeyMatch) return null;
    
    const codeStart = text.indexOf(codeKeyMatch[0]) + codeKeyMatch[0].length;
    
    // Find the parameters key that follows the code
    const paramsKeyMatch = text.match(/",\s*"parameters"\s*:/);
    if (!paramsKeyMatch) return null;
    
    const codeEnd = text.indexOf(paramsKeyMatch[0], codeStart);
    if (codeEnd === -1) return null;
    
    // Extract the raw code string (between code key and parameters key)
    // The code starts after the opening quote and ends before the closing quote
    let rawCode = text.slice(codeStart, codeEnd + 1); // +1 to include the closing quote
    
    // Remove surrounding quotes if present
    if (rawCode.startsWith('"')) rawCode = rawCode.slice(1);
    if (rawCode.endsWith('"')) rawCode = rawCode.slice(0, -1);
    
    // Unescape JSON sequences to get actual code
    const code = rawCode
      .replace(/\\n/g, '\n')
      .replace(/\\t/g, '\t')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
    
    // Extract parameters object - find the matching closing brace
    const paramsStart = text.indexOf(paramsKeyMatch[0]) + paramsKeyMatch[0].length - 1; // -1 to include the {
    // Find the matching } by counting braces
    let braceCount = 1;
    let paramsEnd = paramsStart + 1;
    while (braceCount > 0 && paramsEnd < text.length) {
      if (text[paramsEnd] === '{') braceCount++;
      else if (text[paramsEnd] === '}') braceCount--;
      else if (text[paramsEnd] === '"') {
        // Skip string content
        paramsEnd++;
        while (paramsEnd < text.length && text[paramsEnd] !== '"') {
          if (text[paramsEnd] === '\\') paramsEnd++;
          paramsEnd++;
        }
      }
      paramsEnd++;
    }
    
    const paramsStr = text.slice(paramsStart, paramsEnd);
    let parameters = {};
    try {
      parameters = JSON.parse(paramsStr);
    } catch {
      // Try to extract with simple regex if parsing fails
      const simpleMatch = paramsStr.match(/\{[\s\S]*\}/);
      if (simpleMatch) {
        try {
          parameters = JSON.parse(simpleMatch[0]);
        } catch {
          parameters = {};
        }
      }
    }
    
    // Extract description
    const descMatch = text.slice(paramsEnd).match(/"description"\s*:\s*"([^"]*(?:\\.[^"]*)*)"/);
    const description = descMatch ? descMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"') : '';
    
    // Extract tags
    const tagsMatch = text.slice(paramsEnd).match(/"tags"\s*:\s*(\[[\s\S]*?\])/);
    let tags: string[] = [];
    if (tagsMatch) {
      try {
        tags = JSON.parse(tagsMatch[1]);
      } catch {
        tags = [];
      }
    }
    
    return {
      code,
      parameters,
      description,
      tags,
    };
  } catch {
    return null;
  }
}

// ─── Fast AST Syntax Check ──────────────────────────────────────────

export interface ASTCheckResult {
  valid: boolean;
  error?: string;
}

/** Shape the Python checker prints as JSON. */
interface PythonSyntaxErrorPayload {
  valid: boolean;
  msg?: string | null;
  line?: number | null;
  offset?: number | null;
  text?: string | null;
}

/**
 * Turn a Python SyntaxError into the detail a model can actually act on:
 * the parser message, the line/column, the offending source line and a caret.
 *
 * The old checker only kept the text after "SyntaxError:", which reduced a
 * real failure to "invalid syntax" (or worse, a bare traceback header) and
 * made the retry prompt useless.
 */
export function formatPythonSyntaxError(input: {
  msg?: string | null;
  line?: number | null;
  offset?: number | null;
  text?: string | null;
}): string {
  const msg = (input.msg || 'Invalid Python syntax').trim();
  const line = typeof input.line === 'number' && input.line > 0 ? input.line : undefined;
  const offset = typeof input.offset === 'number' && input.offset > 0 ? input.offset : undefined;

  if (!line) return `Python SyntaxError: ${msg}`;

  const where = offset ? `Line ${line}, column ${offset}:` : `Line ${line}:`;
  const header = `Python SyntaxError: ${msg}\n${where}`;
  if (!input.text) return header;

  const sourceLine = input.text.replace(/\r?\n$/, '').replace(/\t/g, '    ');
  const column = Math.max(1, Math.min(offset ?? 1, sourceLine.length + 1));
  // Expand tabs before measuring so the caret lines up with the printed source.
  const caretPad = sourceLine.slice(0, column - 1).length;
  const lineLabel = String(line).padStart(4, ' ');
  const blank = ' '.repeat(lineLabel.length);

  return `${header}\n\n${lineLabel} | ${sourceLine}\n${blank} | ${' '.repeat(caretPad)}^`;
}

export async function fastSyntaxCheck(code: string): Promise<ASTCheckResult> {
  return new Promise((resolve) => {
    const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
    // Read the code from stdin instead of embedding it in a `-c` string.
    // The old wrapper broke on triple-quoted strings, doubled every backslash,
    // and hit Windows' ~32K command-line limit on large scripts — all of which
    // surfaced as bogus syntax errors. stdin has none of those limits.
    const script = `import ast, json, sys
src = sys.stdin.read()
try:
    ast.parse(src)
    sys.stdout.write(json.dumps({"valid": True}))
except SyntaxError as e:
    sys.stdout.write(json.dumps({
        "valid": False,
        "msg": e.msg,
        "line": e.lineno,
        "offset": e.offset,
        "text": e.text,
    }))
    sys.exit(1)
except Exception as e:
    sys.stdout.write(json.dumps({
        "valid": False,
        "msg": str(e),
        "line": None,
        "offset": None,
        "text": None,
    }))
    sys.exit(1)
`;
    const python = spawn(pythonCmd, ['-I', '-c', script], { windowsHide: true });

    let stdout = '';
    let stderr = '';
    let settled = false;
    let timer: NodeJS.Timeout | undefined;
    const finish = (result: ASTCheckResult) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(result);
    };

    timer = setTimeout(() => {
      try { python.kill(); } catch { /* already gone */ }
      finish({ valid: false, error: 'Python syntax check timed out after 8s.' });
    }, 8000);
    timer.unref?.();

    python.stdout.on('data', (data) => { stdout += data.toString(); });
    python.stderr.on('data', (data) => { stderr += data.toString(); });
    // A killed/failed child can close stdin while we are still writing.
    python.stdin.on('error', () => { /* surfaced via close/error below */ });

    python.on('close', (exitCode) => {
      const raw = stdout.trim();
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as PythonSyntaxErrorPayload;
          if (parsed.valid) {
            finish({ valid: true });
          } else {
            finish({ valid: false, error: formatPythonSyntaxError(parsed) });
          }
          return;
        } catch {
          // Fall through to the infrastructure-error path below.
        }
      }

      // No JSON: Python itself never ran the parser (missing module, crash).
      // Do not dress this up as a code syntax error — say what actually failed.
      if (exitCode === 0) {
        finish({ valid: true });
      } else {
        const detail = (stderr.trim() || raw || `Python exited with code ${exitCode}`).slice(0, 2000);
        finish({ valid: false, error: `Python syntax checker failed (not a code error):\n${detail}` });
      }
    });

    python.on('error', (err) => {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        console.warn('[AST] Python not found — skipping syntax check (Docker will catch errors)');
        finish({ valid: true });
      } else {
        finish({ valid: false, error: `Failed to run Python AST check: ${err.message}` });
      }
    });

    python.stdin.end(code, 'utf8');
  });
}

// ─── Error Classification (for logging/debugging) ───────────────────

interface FailureClass {
  category: string;
  hint: string;
  priority: 'critical' | 'high' | 'medium';
}

interface ErrorPattern {
  patterns: string[];
  failure: FailureClass;
}

const ERROR_PATTERNS: ErrorPattern[] = [
  {
    patterns: ['must be an iterable', 'argument after * must be'],
    failure: {
      category: 'COMPOUND_ITERABLE',
      priority: 'critical',
      hint: 'A function expected a list/tuple but got a single value. Check .translate((x,y,z)), .rotate((0,0,0),(0,0,1),90), .pushPoints([(x,y),...]).',
    },
  },
  {
    patterns: ['no solid to cut from', 'cannot compound', 'cannot find a solid', 'nothing to loft'],
    failure: {
      category: 'BUILD_ORDER',
      priority: 'critical',
      hint: 'Called an operation that needs a solid (or pending wires) before creating one. Extrude the base body first, then cut/fillet. For loft/sweep of SELECTED wires, push them with .toPending().',
    },
  },
  {
    patterns: ['no wire to close', 'cannot close wire', 'no pending wires'],
    failure: {
      category: 'WIRE_NOT_CLOSED',
      priority: 'critical',
      hint: 'Extrude/loft found no wire. Start custom profiles with .moveTo() and end with .close() before .extrude().',
    },
  },
  {
    patterns: ['no start point specified', 'cannot close'],
    failure: {
      category: 'NO_START_POINT',
      priority: 'critical',
      hint: 'Called .close() without .moveTo() first. Always start custom profiles with .moveTo().',
    },
  },
  {
    patterns: ['no suitable edges', 'standard failure: make-fillet', 'standard failure: make-chamfer', 'BRep_API: command not done'],
    failure: {
      category: 'FILLET_CHAMFER',
      priority: 'high',
      hint: 'Fillet/chamfer failed. Radius must be LESS than half the adjacent thickness/dimension. Remove fillets entirely OR reduce radius to 1.0. Check that edges exist before filleting.',
    },
  },
  {
    patterns: ['null topods', 'boolean operation failed', 'cut from a null'],
    failure: {
      category: 'BOOLEAN_FAILURE',
      priority: 'critical',
      hint: 'Boolean operation failed. Check that solids overlap. Extend cutting tools beyond the target.',
    },
  },
  {
    patterns: ['fontname', 'font_', 'unable to find any font'],
    failure: {
      category: 'FONT_ERROR',
      priority: 'critical',
      hint: 'The sandbox has NO fonts installed — .text() always fails. Remove text/engraving features, model markings with primitives, or state in the description that text could not be rendered.',
    },
  },
  {
    patterns: ['is not permitted in the sandbox', '__build_class__', "name 'open' is not defined", 'show_object'],
    failure: {
      category: 'FORBIDDEN_BUILTIN',
      priority: 'critical',
      hint: 'Sandbox restrictions: only `import cadquery as cq` and `import math` are allowed; no open(), no class statements (use functions), no show_object(). Assign the final model to `result`.',
    },
  },
  {
    patterns: ['has no attribute', 'attributeerror'],
    failure: {
      category: 'API_ERROR',
      priority: 'high',
      hint: 'Used a non-existent CadQuery method. Check method names and use only documented API.',
    },
  },
  {
    patterns: ['cq.math', "module 'cadquery' has no attribute 'math'"],
    failure: {
      category: 'API_ERROR',
      priority: 'high',
      hint: 'NEVER use cq.math. Use Python built-in math: math.sin, math.cos, math.radians, math.sqrt.',
    },
  },
  {
    patterns: ["'r' not in dir", 'no variable', 'did not define variable'],
    failure: {
      category: 'MISSING_R',
      priority: 'critical',
      hint: 'The code must assign the final 3D model to variable `result`. Add: result = <your geometry>',
    },
  },
  {
    patterns: [
      'syntaxerror', 'syntax error', 'indentationerror', 'indentation error',
      'taberror', 'unexpected indent', 'expected an indented block',
    ],
    failure: {
      category: 'SYNTAX',
      priority: 'medium',
      hint: 'Fix the Python syntax exactly where the parser reports it. Balance every parenthesis/bracket/brace, close every quote, and check the indentation of the reported block.',
    },
  },
  {
    patterns: ['typeerror', 'argument', 'takes', 'must be an iterable'],
    failure: {
      category: 'TYPE_ERROR',
      priority: 'high',
      hint: 'Wrong argument types. .translate() needs ONE tuple. .rotate() needs (start,end,angle).',
    },
  },
  {
    patterns: ['selector', 'no faces', 'no edges', 'parseexception'],
    failure: {
      category: 'SELECTOR',
      priority: 'medium',
      hint: 'Invalid selector or no matching faces/edges. Use documented selectors: ">Z", "<Z", "|Z", "#Z", "%CIRCLE", and/or/not combinators.',
    },
  },
  {
    patterns: ['wire', 'brep', 'topods', 'standard_failure'],
    failure: {
      category: 'WIRE_TOPOLOGY',
      priority: 'high',
      hint: '2D profile has topology issues. Ensure .close() before .extrude(). Check for self-intersections.',
    },
  },
  {
    patterns: ['assert', 'runtimeerror'],
    failure: {
      category: 'RUNTIME',
      priority: 'medium',
      hint: 'CadQuery internal assertion failed. Check positive extrude values, hole diameters, boolean overlaps.',
    },
  },
  {
    patterns: ['zerodivision', 'division by zero', 'math domain'],
    failure: {
      category: 'MATH_ERROR',
      priority: 'medium',
      hint: 'Math domain error — sqrt of negative, log of zero, or division by zero.',
    },
  },
  {
    patterns: ['timed out', 'timeout', 'killed', 'deadline exceeded'],
    failure: {
      category: 'TIMEOUT',
      priority: 'high',
      hint: 'Execution exceeded the 30s sandbox limit. Reduce feature counts per boolean (hole grids, pattern instances), simplify geometry, keep bounding size under ~10,000mm.',
    },
  },
  {
    patterns: ['memoryerror', 'out of memory', 'bad_alloc', 'cannot allocate'],
    failure: {
      category: 'MEMORY',
      priority: 'high',
      hint: 'Out of memory in the sandbox (1GB cap). Reduce feature density, pattern instance counts, and overall model size.',
    },
  },
  {
    patterns: ['import', 'modulenotfounderror'],
    failure: {
      category: 'IMPORT_ERROR',
      priority: 'medium',
      hint: 'Missing import. Only cadquery and math are available.',
    },
  },
];

export function classifyError(error: string): { category: string; hint: string; priority: string } {
  const e = error.toLowerCase();
  for (const { patterns, failure } of ERROR_PATTERNS) {
    if (patterns.some(p => e.includes(p))) {
      return { category: failure.category, hint: failure.hint, priority: failure.priority };
    }
  }
  return {
    category: 'UNKNOWN',
    hint: 'Unexpected error. Simplify the geometry — use basic primitives and boolean operations.',
    priority: 'medium',
  };
}

// ─── Inspection Feedback ─────────────────────────────────────────────

export function buildInspectionFeedback(inspection: any): string {
  if (!inspection) return '';
  const parts: string[] = [];
  if (inspection.errors && inspection.errors.length > 0) {
    parts.push('Geometry inspection found errors:');
    for (const err of inspection.errors) parts.push(`- ${err}`);
  }
  if (inspection.warnings && inspection.warnings.length > 0) {
    parts.push('Geometry inspection warnings:');
    for (const w of inspection.warnings) parts.push(`- ${w}`);
  }
  if (parts.length > 0) parts.push('Fix the code and return the complete updated JSON.');
  return parts.join('\n');
}

export function buildValidationFeedback(validation: any): string {
  if (!validation) return '';
  const warnings = validation.warnings || [];
  if (warnings.length === 0) return '';
  const parts: string[] = [];
  parts.push('Geometry validation found issues:');
  if (validation.volume === 0 || !validation.has_volume) {
    parts.push('- The model has ZERO volume. Use .extrude(), .revolve(), or .box() to create a solid body.');
  }
  if (validation.bounding_box) {
    const size = validation.bounding_box.size;
    if (size && size.some((s: number) => s > 10000)) {
      parts.push(`- The model is very large (${size.join('x')}mm). Check units — use millimeters.`);
    }
    if (size && size.some((s: number) => s > 0 && s < 0.01)) {
      parts.push(`- The model is very small (${size.join('x')}mm). Check units — use millimeters.`);
    }
  }
  if (validation.is_valid === false) {
    parts.push('- The shape is not a valid B-rep solid. Check for self-intersecting geometry or incomplete booleans.');
  }
  for (const w of warnings) {
    if (!parts.some(p => p.includes(w))) parts.push(`- ${w}`);
  }
  parts.push('Fix the code and return the complete updated JSON.');
  return parts.join('\n');
}

// ─── LLM Streaming Call ──────────────────────────────────────────────

export interface ZeroGMetadata {
  model: string;
  requestId: string;
  providerAddress: string;
  billing: {
    inputCost: string;
    outputCost: string;
    totalCost: string;
  };
  tokens: {
    prompt: number;
    completion: number;
    reasoning: number;
    total: number;
  };
}

export interface GenerationStats {
  model: string;
  promptTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  durationMs?: number;
  reasoningMs?: number;
  /** True when the token counts were estimated from text length. */
  estimated?: boolean;
}

export interface LLMResult {
  code: string;
  rawResponse: string;
  reasoning: string;
  /** Effort actually used — may be lower than requested after a provider rejection. */
  reasoningEffort?: ReasoningEffort;
  parameters: Record<string, ParameterSchema>;
  description: string;
  tags: string[];
  zeroG?: ZeroGMetadata;
  stats?: GenerationStats;
}

/** Rough token estimate used only when a provider omits `usage`. */
export function estimateTextTokens(text: string): number {
  return text.length === 0 ? 0 : Math.ceil(text.length / 4);
}

function estimateMessagesTokens(messages: any[]): number {
  let total = 0;
  for (const message of messages) {
    if (typeof message.content === 'string') {
      total += estimateTextTokens(message.content);
      continue;
    }
    if (Array.isArray(message.content)) {
      for (const part of message.content) {
        if (part?.type === 'text') total += estimateTextTokens(part.text || '');
        else if (part?.type === 'image_url') total += 85;
      }
    }
  }
  return total;
}

export interface PhaseProgress {
  stage: 'generate' | 'context' | 'truncated';
  attempt: number;
  maxAttempts: number;
  tokenBudget?: number;
  effort?: ReasoningEffort;
  detail?: string;
}

export interface StreamCallbacks {
  /** Progress inside the multi-attempt code loop (does not reveal chain-of-thought). */
  onPhase?: (progress: PhaseProgress) => void;
  onReasoning: (chunk: string) => void;
  onContent: (chunk: string) => void;
  onDone: (result: LLMResult) => void;
  onError: (error: string) => void;
}

import { buildVisionContent } from './vision';
import type { SessionMessage } from './session';
import { logTokenCounts } from './context-manager';

export interface GenerateOptions {
  prompt: string;
  images?: string[];
  sessionHistory?: SessionMessage[];
  previousCode?: string;
  errorFeedback?: string;
  /** true on repair attempts — preloads references/error-recovery.md */
  repair?: boolean;
  providerId?: string;
  /** User-chosen reasoning depth for this request; falls back to the provider default. */
  reasoningEffort?: ReasoningEffort;
  callbacks?: StreamCallbacks;
}

export async function generateCadQueryCodeStream(
  options: GenerateOptions,
): Promise<LLMResult> {
  const { prompt, images, sessionHistory, previousCode, errorFeedback, repair, providerId, reasoningEffort, callbacks } = options;
  const provider = config.providers[providerId || '0g'] || config.providers['0g'];
  const llm = new OpenAI({ apiKey: provider.apiKey, baseURL: provider.baseUrl, fetchOptions: { dispatcher: getProviderDispatcher() } });
  const isZeroG = provider.isZeroG === true;
  const generationStartedAt = Date.now();

  // Code attempts are the real budget. Context loads and truncation retries are
  // free: a complex prompt can pull every reference it needs and can re-run the
  // same attempt with a bigger output budget before it costs an attempt.
  const MAX_CODE_ATTEMPTS = 5;
  const MAX_MODEL_CALLS = 60;
  const tokenCeiling = Math.min(provider.maxTokens ?? 32768, 131072);
  const baseTokenBudget = Math.min(32768, tokenCeiling);
  let baseEffort = reasoningEffort ?? provider.reasoningEffort;

  // Preloaded references — SKILL.md promises cadquery-api.md is ALWAYS present
  // and error-recovery.md is added automatically on repair attempts. Starting
  // loadedFiles with them makes that contract real and blocks duplicate
  // requests for them via the context_needed protocol.
  const preloaded = ['references/cadquery-api.md'];
  if (repair) preloaded.push('references/error-recovery.md');
  let loadedFiles: string[] = [...preloaded];

  // Appended to the user message when the model requests only files it
  // already has — nudges it to generate instead of looping on empty context.
  let noNewFilesNudge = '';

  // Same-phase retries for prematurely-terminated streams. Meta-class endpoints
  // sometimes drop a stream mid-response; retrying the SAME phase after a short
  // backoff is cheaper (and fairer) than burning a context-request phase slot.
  let codeAttempts = 0;
  let contextLoads = 0;
  let modelCalls = 0;
  let tokenBudget = baseTokenBudget;
  let effort = baseEffort;
  let lengthRetries = 0;
  let stalledContextRequests = 0;
  let lastExtractError = '';
  let lastFinishReason: string | null = null;
  // Some OpenAI-compatible endpoints reject the field (they want
  // max_completion_tokens); retry without a cap rather than fail the attempt.
  let maxTokensParamSupported = true;

  phaseLoop:
  while (codeAttempts < MAX_CODE_ATTEMPTS && modelCalls < MAX_MODEL_CALLS) {
    modelCalls += 1;
    const attemptNumber = codeAttempts + 1;
    console.log(`[LLM] Code attempt ${attemptNumber}/${MAX_CODE_ATTEMPTS} (refs ${loadedFiles.length}, context ${contextLoads}, budget ${tokenBudget})`);
    callbacks?.onPhase?.({
      stage: 'generate',
      attempt: attemptNumber,
      maxAttempts: MAX_CODE_ATTEMPTS,
      tokenBudget,
      effort,
    });
    // Build system prompt: SKILL.md + all loaded references
    const systemPrompt = buildPromptWithRefs(loadedFiles);
    
    let messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemPrompt },
    ];

    // Add session history if available
    if (sessionHistory && sessionHistory.length > 0) {
      for (const msg of sessionHistory) {
        let messageContent = msg.content;
        if (msg.clarificationHistory && msg.clarificationHistory.answers) {
          messageContent = `Previous clarification:
Q: ${msg.clarificationHistory.questions.join('\nQ: ')}
A: ${msg.clarificationHistory.answers}

${messageContent}`;
        }
        
        if (msg.images && msg.images.length > 0) {
          if (msg.role === 'user') {
            messages.push({
              role: 'user',
              content: buildVisionContent(messageContent, msg.images),
            } as OpenAI.Chat.Completions.ChatCompletionMessageParam);
          } else {
            messages.push({ role: 'assistant', content: messageContent });
          }
        } else if (msg.role === 'system') {
          continue;
        } else {
          messages.push({ role: msg.role as 'user' | 'assistant', content: messageContent });
        }
      }
    }

    const currentUserMessage = images && images.length > 0
      ? {
          role: 'user' as const,
          content: buildVisionContent(prompt + noNewFilesNudge, images),
        }
      : { role: 'user' as const, content: prompt + noNewFilesNudge };

    if (previousCode && errorFeedback) {
      // Order matters on repair turns: the original request first, then the
      // model's failed output, then the repair instruction LAST. The last user
      // turn is the operative instruction; putting the original prompt after
      // the error made models regenerate from scratch and repeat the mistake.
      messages.push(currentUserMessage);
      messages.push({ role: 'assistant', content: JSON.stringify({ code: previousCode }) });
      messages.push({ role: 'user', content: errorFeedback });
    } else {
      messages.push(currentUserMessage);
    }

    // Log token counts
    logTokenCounts(messages, `generate-attempt${attemptNumber}-ctx${contextLoads}-${providerId || '0g'}`);
    
    console.log(`[LLM] Provider: ${providerId || '0g'}, Model: ${provider.model}, attempt: ${attemptNumber}, context: ${contextLoads}, max_tokens: ${tokenBudget}, effort: ${effort ?? 'default'}`);

    let fullContent = '';
    let fullReasoning = '';
    let lastChunk: any = null;
    let firstContentAt: number | null = null;
    let streamRetryAttempt = 0;

    try {
    // Abort if the provider never sends a first chunk (wedged endpoint), but
    // disarm on first byte so a slow-but-alive stream is never killed.
    // Terminated/dropped streams get same-phase retries (cheap: identical
    // context) before consuming a phase slot.
    while (true) {
      const watchdog = startFirstByteWatchdog(config.providerFirstByteTimeoutMs);
      fullContent = '';
      fullReasoning = '';
      lastChunk = null;
      firstContentAt = null;
      try {
        const stream = await llm.chat.completions.create({
          model: provider.model,
          messages,
          ...(maxTokensParamSupported ? { max_tokens: tokenBudget } : {}),
          ...reasoningParams(provider, effort),
          temperature: 0.2,
          stream: true,
        } as any, { signal: watchdog.signal });

        let firstByteSeen = false;
        for await (const chunk of stream as any) {
          if (!firstByteSeen) {
            firstByteSeen = true;
            watchdog.disarm();
          }
          lastChunk = chunk;
          const delta = chunk.choices[0]?.delta;
          if (!delta) continue;

          const reasoningChunk = (delta as any)?.reasoning_content;
          if (reasoningChunk) {
            fullReasoning += reasoningChunk;
            callbacks?.onReasoning(reasoningChunk);
          }

          const contentChunk = delta?.content;
          if (contentChunk) {
            if (firstContentAt === null) firstContentAt = Date.now();
            fullContent += contentChunk;
            callbacks?.onContent(contentChunk);
          }
        }
        watchdog.disarm();
        streamRetryAttempt = 0;
        break;
      } catch (streamErr: any) {
        watchdog.disarm();
        if (watchdog.fired()) {
          throw new FatalStreamError(
            `Provider sent no response after ${Math.round(config.providerFirstByteTimeoutMs / 60000)} min — likely wedged. Try a lower reasoning level.`,
          );
        }
        if (isProviderTimeout(streamErr)) {
          throw new FatalStreamError('Provider connection timed out (idle) — try a lower reasoning level or another model.');
        }
        // If the endpoint rejects max_tokens, drop the cap and retry the same
        // call; the provider's own default then applies.
        if (maxTokensParamSupported && isMaxTokensRejection(streamErr)) {
          console.warn('[LLM] Provider rejected max_tokens; retrying without an explicit cap');
          maxTokensParamSupported = false;
          continue;
        }

        // Some models advertise a level they actually reject (e.g. Muse
        // contributor + max). Drop one rung and retry instead of burning code
        // attempts on a 400.
        if (isEffortRejection(streamErr, effort)) {
          const lowered = lowerReasoningEffort(effort);
          if (lowered) {
            console.error(`[LLM] Provider rejected reasoning_effort=${effort}; retrying at ${lowered}`);
            callbacks?.onPhase?.({
              stage: 'truncated',
              attempt: attemptNumber,
              maxAttempts: MAX_CODE_ATTEMPTS,
              detail: `Provider rejected reasoning effort ${effort} — retrying at ${lowered}`,
              tokenBudget,
              effort: lowered,
            });
            baseEffort = lowered;
            effort = lowered;
            continue;
          }
        }

        const terminated =
          streamErr?.message === 'terminated' || streamErr?.code === 'ECONNRESET' || streamErr?.type === 'aborted';
        if (terminated) {
          if (streamRetryAttempt < 2) {
            streamRetryAttempt++;
            console.error(`[LLM] Stream terminated prematurely — same-phase retry ${streamRetryAttempt}/2`);
            await new Promise((r) => setTimeout(r, 3000 * streamRetryAttempt));
            continue;
          }
          console.error('[LLM] Stream terminated prematurely — same-attempt budget exhausted');
          lastExtractError = 'provider terminated the stream repeatedly';
          codeAttempts += 1;
          tokenBudget = baseTokenBudget;
          effort = baseEffort;
          lengthRetries = 0;
          continue phaseLoop;
        }
        throw streamErr; // genuine API errors: surface to the outer catch
      }
    }

    const finishReason = (lastChunk as any)?.choices?.[0]?.finish_reason ?? null;
    lastFinishReason = finishReason;

    // Extract JSON from the complete response. Meta-class endpoints sometimes
    // place the entire answer under reasoning_content; fall back to it.
    console.log(`[LLM] Raw response (${fullContent.length} chars, reasoning ${fullReasoning.length} chars, finish ${finishReason || 'none'})`);
    const primary = extractJSONFromResponse(fullContent);
    let data = primary.data;
    let extractError = primary.error;
    if (!data && fullReasoning.trim().length > 0) {
      const fallback = extractJSONFromResponse(fullReasoning);
      if (fallback.data) {
        data = fallback.data;
        extractError = null;
        console.log('[LLM] JSON recovered from reasoning_content');
      } else {
        extractError = `${primary.error} | reasoning fallback: ${fallback.error}`;
      }
    }

    if (!data) {
      lastExtractError = extractError || 'no JSON returned';
      console.error(`[LLM] JSON extraction failed (finish=${finishReason}, content=${fullContent.length}, reasoning=${fullReasoning.length}): ${lastExtractError}`);

      // Truncation does not consume an attempt: retry the SAME attempt with a
      // larger output budget, then with a lower reasoning effort.
      if (finishReason === 'length' && lengthRetries < 3) {
        if (tokenBudget < tokenCeiling) {
          const next = Math.min(tokenBudget * 2, tokenCeiling);
          callbacks?.onPhase?.({
            stage: 'truncated',
            attempt: attemptNumber,
            maxAttempts: MAX_CODE_ATTEMPTS,
            detail: `Output truncated — raising max_tokens from ${tokenBudget} to ${next}`,
            tokenBudget: next,
            effort,
          });
          console.log(`[LLM] Output truncated; retrying same attempt with max_tokens ${next}`);
          tokenBudget = next;
          lengthRetries += 1;
          continue phaseLoop;
        }
        const lowered = lowerReasoningEffort(effort);
        if (lowered) {
          callbacks?.onPhase?.({
            stage: 'truncated',
            attempt: attemptNumber,
            maxAttempts: MAX_CODE_ATTEMPTS,
            detail: `Output truncated — lowering reasoning effort from ${effort} to ${lowered}`,
            tokenBudget,
            effort: lowered,
          });
          console.log(`[LLM] Output truncated; lowering effort ${effort} -> ${lowered}`);
          baseEffort = lowered;
          effort = lowered;
          lengthRetries += 1;
          continue phaseLoop;
        }
      }

      codeAttempts += 1;
      tokenBudget = baseTokenBudget;
      effort = baseEffort;
      lengthRetries = 0;
      continue phaseLoop;
    }

    console.log(`[LLM] Stream done. Content: ${fullContent.length} chars, Reasoning: ${fullReasoning.length} chars`);

    // Check if LLM requested more context (progressive loading)
    const contextNeeded = (data as any).context_needed;
    if (contextNeeded && contextNeeded.length > 0 && !data.code) {
      // Phase transition: LLM requested more context
      const newFiles = validateRequestedFiles(contextNeeded)
        .filter(f => !loadedFiles.includes(f));

      if (newFiles.length === 0) {
        stalledContextRequests += 1;
        console.error(`[LLM] Context request but no new files available: ${contextNeeded.join(', ')} — nudge ${stalledContextRequests}/3`);
        if (stalledContextRequests >= 3) {
          lastExtractError = 'model repeatedly requested context that is already loaded';
          codeAttempts += 1;
          tokenBudget = baseTokenBudget;
          effort = baseEffort;
          lengthRetries = 0;
          continue phaseLoop;
        }
        noNewFilesNudge = '\n\n[SYSTEM NOTE: All relevant reference files are already loaded — no additional context is available. Do not request more files. Output the complete JSON object with your CadQuery code now.]';
        continue phaseLoop;
      }

      // Cache loaded files; context loads do not consume a code attempt.
      loadedFiles.push(...newFiles);
      contextLoads += 1;
      stalledContextRequests = 0;
      noNewFilesNudge = '';
      console.log(`[LLM] Attempt ${attemptNumber}: loaded ${newFiles.join(', ')} (context load ${contextLoads})`);
      callbacks?.onContent?.(`[Loading context: ${newFiles.join(', ')}]`);
      callbacks?.onPhase?.({
        stage: 'context',
        attempt: attemptNumber,
        maxAttempts: MAX_CODE_ATTEMPTS,
        detail: newFiles.join(', '),
        tokenBudget,
        effort,
      });
      continue phaseLoop; // same code attempt
    }

    // A valid JSON object with neither code nor a context request is still a
    // failed attempt (prevents a null deref on data.code).
    if (!data.code) {
      lastExtractError = (data as any).reason || 'model returned neither code nor a context request';
      console.error(`[LLM] No code in response: ${lastExtractError}`);
      codeAttempts += 1;
      tokenBudget = baseTokenBudget;
      effort = baseEffort;
      lengthRetries = 0;
      continue phaseLoop;
    }

    // Code generated — return result
    console.log(`[LLM] Code generated: ${data.code.length} chars, Params: ${Object.keys(data.parameters).length}`);

    // Provider-neutral usage. OpenAI-compatible providers may report `usage` in
    // the final stream chunk; 0G often does not, so fall back to a length-based
    // estimate rather than showing a misleading zero.
    const usage = (lastChunk as any)?.usage;
    const promptTokens = usage?.prompt_tokens || estimateMessagesTokens(messages);
    const completionTokens = usage?.completion_tokens || estimateTextTokens(fullContent);
    const reasoningTokens =
      usage?.completion_tokens_details?.reasoning_tokens ||
      usage?.reasoning_tokens ||
      estimateTextTokens(fullReasoning);
    const totalTokens =
      usage?.total_tokens || promptTokens + completionTokens + reasoningTokens;
    const estimated = !usage || !usage.total_tokens;
    const durationMs = Date.now() - generationStartedAt;
    const reasoningMs = firstContentAt
      ? firstContentAt - generationStartedAt
      : durationMs;
    const stats: GenerationStats = {
      model: (lastChunk as any)?.model || provider.model,
      promptTokens,
      completionTokens,
      reasoningTokens,
      totalTokens,
      durationMs,
      reasoningMs,
      ...(estimated ? { estimated: true } : {}),
    };

    // Extract 0G-specific metadata if available
    let zeroGMeta: ZeroGMetadata | undefined;
    if (isZeroG && lastChunk) {
      const usage = (lastChunk as any).usage;
      const trace = (lastChunk as any).x_0g_trace;
      if (usage || trace) {
        zeroGMeta = {
          model: (lastChunk as any).model || provider.model,
          requestId: trace?.request_id || '',
          providerAddress: trace?.provider || '',
          billing: {
            inputCost: trace?.billing?.input_cost || '',
            outputCost: trace?.billing?.output_cost || '',
            totalCost: trace?.billing?.total_cost || '',
          },
          tokens: {
            prompt: usage?.prompt_tokens || 0,
            completion: usage?.completion_tokens || 0,
            // Router reports reasoning under OpenAI-style nesting; some providers use a flat field
            reasoning: usage?.completion_tokens_details?.reasoning_tokens || usage?.reasoning_tokens || 0,
            total: usage?.total_tokens || 0,
          },
        };

        console.log(`[0G] Metadata captured: ${zeroGMeta.tokens.total} tokens, cost: ${zeroGMeta.billing.totalCost}`);
      }
    }

    const result: LLMResult = {
      code: data.code,
      rawResponse: fullContent,
      reasoning: fullReasoning,
      reasoningEffort: effort,
      parameters: data.parameters,
      description: data.description,
      tags: data.tags,
      zeroG: zeroGMeta,
      stats,
    };
    
    callbacks?.onDone(result);
    return result;

    } catch (e: unknown) {
      // A wedged/dead provider surfaced as FatalStreamError from the inner
      // stream loop — never retry, propagate to the route so the UI gets an
      // accurate message instead of silent phase burns.
      if (e instanceof FatalStreamError) throw e;
      const err = e as any;
      const errorMsg = `${err.constructor?.name}: ${err.message}`;
      console.error(`[LLM] ERROR: ${errorMsg}`);
      callbacks?.onError(errorMsg);
      lastExtractError = errorMsg;
      // A genuine API error still consumes a code attempt.
      codeAttempts += 1;
      tokenBudget = baseTokenBudget;
      effort = baseEffort;
      lengthRetries = 0;
      continue phaseLoop;
    }
  } // End of phase loop

  // If we exhaust all code attempts without generating code, throw a
  // diagnostic error instead of a generic one.
  throw new Error(
    `Failed to generate code after ${codeAttempts} code attempts ` +
    `(${contextLoads} context loads, ${modelCalls} model calls). ` +
    `Last finish: ${lastFinishReason ?? 'unknown'}. ` +
    `Last error: ${lastExtractError || 'no code returned'}`,
  );
}

// ─── Visual Inspection (Vision-Capable Models Only) ──────────────────

export interface VisionInspectionResult {
  needsFix: boolean;
  feedback: string;
}

export async function inspectWithVision(
  originalPrompt: string,
  code: string,
  pngSnapshots: Record<string, string>,
  inspection: any,
  providerId: string,
): Promise<VisionInspectionResult> {
  const provider = config.providers[providerId] || config.providers['0g'];

  if (!provider.supportsVision) {
    return { needsFix: false, feedback: 'Vision not supported by provider' };
  }

  const llm = new OpenAI({ apiKey: provider.apiKey, baseURL: provider.baseUrl, fetchOptions: { dispatcher: getProviderDispatcher() } });

  const inspectionSummary = inspection
    ? `Bounding box: ${inspection.bounding_box?.size?.join('x') || 'unknown'}mm, Volume: ${inspection.volume?.toFixed(1) || 'unknown'}mm³, Faces: ${inspection.face_count || 'unknown'}, Valid: ${inspection.is_valid}`
    : 'No inspection data available';

  const content: any[] = [
    {
      type: 'text',
      text: `You are reviewing a CAD model generated from this request: "${originalPrompt}"

The CadQuery code that generated it:
\`\`\`python
${code}
\`\`\`

Inspection data: ${inspectionSummary}

Please review the rendered snapshots below and check:
1. Does the geometry match the user's request?
2. Are there any obvious defects (missing features, wrong proportions, etc.)?
3. Does the overall shape make sense?

Respond with:
- "PASS" if the model looks correct
- "FIX: <description>" if you see issues that need fixing`,
    },
  ];

  for (const [view, b64] of Object.entries(pngSnapshots)) {
    if (b64 && !b64.includes('error')) {
      content.push({
        type: 'image_url',
        image_url: { url: `data:image/png;base64,${b64}` },
      });
    }
  }

  try {
    const response = await llm.chat.completions.create({
      model: provider.model,
      messages: [{ role: 'user', content }],
      ...reasoningParams(provider),
      temperature: 0.1,
    });

    const responseText = response.choices[0]?.message?.content || '';
    console.log(`[VISION] Response: ${responseText.slice(0, 200)}`);

    // Check for FIX first (more specific indicator of issues)
    // Use stricter check: must start with FIX or have "FIX:" in the text
    if (/^\s*FIX\b/i.test(responseText) || /FIX:\s*/i.test(responseText)) {
      const fixMatch = responseText.match(/FIX:\s*(.*)/i);
      return { needsFix: true, feedback: fixMatch?.[1]?.trim() || responseText };
    }

    // Only PASS if no FIX found and text explicitly says PASS
    if (/^\s*PASS\b/i.test(responseText)) {
      return { needsFix: false, feedback: responseText };
    }

    return { needsFix: false, feedback: responseText };
  } catch (e: unknown) {
    const err = e as any;
    console.error(`[VISION] Error: ${err.message}`);
    return { needsFix: false, feedback: `Vision inspection failed: ${err.message}` };
  }
}

// ─── Clarification Agent ───────────────────────────────────────────────

export interface ClarificationQuestion {
  question: string;
  key: string;
  options: string[];
  default: string;
}

export interface ClarificationResult {
  isClear: boolean;
  questions: ClarificationQuestion[];
}

/**
 * Extracts a ClarificationResult from raw LLM text (JSON parsing + repair).
 */
export function extractClarification(text: string): ClarificationResult | null {
  // Strip thinking tags (0G model and similar reasoning models emit these)
  let clean = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();

  // Strip markdown fences if present
  const jsonFenceMatch = clean.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```\s*$/);
  if (jsonFenceMatch) clean = jsonFenceMatch[1].trim();

  // Extract JSON using regex (handle both ```json blocks and raw JSON)
  const jsonMatch = clean.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/) ||
                     clean.match(/(\{[\s\S]*\})/);
  if (!jsonMatch) {
    console.error(`[CLARIFIER] No JSON object found in response`);
    return null;
  }

  let jsonStr = jsonMatch[1];
  jsonStr = jsonStr.replace(/,(\s*[}\]])/g, '$1');

  let data: any;
  try {
    data = JSON.parse(jsonStr);
  } catch (e) {
    console.error(`[CLARIFIER] JSON parse error: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }

  // Support both snake_case (old format) and camelCase (new format).
  const isClear = data.is_clear ?? data.isClear;
  const rawQuestions = Array.isArray(data.questions) ? data.questions : [];

  if (typeof isClear !== 'boolean') {
    console.error(`[CLARIFIER] Invalid JSON structure: missing is_clear/isClear`);
    return null;
  }

  // Sanitize: keep only well-formed questions with unique snake_case keys and a
  // default that actually appears in the options (the UI preselects it).
  const seenKeys = new Set<string>();
  const questions: ClarificationQuestion[] = rawQuestions
    .map((q: any) => {
      const options = Array.isArray(q.options) ? q.options.map(String) : [];
      const def = String(q.default ?? '');
      return {
        question: String(q.question || ''),
        key: String(q.key || ''),
        options,
        default: options.includes(def) ? def : options[0] ?? '',
      };
    })
    .filter((q: ClarificationQuestion) => {
      if (!q.question) return false;
      if (!/^[a-z][a-z0-9_]*$/.test(q.key)) return false;
      if (q.options.length < 2) return false;
      if (seenKeys.has(q.key)) return false;
      seenKeys.add(q.key);
      return true;
    });

  return { isClear, questions };
}

/**
 * Checks if a prompt needs clarification.
 * Uses the user's selected provider, validated against config.
 */
export async function checkClarification(
  prompt: string,
  providerId?: string,
  images?: string[],
): Promise<ClarificationResult> {
  const clarifierProviderId = providerId || '0g';
  const provider = config.providers[clarifierProviderId] || config.providers['0g'];

  console.log(`[CLARIFIER] Checking prompt: "${prompt.slice(0, 80)}..." using ${clarifierProviderId}, Images: ${images?.length || 0}`);

  const llm = new OpenAI({ apiKey: provider.apiKey, baseURL: provider.baseUrl, fetchOptions: { dispatcher: getProviderDispatcher() } });

  try {
    let userContent: any = `Analyze this CAD generation prompt:\n\n${prompt}`;
    if (images && images.length > 0 && provider.supportsVision) {
      userContent = buildVisionContent(`Analyze this CAD generation prompt with reference images:\n\n${prompt}`, images);
    }

    const response = await llm.chat.completions.create({
      model: provider.model,
      messages: [
        { role: 'system', content: CLARIFIER_SYSTEM_PROMPT },
        { role: 'user', content: userContent },
      ],
      temperature: 0.1,
      response_format: { type: 'json_object' },
      // Reasoning-heavy models (Muse at effort=max) spend a large share of the
      // budget thinking; 2048 left them zero visible content to work with.
      max_tokens: 8192,
      ...reasoningParams(provider),
    }, { signal: AbortSignal.timeout(config.providerRequestTimeoutMs) });

    let rawResponse = response.choices[0]?.message?.content || '';
    // Empty visible content but a reasoning field: some OpenAI-compatible
    // endpoints only return the model output nested under `reasoning_content`.
    if (!rawResponse.trim()) {
      const msg = response.choices[0]?.message as any;
      rawResponse = String(msg?.reasoning_content ?? msg?.reasoning ?? '').trim();
      if (rawResponse) console.log(`[CLARIFIER] Empty content — recovered ${rawResponse.length} chars from reasoning field`);
    }
    console.log(`[CLARIFIER] Response length: ${rawResponse.length} chars`);
    console.log(`[CLARIFIER] Response preview: ${rawResponse.slice(0, 300)}`);

    const result = extractClarification(rawResponse);
    if (!result) {
      console.error(`[CLARIFIER] Parse failed on first attempt, retrying with stricter prompt`);
      try {
        const retryResponse = await llm.chat.completions.create({
          model: provider.model,
          messages: [
            { role: 'system', content: CLARIFIER_SYSTEM_PROMPT + '\n\nCRITICAL: Output ONLY the JSON object. No thinking, no explanations, no markdown fences. Start with { and end with }.' },
            { role: 'user', content: userContent },
          ],
          temperature: 0.0,
          response_format: { type: 'json_object' },
          max_tokens: 8192,
          ...reasoningParams(provider),
        }, { signal: AbortSignal.timeout(config.providerRequestTimeoutMs) });
        let retryRaw = retryResponse.choices[0]?.message?.content || '';
        if (!retryRaw.trim()) {
          const msg = retryResponse.choices[0]?.message as any;
          retryRaw = String(msg?.reasoning_content ?? msg?.reasoning ?? '').trim();
        }
        console.log(`[CLARIFIER] Retry response: ${retryRaw.slice(0, 300)}`);
        const retryResult = extractClarification(retryRaw);
        if (retryResult) return retryResult;
      } catch (retryErr) {
        // A wedged endpoint must not be silently downgraded to "no questions".
        if (isAbortError(retryErr) || isProviderTimeout(retryErr)) throw retryErr;
        console.error(`[CLARIFIER] Retry also failed: ${(retryErr as any).message}`);
      }
      return { isClear: true, questions: [] };
    }

    // If questions exist, prompt is ALWAYS ambiguous (regardless of is_clear flag)
    if (result.questions.length > 0) {
      console.log(`[CLARIFIER] Found ${result.questions.length} clarifying questions`);
      return { isClear: false, questions: result.questions };
    }

    console.log(`[CLARIFIER] isClear=${result.isClear}`);
    return result;
  } catch (e: unknown) {
    const err = e as any;
    // Provider dead/timed out — surface it instead of pretending the prompt
    // was clear; the caller can then report a real error instead of hanging.
    if (isAbortError(e) || isProviderTimeout(e)) {
      throw new Error(
        `Clarifier provider timed out after ${Math.round(config.providerRequestTimeoutMs / 60000)} min — model endpoint appears dead`,
      );
    }
    console.error(`[CLARIFIER] Error: ${err.message}`);
    // On error, skip clarification and proceed with original prompt
    return { isClear: true, questions: [] };
  }
}

// ─── Enhancer Agent (design specification) ─────────────────────────────

/** The mandatory section headers + closing sentinel the enhancer must emit. */
function isValidSpec(spec: string): boolean {
  if (!spec || spec.length < 80) return false;
  const required = ['OBJECT & FUNCTION', 'OVERALL ENVELOPE', 'FEATURES', 'PARAMETERS', 'ASSUMPTIONS'];
  if (!required.every((h) => spec.includes(h))) return false;
  return spec.includes('Build the model to this exact specification.');
}

/**
 * Turn the user's text + reference images + clarification answers into one
 * detailed DESIGN SPECIFICATION. Never throws: on any failure it returns the
 * original prompt so generation is never blocked.
 */
export async function enhancePrompt(input: {
  prompt: string;
  images?: string[];
  answers?: string;
  answerList?: Array<{ question: string; answer: string }>;
  providerId?: string;
}): Promise<string> {
  const { prompt, images, answers, answerList, providerId } = input;

  // Reading images into the spec needs vision. If the chosen provider can't
  // see, use a vision-capable provider for this stage only.
  let providerConfig = config.providers[providerId || '0g'] || config.providers['0g'];
  if (images && images.length > 0 && !providerConfig.supportsVision) {
    providerConfig = config.providers['0g-deepseek'] || config.providers['0g'];
  }

  const qaBlock =
    answerList && answerList.length > 0
      ? answerList.map((a) => `- ${a.question} => ${a.answer}`).join('\n')
      : answers || '';

  const baseText = [
    'ORIGINAL REQUEST:',
    prompt,
    qaBlock ? `\nCLARIFICATION QUESTIONS AND ANSWERS:\n${qaBlock}` : '',
  ].join('\n');

  console.log(
    `[ENHANCER] Enhancing with ${providerConfig.model} (images=${images?.length || 0}, answers=${answerList?.length || 0})`,
  );

  try {
    const llm = new OpenAI({
      apiKey: providerConfig.apiKey,
      baseURL: providerConfig.baseUrl,
      fetchOptions: { dispatcher: getProviderDispatcher() },
    });
    const userContent =
      images && images.length > 0 ? buildVisionContent(baseText, images) : baseText;

    const response = await llm.chat.completions.create(
      {
        model: providerConfig.model,
        messages: [
          { role: 'system', content: ENHANCER_SYSTEM_PROMPT },
          { role: 'user', content: userContent },
        ],
        temperature: 0.3,
        max_tokens: 8192,
      } as any,
      { signal: AbortSignal.timeout(config.providerRequestTimeoutMs) },
    );

    let spec = response.choices[0]?.message?.content || '';
    if (!spec.trim()) {
      const msg = response.choices[0]?.message as any;
      spec = String(msg?.reasoning_content ?? msg?.reasoning ?? '').trim();
    }
    spec = spec.replace(/<think>[\s\S]*?<\/think>/g, '').trim();

    if (!isValidSpec(spec)) {
      console.warn('[ENHANCER] Output failed validation; falling back to the original prompt');
      return prompt;
    }
    console.log(`[ENHANCER] Specification ready: ${spec.length} chars`);
    return spec;
  } catch (e: unknown) {
    console.error(`[ENHANCER] Failed: ${(e as any)?.message ?? e}`);
    return prompt;
  }
}
