import type {
  CellOutput,
  ExecutionResult,
  KernelStatus,
  StdinRequest,
  TestRunResult,
  VariableInfo,
  WorkspaceFile,
} from '../types';

export interface KernelCapabilities {
  name: string;
  supportsInterrupt: boolean;
  supportsInlineInput: boolean;
}

/**
 * Pluggable execution backend interface.
 * Default implementation: PyodideWorkerKernel (in-browser WebAssembly).
 * Future implementations: JupyterServerKernel / DockerSandboxKernel via WebSocket.
 */
export interface KernelAdapter {
  init(options?: {
    files?: Record<string, WorkspaceFile>;
    packages?: string[];
  }): Promise<void>;

  executeCell(
    code: string,
    onOutput?: (output: CellOutput) => void
  ): Promise<ExecutionResult>;

  syncWorkspaceFiles(
    files: Record<string, WorkspaceFile>,
    changedPaths?: string[]
  ): Promise<void>;

  installPackages(
    packages: string[]
  ): Promise<{ installed: string[]; failed: string[] }>;

  listVariables(): Promise<VariableInfo[]>;

  runTests(testDir?: string): Promise<TestRunResult>;

  /**
   * Execute an isolated Python snippet with JSON input/output (used by interactive
   * workspace plugins like Gomoku Arena without polluting the notebook namespace).
   */
  runJsonRpc<T = unknown>(
    pythonCode: string,
    payload?: unknown,
    timeoutMs?: number
  ): Promise<T>;

  interrupt(): Promise<void>;

  restart(
    files?: Record<string, WorkspaceFile>,
    packages?: string[]
  ): Promise<void>;

  submitStdin(value: string): void;
  cancelStdin(): void;

  onStatusChange(
    listener: (status: KernelStatus, detail?: string) => void
  ): () => void;

  onStdinRequest(listener: (req: StdinRequest | null) => void): () => void;

  getCapabilities(): KernelCapabilities;

  dispose(): void;
}
