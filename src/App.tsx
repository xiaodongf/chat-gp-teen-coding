import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  FolderArchive,
  PanelLeft,
  PanelRight,
  Play,
  Plus,
  RotateCcw,
  Send,
  Square,
  Sun,
  Moon,
  RefreshCw,
  Trash2,
  Users,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Swords,
} from 'lucide-react';
import type {
  CatalogManifest,
  CellOutput,
  GradeStatus,
  KernelStatus,
  NotebookDocument,
  ProjectManifest,
  ProjectSnapshot,
  StdinRequest,
  StudentProfile,
  StudentWorkspace,
  SubmissionRevision,
  TestRunResult,
  UploadedGomokuStrategy,
  VariableInfo,
  WorkspaceFile,
  WorkspacePluginId,
} from './core/types';
import { PyodideWorkerKernel } from './core/kernel/PyodideKernel';
import type { KernelAdapter } from './core/kernel/KernelAdapter';
import { defaultPlatformProvider } from './core/storage/IndexedDBPlatformProvider';
import {
  fetchStarterFiles,
  loadCatalog,
  type ProjectTemplate,
} from './core/curriculum/catalogLoader';
import {
  createCell,
  createEmptyNotebook,
  parseIpynb,
  serializeIpynb,
} from './core/formats/ipynb';
import {
  exportWorkspaceAsZip,
  importWorkspaceFromZip,
  triggerBlobDownload,
} from './core/formats/zipBundle';
import { CatalogView } from './components/CatalogView';
import { NotebookView } from './components/NotebookView';
import { FileExplorer } from './components/FileExplorer';
import { CodeMirrorEditor } from './components/CodeMirrorEditor';
import { RightDrawer, type DrawerTab } from './components/RightDrawer';
import { SubmitModal } from './components/SubmitModal';
import { ProfileModal } from './components/ProfileModal';
import { InstructorDashboard } from './components/InstructorDashboard';
import { GomokuArena } from './components/gomoku/GomokuArena';

type AppView = 'catalog' | 'workspace' | 'instructor';

function languageFromPath(path: string): 'python' | 'json' | 'markdown' | 'plain' {
  if (path.endsWith('.py')) return 'python';
  if (path.endsWith('.json')) return 'json';
  if (path.endsWith('.md')) return 'markdown';
  return 'plain';
}

