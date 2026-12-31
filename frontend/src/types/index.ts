export interface ParameterSchema {
  type: 'int' | 'float' | 'bool' | 'string' | 'enum' | 'color';
  default: number | string | boolean;
  min?: number;
  max?: number;
  step?: number;
  description?: string;
  options?: string[];
}

export interface RootHashData {
  code?: string;
  stl?: string;
  step?: string;
  glb?: string;
  dimViews?: string;
  snapshots?: string;
  inspection?: string;
}

/** 0G submission sequence numbers — used for explorer links. */
export interface TxSeqData {
  code?: number;
  stl?: number;
  step?: number;
  glb?: number;
  dimViews?: number;
}

export interface PartInfo {
  name: string;
  color: string;
  volume: number;
  surface_area?: number;
  bbox?: { min?: number[]; max?: number[]; size?: number[] };
  center_of_mass?: number[] | null;
  solids?: number;
  valid?: boolean;
}

export interface KinematicsLink {
  name: string;
  instances: string[];
  matrix: number[];
}

export interface KinematicsPair {
  label: string;
  type: 'revolute' | 'prismatic' | 'cylindrical' | 'spherical';
  links: [number, number];
  frames: [number[], number[]] | null;
  limits: Array<[number | null, number | null]>;
  units?: string[];
}

export interface KinematicsMotionKey {
  t: number;
  configuration?: string;
  values?: Record<string, number | number[]>;
}

export interface KinematicsMotion {
  duration: number;
  ease: 'linear' | 'cubic';
  keys: KinematicsMotionKey[];
}

export interface Kinematics {
  schema?: number;
  name?: string;
  ground: number;
  links: KinematicsLink[];
  pairs: KinematicsPair[];
  asBuilt: Record<string, number | number[]>;
  configurations?: Record<string, Record<string, number | number[]>>;
  motions?: Record<string, KinematicsMotion>;
  loop?: string[];
  warnings?: string[];
}

/** The runner's design document: parts manifest + optional mechanism + colour overrides. */
export interface Design {
  schema: number;
  parts: PartInfo[];
  kinematics: Kinematics | null;
  appearance?: Record<string, string>;
  validation_warnings?: string[];
}

export type StorageBackend = '0g' | 'b2';
export type ArtifactKind = 'code' | 'stl' | 'step' | 'glb' | 'dimViews' | 'design';

/** A verifiable receipt for one stored artifact. */
export interface ArtifactReceipt {
  key: string;
  sha256: string;
  size: number;
  contentType: string;
}

export type ArtifactReceipts = Partial<Record<ArtifactKind, ArtifactReceipt>>;

export type ModelSource = 'generate' | 'param_tweak' | 'restored';
export type IterationUploadStatus = 'pending' | 'complete' | 'failed';

/** One stored iteration (append-only per chat, monotonic `version`). */
export interface ModelIteration {
  id: string;
  name: string;
  version: number;
  /** Chat turn that spawned this iteration — provenance, not identity. */
  messageOrder: number;
  /** Anchor to the assistant message; null for pre-v7 versions (no rewind). */
  messageId?: string | null;
  source: ModelSource;
  restoredFrom?: string | null;
  uploadStatus: IterationUploadStatus;
  uploadError?: string | null;
  storageBackend?: StorageBackend;
  artifacts?: ArtifactReceipts | null;
  rootHashes: RootHashData;
  txSeqs?: TxSeqData | null;
  snapshots?: Record<string, string> | null;
  dimViews?: Record<string, string> | null;
  parameters?: Record<string, ParameterSchema> | Parameter[] | null;
  inspection?: InspectionData | null;
  boundingBox?: { size?: number[] } | null;
  createdAt: string;
  updatedAt?: string;
}

/** A version plus its decrypted 0G artifacts. */
export interface IterationContents extends ModelIteration {
  code?: string;
  stlBase64?: string;
  stepBase64?: string;
  glbBase64?: string;
  design?: Design | null;
}

export interface Parameter {
  name: string;
  default: number;
  min: number;
  max: number;
  step: number;
}

export interface Specification {
  question: string;
  answer: string;
}

export interface ClarificationOption {
  question: string;
  key: string;
  options: string[];
  default: string;
}

export interface ClarificationAnswer {
  question: string;
  answer: string;
}

