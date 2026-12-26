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
import type { PlatformDataProvider } from './StorageProvider';

const DB_NAME = 'chat_gp_teen_python_studio_v1';
const DB_VERSION = 2;
const ACTIVE_PROFILE_KEY = 'studio_active_profile_id';

const AVATAR_COLORS = [
  '#4f46e5',
  '#0891b2',
  '#059669',
  '#d97706',
  '#db2777',
  '#7c3aed',
];

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 10)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${rand}`;
}

function deepCloneFiles(
  files: Record<string, WorkspaceFile>
): Record<string, WorkspaceFile> {
  const out: Record<string, WorkspaceFile> = {};
  for (const [k, v] of Object.entries(files)) {
    out[k] = { ...v };
  }
  return out;
}

export class IndexedDBPlatformProvider implements PlatformDataProvider {
  readonly providerName = 'Local Multi-Student Storage (IndexedDB)';
  private dbPromise: Promise<IDBDatabase> | null = null;

  private openDB(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('profiles')) {
          db.createObjectStore('profiles', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('workspaces')) {
          const store = db.createObjectStore('workspaces', { keyPath: 'id' });
          store.createIndex('by_student', 'studentId', { unique: false });
        }
        if (!db.objectStoreNames.contains('submissions')) {
          const store = db.createObjectStore('submissions', { keyPath: 'id' });
          store.createIndex('by_student_project', ['studentId', 'projectId'], {
            unique: false,
          });
        }
        if (!db.objectStoreNames.contains('snapshots')) {
          const store = db.createObjectStore('snapshots', { keyPath: 'id' });
          store.createIndex('by_student_project', ['studentId', 'projectId'], {
            unique: false,
          });
        }
        if (!db.objectStoreNames.contains('gomoku_strategies')) {
          db.createObjectStore('gomoku_strategies', { keyPath: 'studentKey' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
    });
    return this.dbPromise;
  }

  private async runTx<T>(
    storeName: string,
    mode: IDBTransactionMode,
    op: (store: IDBObjectStore) => IDBRequest<T>
  ): Promise<T> {
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = op(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  private async ensureSeedProfiles(): Promise<StudentProfile[]> {
    const existing = await this.runTx<StudentProfile[]>(
      'profiles',
      'readonly',
      (s) => s.getAll()
    );
    if (existing.length > 0) return existing;

    const now = new Date().toISOString();
    const seeds: StudentProfile[] = [
      {
        id: 'student_alice',
        displayName: 'Alice',
        role: 'student',
        avatarColor: AVATAR_COLORS[0],
        createdAt: now,
      },
      {
        id: 'student_bob',
        displayName: 'Bob',
        role: 'student',
        avatarColor: AVATAR_COLORS[1],
        createdAt: now,
      },
      {
        id: 'instructor_default',
        displayName: 'Instructor',
        role: 'instructor',
        avatarColor: AVATAR_COLORS[5],
        createdAt: now,
      },
    ];

    for (const p of seeds) {
      await this.runTx('profiles', 'readwrite', (s) => s.put(p));
    }
    return seeds;
  }

  async listProfiles(): Promise<StudentProfile[]> {
    const list = await this.ensureSeedProfiles();
    return list.sort((a, b) => {
      if (a.role !== b.role) return a.role === 'student' ? -1 : 1;
      return a.displayName.localeCompare(b.displayName);
    });
  }

  async createProfile(input: {
    displayName: string;
    role?: UserRole;
    pin?: string;
  }): Promise<StudentProfile> {
    const existing = await this.listProfiles();
    const color = AVATAR_COLORS[existing.length % AVATAR_COLORS.length];
    const profile: StudentProfile = {
      id: makeId(input.role === 'instructor' ? 'instructor' : 'student'),
      displayName: input.displayName.trim(),
      role: input.role ?? 'student',
      pin: input.pin?.trim() || undefined,
      avatarColor: color,
      createdAt: new Date().toISOString(),
    };
    await this.runTx('profiles', 'readwrite', (s) => s.put(profile));
    return profile;
  }

  async getActiveProfileId(): Promise<string | null> {
    try {
      return localStorage.getItem(ACTIVE_PROFILE_KEY);
    } catch {
      return null;
    }
  }

  async setActiveProfileId(profileId: string): Promise<void> {
    try {
      localStorage.setItem(ACTIVE_PROFILE_KEY, profileId);
    } catch {
      // ignore restricted storage contexts
    }
  }

  async getWorkspace(
    studentId: string,
    projectId: string
  ): Promise<StudentWorkspace | null> {
    const key = `${studentId}::${projectId}`;
    const res = await this.runTx<StudentWorkspace | undefined>(
      'workspaces',
      'readonly',
      (s) => s.get(key)
    );
    return res ?? null;
  }

  async saveWorkspace(workspace: StudentWorkspace): Promise<void> {
    const record: StudentWorkspace = {
      ...workspace,
      id: `${workspace.studentId}::${workspace.projectId}`,
      updatedAt: new Date().toISOString(),
    };
    await this.runTx('workspaces', 'readwrite', (s) => s.put(record));
  }

  async listWorkspacesForStudent(studentId: string): Promise<StudentWorkspace[]> {
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('workspaces', 'readonly');
      const idx = tx.objectStore('workspaces').index('by_student');
      const req = idx.getAll(studentId);
      req.onsuccess = () => resolve(req.result as StudentWorkspace[]);
      req.onerror = () => reject(req.error);
    });
  }

  async listAllWorkspaces(): Promise<StudentWorkspace[]> {
    return this.runTx<StudentWorkspace[]>('workspaces', 'readonly', (s) =>
      s.getAll()
    );
  }

  async deleteWorkspace(studentId: string, projectId: string): Promise<void> {
    await this.runTx('workspaces', 'readwrite', (s) =>
      s.delete(`${studentId}::${projectId}`)
    );
  }

  async listSnapshots(
    studentId: string,
    projectId: string
  ): Promise<ProjectSnapshot[]> {
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('snapshots', 'readonly');
      const idx = tx.objectStore('snapshots').index('by_student_project');
      const req = idx.getAll([studentId, projectId]);
      req.onsuccess = () => {
        const items = (req.result as ProjectSnapshot[]).sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt)
        );
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async saveSnapshot(input: {
    studentId: string;
    projectId: string;
    label: string;
    filesSnapshot: Record<string, WorkspaceFile>;
  }): Promise<ProjectSnapshot> {
    const snap: ProjectSnapshot = {
      id: makeId('snap'),
      studentId: input.studentId,
      projectId: input.projectId,
      label: input.label.trim() || 'Checkpoint',
      createdAt: new Date().toISOString(),
      filesSnapshot: deepCloneFiles(input.filesSnapshot),
    };
    await this.runTx('snapshots', 'readwrite', (s) => s.put(snap));
    return snap;
  }

  async deleteSnapshot(snapshotId: string): Promise<void> {
    await this.runTx('snapshots', 'readwrite', (s) => s.delete(snapshotId));
  }

  async listSubmissions(
    studentId: string,
    projectId: string
  ): Promise<SubmissionRevision[]> {
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('submissions', 'readonly');
      const idx = tx.objectStore('submissions').index('by_student_project');
      const req = idx.getAll([studentId, projectId]);
      req.onsuccess = () => {
        const list = (req.result as SubmissionRevision[]).sort(
          (a, b) => b.version - a.version
        );
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async listAllSubmissions(): Promise<SubmissionRevision[]> {
    const all = await this.runTx<SubmissionRevision[]>(
      'submissions',
      'readonly',
      (s) => s.getAll()
    );
    return all.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  }

  async submitWork(input: {
    studentId: string;
    projectId: string;
    studentNote: string;
    filesSnapshot: Record<string, WorkspaceFile>;
    testSummary?: { passed: number; total: number; failed: number };
  }): Promise<SubmissionRevision> {
    const prev = await this.listSubmissions(input.studentId, input.projectId);
    const nextVersion = prev.length > 0 ? prev[0].version + 1 : 1;

    const revision: SubmissionRevision = {
      id: makeId('sub'),
      studentId: input.studentId,
      projectId: input.projectId,
      version: nextVersion,
      submittedAt: new Date().toISOString(),
      studentNote: input.studentNote.trim(),
      filesSnapshot: deepCloneFiles(input.filesSnapshot),
      testSummary: input.testSummary,
      gradeStatus: 'pending',
    };

    await this.runTx('submissions', 'readwrite', (s) => s.put(revision));

    const ws = await this.getWorkspace(input.studentId, input.projectId);
    if (ws) {
      await this.saveWorkspace({
        ...ws,
        files: deepCloneFiles(input.filesSnapshot),
        status: 'submitted',
        editedSinceSubmit: false,
        latestSubmittedVersion: nextVersion,
        latestGradeStatus: 'pending',
      });
    }

    return revision;
  }

  async reviewSubmission(input: {
    revisionId: string;
    instructorFeedback: string;
    gradeStatus: GradeStatus;
  }): Promise<SubmissionRevision> {
    const existing = await this.runTx<SubmissionRevision | undefined>(
      'submissions',
      'readonly',
      (s) => s.get(input.revisionId)
    );
    if (!existing) {
      throw new Error('Submission revision not found');
    }

    const updated: SubmissionRevision = {
      ...existing,
      instructorFeedback: input.instructorFeedback.trim(),
      gradeStatus: input.gradeStatus,
      reviewedAt: new Date().toISOString(),
    };
    await this.runTx('submissions', 'readwrite', (s) => s.put(updated));

    const ws = await this.getWorkspace(existing.studentId, existing.projectId);
    if (ws && ws.latestSubmittedVersion === existing.version) {
      await this.saveWorkspace({
        ...ws,
        latestFeedback: updated.instructorFeedback,
        latestGradeStatus: updated.gradeStatus,
        status:
          ws.editedSinceSubmit
            ? 'edited_after_submit'
            : input.gradeStatus === 'approved'
              ? 'reviewed'
              : 'submitted',
      });
    }

    return updated;
  }

  async listGomokuStrategies(): Promise<UploadedGomokuStrategy[]> {
    const items = await this.runTx<UploadedGomokuStrategy[]>(
      'gomoku_strategies',
      'readonly',
      (s) => s.getAll()
    );
    return items.sort((a, b) => a.studentName.localeCompare(b.studentName));
  }

  async upsertGomokuStrategy(input: {
    studentName: string;
    strategyName: string;
    sourceCode: string;
    uploadedByProfileId: string;
  }): Promise<UploadedGomokuStrategy> {
    const cleanName = input.studentName.trim();
    const studentKey = cleanName.toLowerCase().replace(/\s+/g, ' ');
    const existing = await this.runTx<UploadedGomokuStrategy | undefined>(
      'gomoku_strategies',
      'readonly',
      (s) => s.get(studentKey)
    );
    const nextVersion = existing ? existing.version + 1 : 1;
    const record: UploadedGomokuStrategy = {
      studentKey,
      studentName: cleanName,
      strategyName: input.strategyName.trim() || 'MyStrategy',
      version: nextVersion,
      sourceCode: input.sourceCode,
      uploadedByProfileId: input.uploadedByProfileId,
      uploadedAt: new Date().toISOString(),
    };
    await this.runTx('gomoku_strategies', 'readwrite', (s) => s.put(record));
    return record;
  }

  async deleteGomokuStrategy(studentKey: string): Promise<void> {
    await this.runTx('gomoku_strategies', 'readwrite', (s) => s.delete(studentKey));
  }

  async exportClassData(): Promise<string> {
    const [profiles, workspaces, submissions, gomokuStrategies] = await Promise.all([
      this.listProfiles(),
      this.listAllWorkspaces(),
      this.listAllSubmissions(),
      this.listGomokuStrategies(),
    ]);
    return JSON.stringify(
      {
        format: 'chat-gp-teen-class-bundle-v1',
        exportedAt: new Date().toISOString(),
        profiles,
        workspaces,
        submissions,
        gomokuStrategies,
      },
      null,
      2
    );
  }

  async importClassData(
    jsonPayload: string
  ): Promise<{ importedSubmissions: number }> {
    const data = JSON.parse(jsonPayload) as {
      profiles?: StudentProfile[];
      workspaces?: StudentWorkspace[];
      submissions?: SubmissionRevision[];
      gomokuStrategies?: UploadedGomokuStrategy[];
    };
    for (const p of data.profiles ?? []) {
      await this.runTx('profiles', 'readwrite', (s) => s.put(p));
    }
    for (const w of data.workspaces ?? []) {
      await this.runTx('workspaces', 'readwrite', (s) => s.put(w));
    }
    for (const strat of data.gomokuStrategies ?? []) {
      await this.runTx('gomoku_strategies', 'readwrite', (s) => s.put(strat));
    }
    let count = 0;
    for (const sub of data.submissions ?? []) {
      await this.runTx('submissions', 'readwrite', (s) => s.put(sub));
      count++;
    }
    return { importedSubmissions: count };
  }
}

export const defaultPlatformProvider: PlatformDataProvider =
  new IndexedDBPlatformProvider();
