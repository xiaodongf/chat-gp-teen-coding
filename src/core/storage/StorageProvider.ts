import type {
  GradeStatus,
  ProjectSnapshot,
  StudentProfile,
  StudentWorkspace,
  SubmissionRevision,
  UploadedGomokuStrategy,
  UserRole,
  WorkspaceFile,
} from '../types';

/**
 * Pluggable platform data interface combining student identity, workspace persistence,
 * snapshots, and versioned submissions.
 *
 * Default implementation: IndexedDBPlatformProvider (zero-config browser storage).
 * Future implementations: FirebasePlatformProvider (Auth + Firestore) or
 * FastApiPlatformProvider (REST + SQLite) can drop in without UI changes.
 */
export interface PlatformDataProvider {
  readonly providerName: string;

  // --- Profiles / Auth ---
  listProfiles(): Promise<StudentProfile[]>;
  createProfile(input: {
    displayName: string;
    role?: UserRole;
    pin?: string;
  }): Promise<StudentProfile>;
  getActiveProfileId(): Promise<string | null>;
  setActiveProfileId(profileId: string): Promise<void>;

  // --- Per-Student Workspaces ---
  getWorkspace(
    studentId: string,
    projectId: string
  ): Promise<StudentWorkspace | null>;
  saveWorkspace(workspace: StudentWorkspace): Promise<void>;
  listWorkspacesForStudent(studentId: string): Promise<StudentWorkspace[]>;
  listAllWorkspaces(): Promise<StudentWorkspace[]>;
  deleteWorkspace(studentId: string, projectId: string): Promise<void>;

  // --- Named Snapshots ---
  listSnapshots(
    studentId: string,
    projectId: string
  ): Promise<ProjectSnapshot[]>;
  saveSnapshot(input: {
    studentId: string;
    projectId: string;
    label: string;
    filesSnapshot: Record<string, WorkspaceFile>;
  }): Promise<ProjectSnapshot>;
  deleteSnapshot(snapshotId: string): Promise<void>;

  // --- Versioned Submissions & Instructor Feedback ---
  submitWork(input: {
    studentId: string;
    projectId: string;
    studentNote: string;
    filesSnapshot: Record<string, WorkspaceFile>;
    testSummary?: { passed: number; total: number; failed: number };
  }): Promise<SubmissionRevision>;

  listSubmissions(
    studentId: string,
    projectId: string
  ): Promise<SubmissionRevision[]>;

  listAllSubmissions(): Promise<SubmissionRevision[]>;

  reviewSubmission(input: {
    revisionId: string;
    instructorFeedback: string;
    gradeStatus: GradeStatus;
  }): Promise<SubmissionRevision>;

  // --- Gomoku Arena Strategy Registry ---
  listGomokuStrategies(): Promise<UploadedGomokuStrategy[]>;
  upsertGomokuStrategy(input: {
    studentName: string;
    strategyName: string;
    sourceCode: string;
    uploadedByProfileId: string;
  }): Promise<UploadedGomokuStrategy>;
  deleteGomokuStrategy(studentKey: string): Promise<void>;

  // --- Portable Class Backup / Transfer ---
  exportClassData(): Promise<string>;
  importClassData(jsonPayload: string): Promise<{ importedSubmissions: number }>;
}