export interface WorkflowStep {
  id: string;
  icon: string;
  label: string;
  detail: string;
  status?: 'pending' | 'running' | 'done' | 'error';
  timestamp?: number;
}

export interface Message {
  role: 'user' | 'assistant';
  content: string;
  specifications?: Specification[];
  reasoning?: string;
  provider?: string;
  reasoningEffort?: ReasoningEffort;
  error?: string;
  clarification?: ClarificationOption[];
  clarificationAnswers?: ClarificationAnswer[];
  zeroG?: ZeroGMetadata;
  stats?: GenerationStats;
  steps?: WorkflowStep[];
  bestEffort?: boolean;
  images?: string[];
  sessionId?: string;
  editMode?: boolean;
  warning?: string;
  validationUnresolved?: boolean;
  qaUnresolved?: boolean;
  validationContract?: ValidationContract | null;
  inspection?: InspectionData;
  snapshots?: Record<string, string>;
  dimViews?: Record<string, string>;
  visionVerified?: boolean;
  visionFeedback?: string;
  design?: Design | null;
  timestamp?: number;
  storageBackend?: StorageBackend;
  artifacts?: ArtifactReceipts | null;
  rootHashes?: RootHashData;
  /** Index of this message in the persisted transcript (turn identity). */
  messageOrder?: number;
  /** Every stored version spawned by this turn, newest first. */
  iterations?: ModelIteration[];
}

/** Reasoning depth accepted by a model (OpenAI-compatible `reasoning_effort`). */
export type ReasoningEffort =
  | 'minimal'
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh'
  | 'max'
  | 'none'
  | 'adaptive';

export interface Provider {
  id: string;
  name: string;
  desc: string;
}

/** Provider record as returned by GET /api/providers. */
export interface ProviderInfo {
  id: string;
  name: string;
  model: string;
  hasKey: boolean;
  supportsVision: boolean;
  maxContextTokens?: number;
  isZeroG?: boolean;
  /** Present only when the model exposes a graded reasoning scale. */
  reasoningEfforts?: ReasoningEffort[];
  defaultReasoningEffort?: ReasoningEffort;
}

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

/** Provider-neutral usage for one generation. */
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

export interface GenerationResult {
  code: string;
  parameters: Record<string, ParameterSchema>;
  description: string;
  tags: string[];
}

export interface ExpectedTopology {
  b0: number;
  b1: number;
  b2: number;
}

export interface ValidationContract {
  schema_version: 1;
  units: 'mm';
  expected_topology: ExpectedTopology | null;
}

export interface QaCheck {
  axis: 'b0' | 'b1' | 'b2';
  expected: number;
  actual: number;
  passed: boolean;
  message: string;
}

export interface QaResult {
  enabled: boolean;
  passed: boolean;
  checks: QaCheck[];
  failures: string[];
}

export interface InspectionData {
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
  brep_valid?: boolean;
  is_solid?: boolean;
  is_closed?: boolean | null;
  is_watertight?: boolean;
  mesh_manifold?: boolean;
  bounding_box?: {
    size?: number[];
    min?: number[];
    max?: number[];
    center?: number[];
  };
  center_of_mass?: number[];
  topology?: {
    betti?: { b0: number; b1: number; b2: number };
    euler_characteristic?: number;
    triangles?: number;
    vertices?: number;
    flaps_cancelled?: number;
  } | null;
  diagnostics?: {
    min_face_area_mm2?: number | null;
    max_brep_tolerance_mm?: number | null;
    sliver_flags?: string[];
    self_intersection_advisory?: string[];
    stray_shell_count?: number;
  };
  qa?: QaResult;
  warnings?: string[];
  errors?: string[];
  all_clear?: boolean;
  visionChecking?: boolean;
  visionVerified?: boolean;
  visionFeedback?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: Message[];
  parameters?: Record<string, number>;
  created_at: string;
  updated_at: string;
}

export interface SessionListItem {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count?: number;
}

export interface SavedModel {
  id: string;
  name: string;
  root_hash_stl?: string;
  root_hash_step?: string;
  root_hash_glb?: string;
  root_hash_snapshots?: string;
  root_hash_inspection?: string;
  parameters?: Record<string, number>;
  inspection?: InspectionData;
  bounding_box?: { size?: number[] };
  created_at: string;
}