export default function App() {
  const provider = defaultPlatformProvider;
  const kernelRef = useRef<KernelAdapter | null>(null);
  if (!kernelRef.current) {
    kernelRef.current = new PyodideWorkerKernel();
  }
  const kernel = kernelRef.current;

  const [darkMode, setDarkMode] = useState(false);
  const [view, setView] = useState<AppView>('catalog');
  const [catalog, setCatalog] = useState<CatalogManifest | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Profiles & multi-student data
  const [profiles, setProfiles] = useState<StudentProfile[]>([]);
  const [activeProfile, setActiveProfile] = useState<StudentProfile | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [allWorkspaces, setAllWorkspaces] = useState<StudentWorkspace[]>([]);
  const [allSubmissions, setAllSubmissions] = useState<SubmissionRevision[]>([]);
  const [uploadedGomokuStrategies, setUploadedGomokuStrategies] = useState<
    UploadedGomokuStrategy[]
  >([]);

  // Active Workspace state
  const [workspace, setWorkspace] = useState<StudentWorkspace | null>(null);
  const [activeManifest, setActiveManifest] = useState<ProjectManifest | null>(null);
  const [activeFilePath, setActiveFilePath] = useState<string>('main.ipynb');
  const [activePluginView, setActivePluginView] = useState<WorkspacePluginId | null>(null);
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [showExplorer, setShowExplorer] = useState(false);
  const [showRightDrawer, setShowRightDrawer] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('variables');
  const [workspaceSubmissions, setWorkspaceSubmissions] = useState<SubmissionRevision[]>([]);
  const [workspaceSnapshots, setWorkspaceSnapshots] = useState<ProjectSnapshot[]>([]);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [reviewingStudentName, setReviewingStudentName] = useState<string | null>(null);

  // Kernel live state
  const [kernelStatus, setKernelStatus] = useState<KernelStatus>('idle');
  const [kernelDetail, setKernelDetail] = useState<string>('');
  const [runningCellId, setRunningCellId] = useState<string | null>(null);
  const [stdinRequest, setStdinRequest] = useState<StdinRequest | null>(null);
  const [variables, setVariables] = useState<VariableInfo[]>([]);
  const [testResult, setTestResult] = useState<TestRunResult | null>(null);
  const [runningTests, setRunningTests] = useState(false);

  // Toast banner
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [view]);

  // Subscribe to kernel status & stdin requests
  useEffect(() => {
    const unsubStatus = kernel.onStatusChange((status, detail) => {
      setKernelStatus(status);
      setKernelDetail(detail ?? '');
    });
    const unsubStdin = kernel.onStdinRequest((req) => {
      setStdinRequest(req);
    });
    return () => {
      unsubStatus();
      unsubStdin();
    };
  }, [kernel]);

  const refreshPlatformData = useCallback(async () => {
    const [profs, wsAll, subAll, gomokuStrats] = await Promise.all([
      provider.listProfiles(),
      provider.listAllWorkspaces(),
      provider.listAllSubmissions(),
      provider.listGomokuStrategies(),
    ]);
    setProfiles(profs);
    setAllWorkspaces(wsAll);
    setAllSubmissions(subAll);
    setUploadedGomokuStrategies(gomokuStrats);
    return profs;
  }, [provider]);

  // Initial load: catalog + profiles + optional ?ipynb= URL import
  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const [cat, profs, savedId] = await Promise.all([
          loadCatalog(),
          refreshPlatformData(),
          provider.getActiveProfileId(),
        ]);
        if (cancelled) return;
        setCatalog(cat);
        const picked =
          profs.find((p) => p.id === savedId) ??
          profs.find((p) => p.role === 'student') ??
          profs[0] ??
          null;
        setActiveProfile(picked);
        if (picked) {
          await provider.setActiveProfileId(picked.id);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : String(err));
        }
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [provider, refreshPlatformData]);

  // Helper: persist workspace (debounced) & sync virtual FS to Pyodide
  const persistAndSyncWorkspace = useCallback(
    (nextWs: StudentWorkspace, changedPaths?: string[]) => {
      setWorkspace(nextWs);
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(async () => {
        await provider.saveWorkspace(nextWs);
        setAllWorkspaces((prev) => {
          const idx = prev.findIndex((w) => w.id === nextWs.id);
          if (idx === -1) return [...prev, nextWs];
          const copy = [...prev];
          copy[idx] = nextWs;
          return copy;
        });
      }, 250);

      void kernel.syncWorkspaceFiles(nextWs.files, changedPaths);
    },
    [kernel, provider]
  );

  // Open a project for a specific student (either current student or instructor reviewing a student)
  const openProjectForStudent = useCallback(
    async (
      project: ProjectManifest,
      studentId: string,
      reviewLabel: string | null = null
    ) => {
      try {
        let ws = await provider.getWorkspace(studentId, project.id);
        if (!ws) {
          const starterFiles = project.basePath
            ? await fetchStarterFiles(project)
            : {
                [project.entryNotebook]: {
                  path: project.entryNotebook,
                  content: serializeIpynb(createEmptyNotebook(project.title)),
                  encoding: 'utf-8' as const,
                  updatedAt: new Date().toISOString(),
                },
              };
          ws = {
            id: `${studentId}::${project.id}`,
            studentId,
            projectId: project.id,
            projectTitle: project.title,
            tier: project.tier,
            entryNotebook: project.entryNotebook,
            packages: project.packages,
            workspacePlugin: project.workspacePlugin,
            files: starterFiles,
            status: 'in_progress',
            editedSinceSubmit: false,
            latestSubmittedVersion: 0,
            updatedAt: new Date().toISOString(),
          };
          await provider.saveWorkspace(ws);
        }

        const [subs, snaps] = await Promise.all([
          provider.listSubmissions(studentId, project.id),
          provider.listSnapshots(studentId, project.id),
        ]);

        const filePaths = Object.keys(ws.files);
        const entry = ws.files[ws.entryNotebook]
          ? ws.entryNotebook
          : filePaths.find((p) => p.endsWith('.ipynb')) ?? filePaths[0] ?? 'main.ipynb';

        const pluginId = ws.workspacePlugin ?? project.workspacePlugin ?? null;
        const initialTabs = [entry];
        if (
          pluginId === 'gomoku-arena' &&
          ws.files['strategies/my_strategy.py'] &&
          !initialTabs.includes('strategies/my_strategy.py')
        ) {
          initialTabs.push('strategies/my_strategy.py');
        }

        setActiveManifest(project);
        setWorkspace(ws);
        setActiveFilePath(entry);
        setOpenTabs(initialTabs);
        setActivePluginView(pluginId);
        setShowExplorer(filePaths.length > 1 || project.tier !== 'small');
        setShowRightDrawer(
          pluginId === 'gomoku-arena' ? false : project.tier !== 'small' || subs.length > 0
        );
        setDrawerTab(project.hasTests ? 'tests' : subs.length > 0 ? 'submissions' : 'variables');
        setWorkspaceSubmissions(subs);
        setWorkspaceSnapshots(snaps);
        setVariables([]);
        setTestResult(null);
        setReviewingStudentName(reviewLabel);
        setView('workspace');

        // Restart kernel cleanly with this workspace's files & packages
        void kernel.restart(ws.files, ws.packages);
        void refreshPlatformData();
      } catch (err) {
        showToast(
          `Failed to open project: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    },
    [kernel, provider, refreshPlatformData, showToast]
  );

  // Check ?project=<id> or ?ipynb=<url> query param once ready
  const handledUrlParamRef = useRef(false);
  useEffect(() => {
    if (handledUrlParamRef.current || !activeProfile || !catalog) return;
    const params = new URLSearchParams(window.location.search);
    const projectId = params.get('project');
    if (projectId) {
      const target = catalog.projects.find((p) => p.id === projectId);
      if (target) {
        handledUrlParamRef.current = true;
        void openProjectForStudent(target, activeProfile.id, null);
        return;
      }
    }
    const ipynbUrl = params.get('ipynb');
    if (!ipynbUrl) return;
    handledUrlParamRef.current = true;
    void handleImportUrl(ipynbUrl);
  }, [activeProfile, catalog, openProjectForStudent]);

  const handleOpenProject = (project: ProjectManifest) => {
    if (!activeProfile) return;
    void openProjectForStudent(project, activeProfile.id, null);
  };

  const handleCreateFromTemplate = async (
    template: ProjectTemplate,
    customTitle: string
  ) => {
    if (!activeProfile) return;
    const slug =
      customTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || 'project';
    const projectId = `custom-${slug}-${Date.now().toString(36).slice(-4)}`;
    const files = template.buildFiles(customTitle);

    const ws: StudentWorkspace = {
      id: `${activeProfile.id}::${projectId}`,
      studentId: activeProfile.id,
      projectId,
      projectTitle: customTitle,
      tier: template.tier,
      entryNotebook: template.entryNotebook,
      packages: template.packages,
      files,
      status: 'in_progress',
      editedSinceSubmit: false,
      latestSubmittedVersion: 0,
      updatedAt: new Date().toISOString(),
    };
    await provider.saveWorkspace(ws);
    await refreshPlatformData();

    const manifest: ProjectManifest = {
      id: projectId,
      title: customTitle,
      trackId: 'custom',
      tier: template.tier,
      estimatedMinutes: 0,
      summary: template.summary,
      tags: ['custom'],
      packages: template.packages,
      entryNotebook: template.entryNotebook,
      files: Object.keys(files),
      hasTests: Object.keys(files).some((p) => p.startsWith('tests/')),
      basePath: '',
      isCustom: true,
    };
    await openProjectForStudent(manifest, activeProfile.id, null);
    showToast(`Created "${customTitle}"`);
  };

  const handleImportFile = async (file: File) => {
    if (!activeProfile) return;
    try {
      const now = new Date().toISOString();
      let files: Record<string, WorkspaceFile> = {};
      let projectTitle = file.name.replace(/\.(ipynb|zip)$/i, '') || 'Imported Project';
      let entryNotebook = 'main.ipynb';

      if (file.name.endsWith('.zip')) {
        const res = await importWorkspaceFromZip(file);
        files = res.files;
        projectTitle = res.projectName;
        entryNotebook =
          Object.keys(files).find((p) => p.endsWith('.ipynb')) ??
          Object.keys(files)[0] ??
          'main.ipynb';
      } else {
        const content = await file.text();
        // Validate / normalize as nbformat v4
        const parsed = parseIpynb(content);
        entryNotebook = file.name.endsWith('.ipynb') ? file.name : 'main.ipynb';
        files[entryNotebook] = {
          path: entryNotebook,
          content: serializeIpynb(parsed),
          encoding: 'utf-8',
          updatedAt: now,
        };
      }

      const projectId = `imported-${Date.now().toString(36)}`;
      const tier = Object.keys(files).length > 1 ? 'medium' : 'small';
      const ws: StudentWorkspace = {
        id: `${activeProfile.id}::${projectId}`,
        studentId: activeProfile.id,
        projectId,
        projectTitle,
        tier,
        entryNotebook,
        packages: [],
        files,
        status: 'in_progress',
        editedSinceSubmit: false,
        latestSubmittedVersion: 0,
        updatedAt: now,
      };
      await provider.saveWorkspace(ws);
      await refreshPlatformData();

      await openProjectForStudent(
        {
          id: projectId,
          title: projectTitle,
          trackId: 'custom',
          tier,
          estimatedMinutes: 0,
          summary: 'Imported project',
          tags: ['imported'],
          packages: [],
          entryNotebook,
          files: Object.keys(files),
          hasTests: Object.keys(files).some((p) => p.startsWith('tests/')),
          basePath: '',
          isCustom: true,
        },
        activeProfile.id,
        null
      );
      showToast(`Imported "${projectTitle}" (${Object.keys(files).length} file(s))`);
    } catch (err) {
      showToast(
        `Import failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleImportUrl = async (url: string) => {
    if (!activeProfile) return;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const parsed = parseIpynb(text);
      const filename = url.split('/').pop()?.split('?')[0] || 'notebook.ipynb';
      const title = filename.replace(/\.ipynb$/i, '');
      const projectId = `url-${Date.now().toString(36)}`;
      const now = new Date().toISOString();
      const ws: StudentWorkspace = {
        id: `${activeProfile.id}::${projectId}`,
        studentId: activeProfile.id,
        projectId,
        projectTitle: title,
        tier: 'small',
        entryNotebook: filename.endsWith('.ipynb') ? filename : 'main.ipynb',
        packages: [],
        files: {
          [filename.endsWith('.ipynb') ? filename : 'main.ipynb']: {
            path: filename.endsWith('.ipynb') ? filename : 'main.ipynb',
            content: serializeIpynb(parsed),
            encoding: 'utf-8',
            updatedAt: now,
          },
        },
        status: 'in_progress',
        editedSinceSubmit: false,
        latestSubmittedVersion: 0,
        updatedAt: now,
      };
      await provider.saveWorkspace(ws);
      await refreshPlatformData();
      await openProjectForStudent(
        {
          id: projectId,
          title,
          trackId: 'custom',
          tier: 'small',
          estimatedMinutes: 0,
          summary: `Loaded from ${url}`,
          tags: ['url'],
          packages: [],
          entryNotebook: ws.entryNotebook,
          files: Object.keys(ws.files),
          basePath: '',
          isCustom: true,
        },
        activeProfile.id,
        null
      );
      showToast(`Loaded notebook from URL: ${title}`);
    } catch (err) {
      showToast(
        `Could not load URL (check CORS/raw link): ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  };

  // Active notebook parsed from workspace.files[activeFilePath]
  const activeFile = workspace?.files[activeFilePath] ?? null;
  const isNotebookFile = activeFilePath.endsWith('.ipynb');

  const activeNotebook: NotebookDocument | null = useMemo(() => {
    if (!activeFile || !isNotebookFile) return null;
    return parseIpynb(activeFile.content);
  }, [activeFile, isNotebookFile]);

  const markEditedWorkspace = (
    ws: StudentWorkspace,
    updatedFiles: Record<string, WorkspaceFile>
  ): StudentWorkspace => {
    const editedAfter = ws.latestSubmittedVersion > 0;
    return {
      ...ws,
      files: updatedFiles,
      editedSinceSubmit: editedAfter,
      status: editedAfter ? 'edited_after_submit' : 'in_progress',
      updatedAt: new Date().toISOString(),
    };
  };

  const handleNotebookChange = (nextDoc: NotebookDocument) => {
    if (!workspace) return;
    const serialized = serializeIpynb(nextDoc);
    const updatedFiles: Record<string, WorkspaceFile> = {
      ...workspace.files,
      [activeFilePath]: {
        path: activeFilePath,
        content: serialized,
        encoding: 'utf-8',
        updatedAt: new Date().toISOString(),
      },
    };
    persistAndSyncWorkspace(
      markEditedWorkspace(workspace, updatedFiles),
      [activeFilePath]
    );
  };

  const handleTextFileChange = (nextContent: string) => {
    if (!workspace) return;
    const updatedFiles: Record<string, WorkspaceFile> = {
      ...workspace.files,
      [activeFilePath]: {
        path: activeFilePath,
        content: nextContent,
        encoding: 'utf-8',
        updatedAt: new Date().toISOString(),
      },
    };
    persistAndSyncWorkspace(
      markEditedWorkspace(workspace, updatedFiles),
      [activeFilePath]
    );
  };

  const handleSelectFile = (path: string) => {
    setActivePluginView(null);
    setActiveFilePath(path);
    setOpenTabs((prev) => (prev.includes(path) ? prev : [...prev, path]));
  };

  const handleCreateFile = (path: string) => {
    if (!workspace) return;
    if (workspace.files[path]) {
      handleSelectFile(path);
      return;
    }
    const content = path.endsWith('.ipynb')
      ? serializeIpynb(createEmptyNotebook(path))
      : path.endsWith('.py')
        ? `# ${path}\n\n`
        : path.endsWith('.json')
          ? '{}\n'
          : '';
    const updatedFiles: Record<string, WorkspaceFile> = {
      ...workspace.files,
      [path]: {
        path,
        content,
        encoding: 'utf-8',
        updatedAt: new Date().toISOString(),
      },
    };
    persistAndSyncWorkspace(markEditedWorkspace(workspace, updatedFiles), [path]);
    handleSelectFile(path);
    showToast(`Created ${path}`);
  };

  const handleDeleteFile = (path: string) => {
    if (!workspace || path === workspace.entryNotebook) return;
    const updatedFiles = { ...workspace.files };
    delete updatedFiles[path];
    persistAndSyncWorkspace(markEditedWorkspace(workspace, updatedFiles));
    setOpenTabs((prev) => prev.filter((p) => p !== path));
    if (activeFilePath === path) {
      setActiveFilePath(workspace.entryNotebook);
    }
    showToast(`Deleted ${path}`);
  };

  const handleUploadWorkspaceFiles = async (fileList: FileList) => {
    if (!workspace) return;
    const now = new Date().toISOString();
    const updatedFiles = { ...workspace.files };
    const changed: string[] = [];
    for (const f of Array.from(fileList)) {
      const content = await f.text();
      updatedFiles[f.name] = {
        path: f.name,
        content,
        encoding: 'utf-8',
        updatedAt: now,
      };
      changed.push(f.name);
    }
    persistAndSyncWorkspace(markEditedWorkspace(workspace, updatedFiles), changed);
    showToast(`Added ${changed.length} file(s) to /workspace`);
  };

  // Keep a ref to latest workspace so sequential Run All updates don't overwrite outputs
  const workspaceRef = useRef<StudentWorkspace | null>(null);
  workspaceRef.current = workspace;

  const executeSingleCell = useCallback(
    async (cellId: string): Promise<boolean> => {
      const currentWs = workspaceRef.current;
      if (!currentWs) return false;
      const nbFile = currentWs.files[activeFilePath];
      if (!nbFile || !activeFilePath.endsWith('.ipynb')) return false;
      const doc = parseIpynb(nbFile.content);
      const cell = doc.cells.find((c) => c.id === cellId);
      if (!cell || cell.cell_type !== 'code') return true;

      setRunningCellId(cellId);
      const streamedOutputs: CellOutput[] = [];

      const updateCellOutputs = (
        outputs: CellOutput[],
        execCount?: number | null
      ) => {
        const latestWs = workspaceRef.current;
        if (!latestWs) return;
        const latestFile = latestWs.files[activeFilePath];
        if (!latestFile) return;
        const latestDoc = parseIpynb(latestFile.content);
        const nextDoc: NotebookDocument = {
          ...latestDoc,
          cells: latestDoc.cells.map((c) =>
            c.id === cellId
              ? {
                  ...c,
                  outputs: [...outputs],
                  ...(execCount !== undefined ? { execution_count: execCount } : {}),
                }
              : c
          ),
        };
        const nextWs: StudentWorkspace = {
          ...latestWs,
          files: {
            ...latestWs.files,
            [activeFilePath]: {
              ...latestFile,
              content: serializeIpynb(nextDoc),
              updatedAt: new Date().toISOString(),
            },
          },
          updatedAt: new Date().toISOString(),
        };
        workspaceRef.current = nextWs;
        setWorkspace(nextWs);
      };

      updateCellOutputs([], cell.execution_count ?? null);

      try {
        const res = await kernel.executeCell(cell.source, (out) => {
          streamedOutputs.push(out);
          updateCellOutputs(streamedOutputs);
        });
        updateCellOutputs(res.outputs, res.executionCount);
        if (res.variables) setVariables(res.variables);
        if (workspaceRef.current) {
          await provider.saveWorkspace(workspaceRef.current);
        }
        return res.ok;
      } catch (err) {
        const errOut: CellOutput = {
          output_type: 'error',
          ename: 'RuntimeError',
          evalue: err instanceof Error ? err.message : String(err),
          traceback: [],
        };
        streamedOutputs.push(errOut);
        updateCellOutputs(streamedOutputs);
        return false;
      } finally {
        setRunningCellId(null);
      }
    },
    [activeFilePath, kernel, provider]
  );

  const handleRunAllCells = async () => {
    if (!activeNotebook) return;
    for (const cell of activeNotebook.cells) {
      if (cell.cell_type !== 'code') continue;
      const ok = await executeSingleCell(cell.id);
      if (!ok) break;
    }
  };

  const handleClearOutputs = () => {
    if (!activeNotebook) return;
    handleNotebookChange({
      ...activeNotebook,
      cells: activeNotebook.cells.map((c) =>
        c.cell_type === 'code'
          ? { ...c, outputs: [], execution_count: null }
          : c
      ),
    });
  };

  const handleRunTests = async (): Promise<TestRunResult> => {
    setRunningTests(true);
    setShowRightDrawer(true);
    setDrawerTab('tests');
    try {
      if (workspace) {
        await kernel.syncWorkspaceFiles(workspace.files);
      }
      const res = await kernel.runTests('tests');
      setTestResult(res);
      return res;
    } finally {
      setRunningTests(false);
    }
  };

  const handleResetToStarter = async () => {
    if (!workspace || !activeManifest || !activeManifest.basePath) {
      showToast('Custom projects do not have a curriculum starter template.');
      return;
    }
    if (!window.confirm('Reset all files in this workspace back to the starter code? (Your submitted revisions stay safe in History.)')) {
      return;
    }
    const starterFiles = await fetchStarterFiles(activeManifest);
    const nextWs = markEditedWorkspace(workspace, starterFiles);
    persistAndSyncWorkspace(nextWs);
    setActiveFilePath(workspace.entryNotebook);
    setOpenTabs([workspace.entryNotebook]);
    showToast('Reset workspace to starter files');
  };

  const handleExportIpynb = () => {
    if (!activeFile || !isNotebookFile) return;
    const blob = new Blob([activeFile.content], { type: 'application/json' });
    triggerBlobDownload(blob, activeFilePath.split('/').pop() || 'notebook.ipynb');
    showToast(`Downloaded ${activeFilePath} (Google Colab compatible)`);
  };

  const handleExportZip = async () => {
    if (!workspace) return;
    const blob = await exportWorkspaceAsZip(workspace.projectId, workspace.files);
    triggerBlobDownload(blob, `${workspace.projectId}.zip`);
    showToast(`Exported ${workspace.projectId}.zip`);
  };

  const handleConfirmSubmit = async (
    note: string,
    attachedTests: TestRunResult | null
  ) => {
    if (!workspace) return;
    await provider.saveWorkspace(workspace);
    const rev = await provider.submitWork({
      studentId: workspace.studentId,
      projectId: workspace.projectId,
      studentNote: note,
      filesSnapshot: workspace.files,
      testSummary:
        attachedTests && attachedTests.total > 0
          ? {
              passed: attachedTests.passed,
              total: attachedTests.total,
              failed: attachedTests.failed + attachedTests.errors,
            }
          : undefined,
    });
    const [updatedWs, subs] = await Promise.all([
      provider.getWorkspace(workspace.studentId, workspace.projectId),
      provider.listSubmissions(workspace.studentId, workspace.projectId),
    ]);
    if (updatedWs) setWorkspace(updatedWs);
    setWorkspaceSubmissions(subs);
    await refreshPlatformData();
    setShowRightDrawer(true);
    setDrawerTab('submissions');
    showToast(`Submitted revision v${rev.version}! You can keep editing & resubmit anytime.`);
  };

  const handleSaveSnapshot = async (label: string) => {
    if (!workspace) return;
    await provider.saveSnapshot({
      studentId: workspace.studentId,
      projectId: workspace.projectId,
      label,
      filesSnapshot: workspace.files,
    });
    const snaps = await provider.listSnapshots(workspace.studentId, workspace.projectId);
    setWorkspaceSnapshots(snaps);
    showToast(`Saved snapshot "${label}"`);
  };

  const handleDeleteSnapshot = async (snapshotId: string) => {
    if (!workspace) return;
    await provider.deleteSnapshot(snapshotId);
    const snaps = await provider.listSnapshots(workspace.studentId, workspace.projectId);
    setWorkspaceSnapshots(snaps);
  };

  const handleRestoreFiles = (
    restoredFiles: Record<string, WorkspaceFile>,
    label: string
  ) => {
    if (!workspace) return;
    const nextWs = markEditedWorkspace(workspace, restoredFiles);
    persistAndSyncWorkspace(nextWs);
    showToast(`Restored "${label}" into your draft editor`);
  };

  const handleSelectProfile = async (profile: StudentProfile) => {
    setActiveProfile(profile);
    await provider.setActiveProfileId(profile.id);
    setWorkspace(null);
    setReviewingStudentName(null);
    setView(profile.role === 'instructor' ? 'instructor' : 'catalog');
    showToast(`Signed in as ${profile.displayName}`);
  };

  const handleCreateProfile = async (input: {
    displayName: string;
    role: 'student' | 'instructor';
    pin?: string;
  }) => {
    const created = await provider.createProfile(input);
    await refreshPlatformData();
    await handleSelectProfile(created);
  };

  const handleSaveInstructorReview = async (input: {
    revisionId: string;
    instructorFeedback: string;
    gradeStatus: GradeStatus;
  }) => {
    await provider.reviewSubmission(input);
    await refreshPlatformData();
    showToast('Saved instructor review & feedback');
  };

  const handleOpenStudentFromInstructor = (studentId: string, projectId: string) => {
    if (!catalog) return;
    const student = profiles.find((p) => p.id === studentId);
    const manifest = catalog.projects.find((p) => p.id === projectId);
    if (!manifest) return;
    void openProjectForStudent(
      manifest,
      studentId,
      student ? student.displayName : studentId
    );
  };

  const studentWorkspaces = useMemo(
    () =>
      activeProfile
        ? allWorkspaces.filter((w) => w.studentId === activeProfile.id)
        : [],
    [activeProfile, allWorkspaces]
  );

  const studentSubmissions = useMemo(
    () =>
      activeProfile
        ? allSubmissions.filter((s) => s.studentId === activeProfile.id)
        : [],
    [activeProfile, allSubmissions]
  );

  const kernelBadge = () => {
    if (kernelStatus === 'loading') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
          <Loader2 className="w-3 h-3 animate-spin" />
          {kernelDetail || 'Loading Pyodide...'}
        </span>
      );
    }
    if (kernelStatus === 'running' || kernelStatus === 'waiting_input') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
          <Loader2 className="w-3 h-3 animate-spin" />
          {kernelStatus === 'waiting_input' ? 'Waiting for input()' : 'Running...'}
        </span>
      );
    }
    if (kernelStatus === 'error') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-3 h-3" /> Kernel Error
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="w-3 h-3" />
        {kernelStatus === 'ready' ? 'Python 3.12 Ready' : 'Pyodide Standby'}
      </span>
    );
  };

  if (loadError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-rose-300 bg-rose-50 p-6 text-sm text-rose-800">
          <strong>Could not initialize playground:</strong> {loadError}
        </div>
      </div>
    );
  }

  if (!catalog || !activeProfile) {
    return (
      <div className="min-h-screen flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading Chat-GP-Teen Python Studio...
      </div>
    );
  }

  const workspaceHasTests = workspace
    ? Object.keys(workspace.files).some(
        (p) => p.startsWith('tests/') && p.endsWith('.py')
      )
    : false;

  const submitButtonLabel = workspace
    ? workspace.latestSubmittedVersion === 0
      ? 'Submit Work'
      : workspace.editedSinceSubmit
        ? `Update Submission (v${workspace.latestSubmittedVersion + 1})`
        : `Resubmit (v${workspace.latestSubmittedVersion + 1})`
    : 'Submit Work';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Global Top Bar */}
      <header className="sticky top-0 z-30 h-13 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs px-4 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            setReviewingStudentName(null);
            setView('catalog');
          }}
          className="flex items-center gap-2.5 text-left cursor-pointer"
        >
          <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white font-bold text-sm flex items-center justify-center shadow-xs">
            Py
          </div>
          <div className="hidden sm:block">
            <div className="text-sm font-bold leading-tight">
              Chat-GP-Teen Python Studio
            </div>
            <div className="text-[11px] text-slate-500 leading-tight">
              Colab-Style In-Browser Playground
            </div>
          </div>
        </button>

        <div className="flex items-center gap-2">
          {kernelBadge()}
          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-indigo-400 text-xs font-medium cursor-pointer"
          >
            <span
              className="w-5 h-5 rounded-full text-white text-[10px] font-bold flex items-center justify-center"
              style={{ backgroundColor: activeProfile.avatarColor }}
            >
              {activeProfile.displayName.slice(0, 2).toUpperCase()}
            </span>
            <span>{activeProfile.displayName}</span>
            <Users className="w-3.5 h-3.5 text-slate-400" />
          </button>
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title="Toggle dark/light theme"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl border border-indigo-200 dark:border-indigo-800 bg-slate-900 text-white px-4 py-2.5 text-xs shadow-lg">
          {toast}
        </div>
      )}

      {/* VIEW: CATALOG */}
      {view === 'catalog' && (
        <main className="flex-1">
          <CatalogView
            catalog={catalog}
            activeProfile={activeProfile}
            studentWorkspaces={studentWorkspaces}
            studentSubmissions={studentSubmissions}
            onOpenProject={handleOpenProject}
            onCreateFromTemplate={handleCreateFromTemplate}
            onImportFile={handleImportFile}
            onImportUrl={handleImportUrl}
            onOpenInstructorDashboard={() => setView('instructor')}
          />
        </main>
      )}

      {/* VIEW: INSTRUCTOR DASHBOARD */}
      {view === 'instructor' && (
        <main className="flex-1">
          <InstructorDashboard
            profiles={profiles}
            projects={catalog.projects}
            workspaces={allWorkspaces}
            submissions={allSubmissions}
            onBack={() => setView('catalog')}
            onOpenStudentWorkspace={handleOpenStudentFromInstructor}
            onSaveReview={handleSaveInstructorReview}
            onExportClassBackup={() => provider.exportClassData()}
            onImportClassBackup={async (json) => {
              const res = await provider.importClassData(json);
              await refreshPlatformData();
              showToast(`Imported ${res.importedSubmissions} submission revision(s)`);
            }}
          />
        </main>
      )}

      {/* VIEW: WORKSPACE */}
      {view === 'workspace' && workspace && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Reviewing banner if instructor opened a student copy */}
          {reviewingStudentName && (
            <div className="bg-purple-600 text-white px-4 py-1.5 text-xs flex items-center justify-between">
              <span>
                Instructor Review Mode: Viewing &amp; running{' '}
                <strong>{reviewingStudentName}&apos;s</strong> workspace for{' '}
                <strong>{workspace.projectTitle}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setReviewingStudentName(null);
                  setView('instructor');
                }}
                className="underline font-semibold cursor-pointer"
              >
                Back to Dashboard
              </button>
            </div>
          )}

          {/* Student Feedback Banner */}
          {!reviewingStudentName && workspace.latestFeedback && (
            <div className="bg-sky-50 dark:bg-sky-950/60 border-b border-sky-200 dark:border-sky-800 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="px-2 py-0.5 rounded-full bg-sky-600 text-white font-semibold mr-2">
                  Instructor Feedback
                </span>
                <span className="text-sky-950 dark:text-sky-100">
                  {workspace.latestFeedback}
                </span>
              </div>
              <span className="text-sky-700 dark:text-sky-300">
                You can edit your code below and resubmit anytime.
              </span>
            </div>
          )}

          {/* Workspace Toolbar */}
          <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setReviewingStudentName(null);
                  setView('catalog');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Catalog
              </button>
              <button
                type="button"
                onClick={() => setShowExplorer((v) => !v)}
                className={`p-1.5 rounded-lg border cursor-pointer ${
                  showExplorer
                    ? 'border-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title="Toggle File Explorer"
              >
                <PanelLeft className="w-4 h-4" />
              </button>
              <span className="font-bold text-sm">{workspace.projectTitle}</span>
              {workspace.editedSinceSubmit && workspace.latestSubmittedVersion > 0 ? (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-medium">
                  Edited after v{workspace.latestSubmittedVersion}
                </span>
              ) : workspace.latestSubmittedVersion > 0 ? (
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-medium">
                  Submitted v{workspace.latestSubmittedVersion}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  Draft
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(workspace.workspacePlugin ?? activeManifest?.workspacePlugin) ===
                'gomoku-arena' && (
                <button
                  type="button"
                  onClick={() =>
                    setActivePluginView((v) =>
                      v === 'gomoku-arena' ? null : 'gomoku-arena'
                    )
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-semibold border cursor-pointer ${
                    activePluginView === 'gomoku-arena'
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100'
                  }`}
                >
                  <Swords className="w-3.5 h-3.5" /> Gomoku Arena
                </button>
              )}
              {!activePluginView && isNotebookFile && activeNotebook && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      handleNotebookChange({
                        ...activeNotebook,
                        cells: [...activeNotebook.cells, createCell('code', '')],
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Code
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleNotebookChange({
                        ...activeNotebook,
                        cells: [
                          ...activeNotebook.cells,
                          createCell('markdown', '### Notes\n\n'),
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Text
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRunAllCells()}
                    disabled={runningCellId !== null}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium disabled:opacity-40 cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-current" /> Run All
                  </button>
                </>
              )}
              {runningCellId && (
                <button
                  type="button"
                  onClick={() => void kernel.interrupt()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 text-white font-medium cursor-pointer"
                >
                  <Square className="w-3 h-3 fill-current" /> Stop
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  await kernel.restart(workspace.files, workspace.packages);
                  setVariables([]);
                  showToast('Python runtime restarted cleanly');
                }}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                title="Restart Python Runtime"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              {isNotebookFile && (
                <button
                  type="button"
                  onClick={handleClearOutputs}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  title="Clear cell outputs"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              {activeManifest?.basePath && !reviewingStudentName && (
                <button
                  type="button"
                  onClick={() => void handleResetToStarter()}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  title="Reset to starter code"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
              {isNotebookFile && (
                <button
                  type="button"
                  onClick={handleExportIpynb}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  title="Download .ipynb (Google Colab compatible)"
                >
                  <Download className="w-3.5 h-3.5" /> .ipynb
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleExportZip()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                title="Export full project as .zip"
              >
                <FolderArchive className="w-3.5 h-3.5" /> .zip
              </button>
              {!reviewingStudentName && (
                <button
                  type="button"
                  onClick={() => setSubmitModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold shadow-xs cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" /> {submitButtonLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowRightDrawer((v) => !v)}
                className={`p-1.5 rounded-lg border cursor-pointer ${
                  showRightDrawer
                    ? 'border-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title="Toggle Variables, Tests, Submissions & Snapshots Drawer"
              >
                <PanelRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 3-Pane Workspace Body */}
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {showExplorer && (
              <div className="w-56 shrink-0 overflow-y-auto">
                <FileExplorer
                  files={workspace.files}
                  activePath={activeFilePath}
                  entryNotebook={workspace.entryNotebook}
                  onSelectFile={handleSelectFile}
                  onCreateFile={handleCreateFile}
                  onDeleteFile={handleDeleteFile}
                  onUploadFiles={handleUploadWorkspaceFiles}
                  readOnly={Boolean(reviewingStudentName)}
                />
              </div>
            )}

            {/* Center Notebook, Code File Editor, or Workspace Plugin */}
            <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
              {(openTabs.length > 1 ||
                Boolean(workspace.workspacePlugin ?? activeManifest?.workspacePlugin)) && (
                <div className="flex items-center gap-1 px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900 overflow-x-auto text-xs">
                  {(workspace.workspacePlugin ?? activeManifest?.workspacePlugin) ===
                    'gomoku-arena' && (
                    <button
                      type="button"
                      onClick={() => setActivePluginView('gomoku-arena')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold whitespace-nowrap cursor-pointer ${
                        activePluginView === 'gomoku-arena'
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/60'
                      }`}
                    >
                      <Swords className="w-3.5 h-3.5" /> Gomoku Arena
                    </button>
                  )}
                  {openTabs.map((path) => (
                    <button
                      key={path}
                      type="button"
                      onClick={() => {
                        setActivePluginView(null);
                        setActiveFilePath(path);
                      }}
                      className={`px-2.5 py-1 rounded-md font-mono whitespace-nowrap cursor-pointer ${
                        !activePluginView && activeFilePath === path
                          ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 font-semibold shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      {path}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex-1 overflow-y-auto">
                {activePluginView === 'gomoku-arena' ? (
                  <GomokuArena
                    kernel={kernel}
                    workspace={workspace}
                    activeProfile={activeProfile}
                    uploadedStrategies={uploadedGomokuStrategies}
                    onUploadStrategy={async (input) => {
                      const saved = await provider.upsertGomokuStrategy({
                        ...input,
                        uploadedByProfileId: activeProfile.id,
                      });
                      await refreshPlatformData();
                      return saved;
                    }}
                    onDeleteStrategy={async (studentKey) => {
                      await provider.deleteGomokuStrategy(studentKey);
                      await refreshPlatformData();
                      showToast('Removed strategy from Arena pool');
                    }}
                    onOpenStrategyFile={(path) => handleSelectFile(path)}
                    onNotify={showToast}
                  />
                ) : isNotebookFile && activeNotebook ? (
                  <NotebookView
                    notebook={activeNotebook}
                    onChange={handleNotebookChange}
                    runningCellId={runningCellId}
                    stdinRequest={stdinRequest}
                    onRunCell={async (cellId) => {
                      await executeSingleCell(cellId);
                    }}
                    onStopExecution={() => void kernel.interrupt()}
                    onSubmitStdin={(val) => kernel.submitStdin(val)}
                    onCancelStdin={() => kernel.cancelStdin()}
                  />
                ) : activeFile ? (
                  <div className="max-w-5xl mx-auto p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                        /workspace/{activeFilePath}
                      </span>
                      <span>
                        Auto-saved &amp; synced to Python kernel (imports reload automatically)
                      </span>
                    </div>
                    <CodeMirrorEditor
                      value={activeFile.content}
                      onChange={handleTextFileChange}
                      language={languageFromPath(activeFilePath)}
                      minHeight="480px"
                    />
                  </div>
                ) : null}
              </div>
            </div>

            {showRightDrawer && (
              <div className="w-76 shrink-0 overflow-hidden">
                <RightDrawer
                  activeTab={drawerTab}
                  onTabChange={setDrawerTab}
                  variables={variables}
                  testResult={testResult}
                  runningTests={runningTests}
                  onRunTests={() => void handleRunTests()}
                  submissions={workspaceSubmissions}
                  snapshots={workspaceSnapshots}
                  onSaveSnapshot={(label) => void handleSaveSnapshot(label)}
                  onDeleteSnapshot={(id) => void handleDeleteSnapshot(id)}
                  onRestoreFiles={handleRestoreFiles}
                  readOnly={Boolean(reviewingStudentName)}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      <ProfileModal
        open={profileModalOpen}
        profiles={profiles}
        activeProfileId={activeProfile.id}
        onSelectProfile={(p) => void handleSelectProfile(p)}
        onCreateProfile={handleCreateProfile}
        onClose={() => setProfileModalOpen(false)}
      />

      {workspace && (
        <SubmitModal
          open={submitModalOpen}
          studentName={activeProfile.displayName}
          projectTitle={workspace.projectTitle}
          nextVersion={workspace.latestSubmittedVersion + 1}
          fileCount={Object.keys(workspace.files).length}
          hasTests={workspaceHasTests}
          latestTestResult={testResult}
          onRunTests={handleRunTests}
          onConfirm={handleConfirmSubmit}
          onClose={() => setSubmitModalOpen(false)}
        />
      )}
    </div>
  );
}
