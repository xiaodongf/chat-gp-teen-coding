import type {
  CellOutput,
  ExecutionResult,
  KernelStatus,
  StdinRequest,
  TestRunResult,
  VariableInfo,
  WorkspaceFile,
} from '../types';
import type { KernelAdapter, KernelCapabilities } from './KernelAdapter';

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
  onOutput?: (output: CellOutput) => void;
  outputs: CellOutput[];
}

export class PyodideWorkerKernel implements KernelAdapter {
  private worker: Worker | null = null;
  private pending = new Map<string, PendingRequest>();
  private statusListeners = new Set<(s: KernelStatus, detail?: string) => void>();
  private stdinListeners = new Set<(req: StdinRequest | null) => void>();

  private interruptBuffer: SharedArrayBuffer | null = null;
  private interruptView: Int32Array | null = null;
  private stdinBuffer: SharedArrayBuffer | null = null;
  private stdinCtrl: Int32Array | null = null;
  private stdinData: Uint8Array | null = null;

  private lastFiles: Record<string, WorkspaceFile> = {};
  private lastPackages: string[] = [];
  private initPromise: Promise<void> | null = null;
  private reqCounter = 0;

  private supportsSAB(): boolean {
    return (
      typeof window !== 'undefined' &&
      window.crossOriginIsolated === true &&
      typeof SharedArrayBuffer !== 'undefined'
    );
  }

  getCapabilities(): KernelCapabilities {
    const sab = this.supportsSAB();
    return {
      name: 'Pyodide 3.12 (In-Browser Web Worker)',
      supportsInterrupt: sab,
      supportsInlineInput: sab,
    };
  }

  onStatusChange(
    listener: (status: KernelStatus, detail?: string) => void
  ): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  onStdinRequest(listener: (req: StdinRequest | null) => void): () => void {
    this.stdinListeners.add(listener);
    return () => this.stdinListeners.delete(listener);
  }

  private emitStatus(status: KernelStatus, detail?: string) {
    for (const cb of this.statusListeners) cb(status, detail);
  }

  private emitStdin(req: StdinRequest | null) {
    for (const cb of this.stdinListeners) cb(req);
  }

  private createWorker() {
    this.worker = new Worker(new URL('./pyodideWorker.ts', import.meta.url), {
      type: 'module',
    });

    if (this.supportsSAB()) {
      this.interruptBuffer = new SharedArrayBuffer(4);
      this.interruptView = new Int32Array(this.interruptBuffer);
      this.stdinBuffer = new SharedArrayBuffer(65536);
      this.stdinCtrl = new Int32Array(this.stdinBuffer, 0, 2);
      this.stdinData = new Uint8Array(this.stdinBuffer, 8);
    } else {
      this.interruptBuffer = null;
      this.interruptView = null;
      this.stdinBuffer = null;
      this.stdinCtrl = null;
      this.stdinData = null;
    }

    this.worker.onmessage = (event: MessageEvent) => {
      const msg = event.data as Record<string, unknown>;
      const type = String(msg.type ?? '');

      if (type === 'status') {
        this.emitStatus(
          msg.status as KernelStatus,
          typeof msg.detail === 'string' ? msg.detail : undefined
        );
        return;
      }

      if (type === 'stdin_request') {
        this.emitStatus('waiting_input', 'Waiting for student input...');
        this.emitStdin({ prompt: String(msg.prompt ?? '') });
        return;
      }

      if (type === 'stdin_done') {
        this.emitStdin(null);
        this.emitStatus('running');
        return;
      }

      if (type === 'output') {
        const req = this.pending.get(String(msg.id ?? ''));
        if (req) {
          const out = msg.output as CellOutput;
          req.outputs.push(out);
          req.onOutput?.(out);
        }
        return;
      }

      if (type === 'response') {
        const id = String(msg.id ?? '');
        const req = this.pending.get(id);
        if (!req) return;
        this.pending.delete(id);
        if (msg.ok) {
          req.resolve({ result: msg.result, outputs: req.outputs });
        } else {
          req.reject(new Error(String(msg.error ?? 'Worker error')));
        }
      }
    };

    this.worker.onerror = (err) => {
      this.emitStatus('error', err.message || 'Worker crashed');
    };
  }

