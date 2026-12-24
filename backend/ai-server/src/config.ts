/** Reasoning depth accepted by a model via the OpenAI-compatible `reasoning_effort`. */
export type ReasoningEffort =
  | 'minimal'
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh'
  | 'max'
  | 'none'
  | 'adaptive';

export interface ProviderConfig {
  baseUrl: string;
  model: string;
  name: string;
  apiKey: string;
  supportsVision: boolean;
  maxTokens?: number;
  maxContextTokens?: number;
  isZeroG?: boolean;
  /** Default `reasoning_effort` sent when the client doesn't choose one. */
  reasoningEffort?: ReasoningEffort;
  /**
   * Levels this model verifiably accepts, ascending by depth. Absent means the
   * model exposes no graded scale, so the UI shows no reasoning control at all.
   * Values are verified against the live APIs.
   */
  reasoningEfforts?: ReasoningEffort[];
}

const FIREWORKS_BASE = 'https://api.fireworks.ai/inference/v1';
const fwKey = process.env.FIREWORKS_API_KEY || '';

// Meta Model API — OpenAI SDK compatible. Base URL per Meta's docs
// (https://dev.meta.ai/docs/overview); override MUSE_BASE_URL if needed.
const MUSE_BASE = process.env.MUSE_BASE_URL || 'https://api.meta.ai/v1';
const museKey = process.env.MUSE_API_KEY || '';

export const config = {
  port: parseInt(process.env.PORT || '4000'),
  cadServerUrl: process.env.CAD_SERVER_URL || 'http://localhost:5000',
  // ── Streaming liveness / provider timeouts ──
  /** Interval for `: ping` SSE comments that keep proxies/browsers attached. */
  sseHeartbeatMs: parseInt(process.env.SSE_HEARTBEAT_MS || '15000'),
  /** Independent budget for vision-FIX retries (separate from code retries). */
  visionRetryLimit: parseInt(process.env.MAX_VISION_FIXES || '3'),
  /** undici bodyTimeout ceiling for provider calls (idle between bytes). */
  providerBodyTimeoutMs: parseInt(process.env.PROVIDER_BODY_TIMEOUT_MS || '1800000'),
  /** undici headersTimeout ceiling — a provider that never answers headers. */
  providerHeadersTimeoutMs: parseInt(process.env.PROVIDER_HEADERS_TIMEOUT_MS || '120000'),
  /** Abort a streaming generation if the provider sends no first chunk. */
  providerFirstByteTimeoutMs: parseInt(process.env.PROVIDER_FIRST_BYTE_TIMEOUT_MS || '900000'),
  /** Abort slow non-streaming calls (clarifier). */
  providerRequestTimeoutMs: parseInt(process.env.PROVIDER_REQUEST_TIMEOUT_MS || '180000'),
  providers: {
    '0g': {
      baseUrl: 'https://router-api.0g.ai/v1',
      model: '0GM-1.0-35B-A3B',
      name: '0GM',
      apiKey: process.env.OG_API_KEY || '',
      supportsVision: true,
      maxTokens: 32768,
      maxContextTokens: 262144,
      isZeroG: true,
      // Verified live: the router accepts all seven; thinking is off for
      // none/minimal and on from `low` up.
      reasoningEfforts: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
      reasoningEffort: 'max',
    },
    '0g-deepseek': {
      baseUrl: 'https://router-api.0g.ai/v1',
      model: 'deepseek-v4.1-flash-1214-abliterated',
      name: 'DeepSeek V4.1 Flash 1214',
      apiKey: process.env.OG_API_KEY || '',
      supportsVision: true,
      maxTokens: 393216,
      maxContextTokens: 1000000,
      isZeroG: true,
      // Verified live: the model rejects minimal/medium (400) and accepts
      // none/low/high/xhigh/max (+ an integer 1–100 via chat_template_kwargs).
      reasoningEfforts: ['none', 'low', 'high', 'xhigh', 'max'],
      reasoningEffort: 'max',
    },

    // ── Meta Model API ──
    // Contributor tier: prompts may be used to improve Meta's products.
    // Levels are the set the API itself reports (its 400 for an invalid value
    // enumerates them). Meta's docs claim "max" is Standard-tier only, but this
    // endpoint accepts it — verified live, not taken from the docs.
    // Declared first among the centralized providers so it leads that group in
    // the model picker (the API returns providers in declaration order).
    'muse-spark-1p3-contributor': {
      baseUrl: MUSE_BASE,
      model: 'muse-spark-1.3-contributor',
      name: 'Muse Spark 1.3 (Contributor)',
      apiKey: museKey,
      supportsVision: true,
      maxTokens: 131072,
      maxContextTokens: 1048576,
      // Contributor tier accepts minimal…xhigh; the max level may return 400,
      // in which case the generation loop retries one rung lower.
      reasoningEfforts: ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
      reasoningEffort: 'max',
    },
  } as Record<string, ProviderConfig>,
};
