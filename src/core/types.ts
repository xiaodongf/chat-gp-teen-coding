export type UserRole = 'student' | 'instructor';

export interface StudentProfile {
  id: string;
  displayName: string;
  role: UserRole;
  avatarColor: string;
  pin?: string;
  createdAt: string;
}

export type ProjectTier = 'small' | 'medium' | 'large';

export type WorkspacePluginId = 'gomoku-arena';

export interface TrackMetadata {
  id: string;
  title: string;
  subtitle: string;
  tier: ProjectTier;
}

export interface ProjectManifest {
  id: string;
  title: string;
  trackId: string;
  tier: ProjectTier;
  estimatedMinutes: number;
  summary: string;
  tags: string[];
  packages: string[];
  entryNotebook: string;
  files: string[];
  hasTests?: boolean;
  workspacePlugin?: WorkspacePluginId;
  /** Relative folder under public/curriculum/projects/ or absolute URL for external projects */
  basePath: string;
  isCustom?: boolean;
}

export interface CatalogManifest {
  version: string;
  tracks: TrackMetadata[];
  projects: ProjectManifest[];
}

export interface StreamOutput {
  output_type: 'stream';
  name: 'stdout' | 'stderr';
  text: string;
}

export interface DisplayDataOutput {
  output_type: 'display_data' | 'execute_result';
  data: Record<string, string>;
  metadata?: Record<string, unknown>;
  execution_count?: number | null;
}

export interface ErrorOutput {
  output_type: 'error';
  ename: string;
  evalue: string;
  traceback: string[];
  hint?: string;
}

export type CellOutput = StreamOutput | DisplayDataOutput | ErrorOutput;

export interface NotebookCell {
  id: string;
  cell_type: 'code' | 'markdown';
  source: string;
  execution_count?: number | null;
  outputs?: CellOutput[];
  metadata?: Record<string, unknown>;
}

export interface NotebookDocument {
  nbformat: 4;
  nbformat_minor: number;
  metadata: Record<string, unknown>;
  cells: NotebookCell[];
}

export interface WorkspaceFile {
  path: string;
  content: string;
  encoding?: 'utf-8' | 'base64';
  updatedAt: string;
}

export type WorkspaceStatus =
  | 'not_started'
  | 'in_progress'
  | 'submitted'
  | 'edited_after_submit'
  | 'reviewed';

export type GradeStatus = 'pending' | 'approved' | 'needs_revision';

export interface TestCaseResult {
  name: string;
  file?: string;
  status: 'passed' | 'failed' | 'error' | 'skipped';
  durationMs?: number;
  message?: string;
}

export interface TestRunResult {
  passed: number;
  failed: number;
  errors: number;
  total: number;
  durationMs: number;
  cases: TestCaseResult[];
  rawOutput: string;
}

export interface SubmissionRevision {
  id: string;
  studentId: string;
  projectId: string;
  version: number;
  submittedAt: string;
  studentNote: string;
  filesSnapshot: Record<string, WorkspaceFile>;
  testSummary?: {
    passed: number;
    total: number;
    failed: number;
  };
  instructorFeedback?: string;
  gradeStatus: GradeStatus;
  reviewedAt?: string;
}

export interface StudentWorkspace {
  /** Composite key: `${studentId}::${projectId}` */
  id: string;
  studentId: string;
  projectId: string;
  projectTitle: string;
  tier: ProjectTier;
  entryNotebook: string;
  packages: string[];
  workspacePlugin?: WorkspacePluginId;
  files: Record<string, WorkspaceFile>;
  status: WorkspaceStatus;
  editedSinceSubmit: boolean;
  latestSubmittedVersion: number;
  latestFeedback?: string;
  latestGradeStatus?: GradeStatus;
  updatedAt: string;
}

export interface ProjectSnapshot {
  id: string;
  studentId: string;
  projectId: string;
  label: string;
  createdAt: string;
  filesSnapshot: Record<string, WorkspaceFile>;
}

export type KernelStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'running'
  | 'waiting_input'
  | 'error';

export interface VariableInfo {
  name: string;
  type: string;
  summary: string;
  preview: string;
}

export interface ExecutionResult {
  ok: boolean;
  executionCount: number;
  durationMs: number;
  outputs: CellOutput[];
  variables?: VariableInfo[];
}

export interface StdinRequest {
  prompt: string;
}

export interface UploadedGomokuStrategy {
  /** Normalized lowercase student name used as unique key */
  studentKey: string;
  studentName: string;
  strategyName: string;
  version: number;
  sourceCode: string;
  uploadedByProfileId: string;
  uploadedAt: string;
}