  private send<T>(
    payload: Record<string, unknown>,
    onOutput?: (output: CellOutput) => void
  ): Promise<{ result: T; outputs: CellOutput[] }> {
    if (!this.worker) {
      throw new Error('Kernel worker is not initialized');
    }
    const id = `req_${++this.reqCounter}`;
    return new Promise((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
        onOutput,
        outputs: [],
      });
      this.worker!.postMessage({ ...payload, id });
    });
  }

  async init(options?: {
    files?: Record<string, WorkspaceFile>;
    packages?: string[];
  }): Promise<void> {
    if (options?.files) this.lastFiles = options.files;
    if (options?.packages) this.lastPackages = options.packages;

    if (this.initPromise) {
      await this.initPromise;
      if (options?.files) await this.syncWorkspaceFiles(options.files);
      if (options?.packages && options.packages.length > 0) {
        await this.installPackages(options.packages);
      }
      return;
    }

    this.createWorker();
    this.initPromise = this.send({
      type: 'init',
      interruptBuffer: this.interruptBuffer ?? undefined,
      stdinBuffer: this.stdinBuffer ?? undefined,
      files: this.lastFiles,
      packages: this.lastPackages,
    }).then(() => undefined);

    return this.initPromise;
  }

  async executeCell(
    code: string,
    onOutput?: (output: CellOutput) => void
  ): Promise<ExecutionResult> {
    await this.init();
    const { result, outputs } = await this.send<{
      ok: boolean;
      executionCount: number;
      durationMs: number;
      variables: VariableInfo[];
    }>({ type: 'execute', code }, onOutput);

    return {
      ok: result.ok,
      executionCount: result.executionCount,
      durationMs: result.durationMs,
      outputs,
      variables: result.variables,
    };
  }

  async syncWorkspaceFiles(
    files: Record<string, WorkspaceFile>,
    changedPaths?: string[]
  ): Promise<void> {
    this.lastFiles = files;
    if (!this.worker) return;
    await this.init();
    await this.send({ type: 'sync_files', files, changedPaths });
  }

  async installPackages(
    packages: string[]
  ): Promise<{ installed: string[]; failed: string[] }> {
    if (packages.length === 0) return { installed: [], failed: [] };
    await this.init();
    const { result } = await this.send<{ installed: string[]; failed: string[] }>({
      type: 'install_packages',
      packages,
    });
    return result;
  }

  async listVariables(): Promise<VariableInfo[]> {
    if (!this.worker) return [];
    await this.init();
    const { result } = await this.send<VariableInfo[]>({ type: 'list_variables' });
    return result;
  }

  async runTests(testDir = 'tests'): Promise<TestRunResult> {
    await this.init();
    const { result } = await this.send<TestRunResult>({
      type: 'run_tests',
      testDir,
    });
    return result;
  }

  async runJsonRpc<T = unknown>(
    pythonCode: string,
    payload?: unknown,
    timeoutMs?: number
  ): Promise<T> {
    await this.init();
    if (!timeoutMs || timeoutMs <= 0) {
      const { result } = await this.send<T>({
        type: 'run_json_rpc',
        code: pythonCode,
        payload: payload ?? null,
      });
      return result;
    }

    let timer: number | null = null;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => {
        void this.interrupt();
        reject(
          new Error(
            `Strategy timed out after ${(timeoutMs / 1000).toFixed(1)}s`
          )
        );
      }, timeoutMs);
    });

    try {
      const { result } = await Promise.race([
        this.send<T>({
          type: 'run_json_rpc',
          code: pythonCode,
          payload: payload ?? null,
        }),
        timeoutPromise,
      ]);
      return result;
    } finally {
      if (timer !== null) window.clearTimeout(timer);
    }
  }

  submitStdin(value: string): void {
    if (!this.stdinCtrl || !this.stdinData) return;
    const encoded = new TextEncoder().encode(value);
    const len = Math.min(encoded.length, this.stdinData.length);
    this.stdinData.set(encoded.subarray(0, len), 0);
    Atomics.store(this.stdinCtrl, 1, len);
    Atomics.store(this.stdinCtrl, 0, 2);
    Atomics.notify(this.stdinCtrl, 0, 1);
  }

  cancelStdin(): void {
    if (!this.stdinCtrl) return;
    Atomics.store(this.stdinCtrl, 0, 3);
    Atomics.notify(this.stdinCtrl, 0, 1);
    this.emitStdin(null);
  }

  async interrupt(): Promise<void> {
    this.cancelStdin();
    if (this.interruptView) {
      // Non-destructive KeyboardInterrupt (preserves session variables!)
      Atomics.store(this.interruptView, 0, 2);
      return;
    }
    // Safe fallback if SharedArrayBuffer is unavailable: terminate & restart cleanly
    await this.restart(this.lastFiles, this.lastPackages);
  }

  async restart(
    files?: Record<string, WorkspaceFile>,
    packages?: string[]
  ): Promise<void> {
    this.emitStdin(null);
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    for (const [, req] of this.pending) {
      req.reject(new Error('Runtime restarted'));
    }
    this.pending.clear();
    this.initPromise = null;
    this.emitStatus('idle');
    await this.init({
      files: files ?? this.lastFiles,
      packages: packages ?? this.lastPackages,
    });
  }

  dispose(): void {
    this.emitStdin(null);
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.pending.clear();
    this.initPromise = null;
  }
}
