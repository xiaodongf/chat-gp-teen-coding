/// <reference lib="webworker" />
import type {
  CellOutput,
  TestRunResult,
  VariableInfo,
  WorkspaceFile,
} from '../types';

const PYODIDE_INDEX_URL = 'https://cdn.jsdelivr.net/pyodide/v0.27.5/full/';
const PYODIDE_MODULE_URL = `${PYODIDE_INDEX_URL}pyodide.mjs`;

interface PyodideInterface {
  runPython: (code: string) => unknown;
  runPythonAsync: (code: string) => Promise<unknown>;
  loadPackage: (names: string | string[]) => Promise<void>;
  pyimport: (name: string) => unknown;
  setInterruptBuffer?: (buf: Int32Array) => void;
  globals: {
    get: (name: string) => unknown;
    set: (name: string, val: unknown) => void;
  };
  FS: {
    mkdirTree: (path: string) => void;
    writeFile: (path: string, data: string | Uint8Array) => void;
    unlink: (path: string) => void;
    rmdir: (path: string) => void;
    readdir: (path: string) => string[];
    stat: (path: string) => { mode: number };
    isDir: (mode: number) => boolean;
    chdir: (path: string) => void;
    analyzePath: (path: string) => { exists: boolean };
  };
}

let pyodide: PyodideInterface | null = null;
let interruptView: Int32Array | null = null;
let stdinCtrl: Int32Array | null = null;
let stdinData: Uint8Array | null = null;
let executionCounter = 0;
let activeExecId: string | null = null;

function post(msg: Record<string, unknown>) {
  self.postMessage(msg);
}

function emitOutput(output: CellOutput) {
  if (!activeExecId) return;
  post({ type: 'output', id: activeExecId, output });
}

function readStdinSync(promptText: string): string {
  if (!stdinCtrl || !stdinData) {
    throw new Error(
      'Interactive input() requires Cross-Origin Isolation (SharedArrayBuffer). Reload the page once or serve over localhost/HTTPS.'
    );
  }
  Atomics.store(stdinCtrl, 0, 1);
  Atomics.store(stdinCtrl, 1, 0);
  post({ type: 'stdin_request', prompt: promptText || '' });

  // Block worker thread cleanly until main thread resolves or cancels
  while (Atomics.load(stdinCtrl, 0) === 1) {
    Atomics.wait(stdinCtrl, 0, 1, 200);
    if (interruptView && Atomics.load(interruptView, 0) === 2) {
      Atomics.store(stdinCtrl, 0, 0);
      post({ type: 'stdin_done' });
      throw new Error('__STUDIO_KEYBOARD_INTERRUPT__');
    }
  }

  const state = Atomics.load(stdinCtrl, 0);
  const byteLen = Atomics.load(stdinCtrl, 1);
  Atomics.store(stdinCtrl, 0, 0);
  post({ type: 'stdin_done' });

  if (state === 3) {
    throw new Error('__STUDIO_KEYBOARD_INTERRUPT__');
  }

  const copy = new Uint8Array(byteLen);
  copy.set(stdinData.subarray(0, byteLen));
  return new TextDecoder().decode(copy);
}

const STUDIO_BOOTSTRAP_PY = `
import ast
import base64
import builtins
import importlib
import io
import json
import os
import sys
import time
import traceback
import unittest

if '/workspace' not in sys.path:
    sys.path.insert(0, '/workspace')

__studio_ns__ = {"__name__": "__main__", "__doc__": None}

_ERROR_HINTS = {
    "SyntaxError": "Check for missing colons (:), unclosed quotes, or mismatched parentheses.",
    "IndentationError": "Make sure all lines in the same block use consistent spaces (4 spaces per level).",
    "NameError": "That variable or function hasn't been defined yet—check spelling or run earlier cells first.",
    "TypeError": "You combined incompatible types (for example, adding a string and a number without int() or str()).",
    "IndexError": "You tried to access a list or string index that is out of range (remember indexing starts at 0).",
    "KeyError": "That key isn't in the dictionary. Use dict.get(key, default) to look up safely.",
    "ValueError": "The function got the right type, but an invalid value (e.g., int('abc')).",
    "ZeroDivisionError": "Check that the denominator isn't 0 before dividing.",
    "ModuleNotFoundError": "Install the package with %pip install <package> or check your local .py filename.",
    "RecursionError": "A function called itself too many times—check your base case.",
}

class _StreamProxy:
    def __init__(self, stream_name):
        self.stream_name = stream_name
    def write(self, text):
        if text:
            __js_emit_output__(json.dumps({
                "output_type": "stream",
                "name": self.stream_name,
                "text": str(text)
            }))
        return len(text)
    def flush(self):
        pass

def _format_rich_data(obj):
    data = {}
    if hasattr(obj, "_repr_html_"):
        try:
            html = obj._repr_html_()
            if isinstance(html, str):
                data["text/html"] = html
        except Exception:
            pass
    if hasattr(obj, "_repr_svg_"):
        try:
            svg = obj._repr_svg_()
            if isinstance(svg, str):
                data["image/svg+xml"] = svg
        except Exception:
            pass
    if hasattr(obj, "_repr_png_"):
        try:
            png = obj._repr_png_()
            if isinstance(png, bytes):
                data["image/png"] = base64.b64encode(png).decode("ascii")
            elif isinstance(png, str):
                data["image/png"] = png
        except Exception:
            pass
    try:
        data["text/plain"] = repr(obj)
    except Exception:
        data["text/plain"] = str(obj)
    return data

def display(*objs):
    for obj in objs:
        data = _format_rich_data(obj)
        __js_emit_output__(json.dumps({
            "output_type": "display_data",
            "data": data,
            "metadata": {}
        }))

__studio_ns__["display"] = display

def _studio_input(prompt=""):
    if prompt:
        sys.stdout.write(str(prompt))
    try:
        val = __js_read_stdin__(str(prompt))
    except Exception as exc:
        if "__STUDIO_KEYBOARD_INTERRUPT__" in str(exc):
            raise KeyboardInterrupt("Input cancelled")
        raise RuntimeError(str(exc))
    sys.stdout.write(str(val) + "\\n")
    return val

builtins.input = _studio_input

def _flush_matplotlib():
    if "matplotlib.pyplot" not in sys.modules:
        return
    try:
        plt = sys.modules["matplotlib.pyplot"]
        fignums = plt.get_fignums()
        for num in list(fignums):
            fig = plt.figure(num)
            buf = io.BytesIO()
            fig.savefig(buf, format="png", dpi=110, bbox_inches="tight")
            buf.seek(0)
            b64 = base64.b64encode(buf.read()).decode("ascii")
            __js_emit_output__(json.dumps({
                "output_type": "display_data",
                "data": {"image/png": b64},
                "metadata": {}
            }))
            plt.close(fig)
    except Exception:
        pass

def _patch_matplotlib_if_loaded():
    if "matplotlib" in sys.modules:
        try:
            import matplotlib
            matplotlib.use("Agg", force=False)
        except Exception:
            pass
    if "matplotlib.pyplot" in sys.modules:
        plt = sys.modules["matplotlib.pyplot"]
        if not getattr(plt, "_studio_patched", False):
            plt.show = lambda *a, **kw: _flush_matplotlib()
            plt._studio_patched = True

def __studio_invalidate_modules__(changed_paths):
    changed_norm = set(os.path.normpath(os.path.join('/workspace', p)) for p in changed_paths)
    to_remove = []
    for name, mod in list(sys.modules.items()):
        mod_file = getattr(mod, "__file__", None)
        if not mod_file:
            continue
        norm_file = os.path.normpath(mod_file)
        if norm_file.startswith("/workspace"):
            if not changed_norm or norm_file in changed_norm or any(
                os.path.dirname(p).startswith(os.path.dirname(norm_file)) for p in changed_norm
            ):
                to_remove.append(name)
    for name in to_remove:
        sys.modules.pop(name, None)
    importlib.invalidate_caches()

def _clean_traceback(exc):
    tb_lines = traceback.format_exception(type(exc), exc, exc.__traceback__)
    cleaned = []
    for line in tb_lines:
        if "studio_exec" in line or "_pyodide" in line or "pyodide/_base" in line:
            continue
        cleaned.append(line.rstrip("\\n"))
    if not cleaned:
        cleaned = [f"{type(exc).__name__}: {exc}"]
    return cleaned

def __studio_run_cell__(source, exec_count):
    old_out, old_err = sys.stdout, sys.stderr
    sys.stdout = _StreamProxy("stdout")
    sys.stderr = _StreamProxy("stderr")
    _patch_matplotlib_if_loaded()
    t0 = time.perf_counter()
    ok = True
    try:
        # Handle simple line magics
        lines = source.splitlines()
        cleaned_lines = []
        time_cell = False
        for line in lines:
            stripped = line.strip()
            if stripped == "%time" or stripped == "%%time":
                time_cell = True
                continue
            if stripped == "%who" or stripped == "%whos":
                names = [k for k in __studio_ns__ if not k.startswith("_") and k != "display"]
                print("Variables:", ", ".join(names) if names else "(none)")
                continue
            if stripped.startswith("!ls"):
                target = stripped[3:].strip() or "."
                full = os.path.join("/workspace", target)
                if os.path.isdir(full):
                    print("\\n".join(sorted(os.listdir(full))))
                else:
                    print(f"Directory not found: {target}")
                continue
            if stripped.startswith("!cat "):
                target = stripped[5:].strip()
                full = os.path.join("/workspace", target)
                if os.path.isfile(full):
                    with open(full, "r", encoding="utf-8", errors="replace") as f:
                        print(f.read())
                else:
                    print(f"File not found: {target}")
                continue
            cleaned_lines.append(line)

        code_to_run = "\\n".join(cleaned_lines)
        if code_to_run.strip():
            tree = ast.parse(code_to_run, filename=f"<cell [{exec_count}]>", mode="exec")
            last_expr = None
            if tree.body and isinstance(tree.body[-1], ast.Expr):
                last_expr = ast.Expression(body=tree.body.pop().value)
                ast.fix_missing_locations(last_expr)

            if tree.body:
                compiled_stmt = compile(tree, filename=f"<cell [{exec_count}]>", mode="exec")
                exec(compiled_stmt, __studio_ns__, __studio_ns__)

            _patch_matplotlib_if_loaded()

            if last_expr is not None:
                compiled_expr = compile(last_expr, filename=f"<cell [{exec_count}]>", mode="eval")
                result = eval(compiled_expr, __studio_ns__, __studio_ns__)
                _patch_matplotlib_if_loaded()
                if result is not None:
                    __js_emit_output__(json.dumps({
                        "output_type": "execute_result",
                        "execution_count": exec_count,
                        "data": _format_rich_data(result),
                        "metadata": {}
                    }))

        _flush_matplotlib()
        if time_cell:
            elapsed = (time.perf_counter() - t0) * 1000
            print(f"Wall time: {elapsed:.1f} ms")
    except BaseException as exc:
        ok = False
        ename = type(exc).__name__
        evalue = str(exc)
        __js_emit_output__(json.dumps({
            "output_type": "error",
            "ename": ename,
            "evalue": evalue,
            "traceback": _clean_traceback(exc),
            "hint": _ERROR_HINTS.get(ename)
        }))
    finally:
        sys.stdout = old_out
        sys.stderr = old_err

    return json.dumps({
        "ok": ok,
        "durationMs": round((time.perf_counter() - t0) * 1000, 1)
    })

def __studio_list_variables__():
    items = []
    skip_types = {"module"}
    for name, val in __studio_ns__.items():
        if name.startswith("_") or name == "display":
            continue
        tname = type(val).__name__
        if tname in skip_types:
            continue
        summary = ""
        if hasattr(val, "shape"):
            try:
                summary = f"shape={tuple(val.shape)}"
            except Exception:
                pass
        elif isinstance(val, (list, tuple, set, dict, str)):
            summary = f"len={len(val)}"
        try:
            preview = repr(val)
            if len(preview) > 90:
                preview = preview[:87] + "..."
        except Exception:
            preview = f"<{tname}>"
        items.append({
            "name": name,
            "type": tname,
            "summary": summary,
            "preview": preview
        })
    items.sort(key=lambda x: x["name"].lower())
    return json.dumps(items)

def __studio_run_tests__(test_dir="tests"):
    t0 = time.perf_counter()
    __studio_invalidate_modules__([])
    target_dir = os.path.join("/workspace", test_dir)
    cases = []
    raw_lines = []

    if not os.path.isdir(target_dir):
        return json.dumps({
            "passed": 0, "failed": 0, "errors": 0, "total": 0,
            "durationMs": 0, "cases": [],
            "rawOutput": f"No '{test_dir}/' folder found in this workspace."
        })

    test_files = []
    for root, _, files in os.walk(target_dir):
        for fn in sorted(files):
            if fn.startswith("test_") and fn.endswith(".py"):
                test_files.append(os.path.join(root, fn))

    if not test_files:
        return json.dumps({
            "passed": 0, "failed": 0, "errors": 0, "total": 0,
            "durationMs": 0, "cases": [],
            "rawOutput": f"No test_*.py files found under '{test_dir}/'."
        })

    for filepath in test_files:
        rel = os.path.relpath(filepath, "/workspace")
        mod_name = "_studio_test_" + rel.replace("/", "_").replace(".", "_")
        try:
            spec = importlib.util.spec_from_file_location(mod_name, filepath)
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
        except Exception as exc:
            msg = "\\n".join(_clean_traceback(exc))
            cases.append({
                "name": f"import {rel}",
                "file": rel,
                "status": "error",
                "durationMs": 0,
                "message": msg
            })
            raw_lines.append(f"ERROR collecting {rel}: {exc}")
            continue

        # 1) Plain pytest-style def test_*() functions
        for attr_name in sorted(dir(mod)):
            obj = getattr(mod, attr_name)
            if attr_name.startswith("test_") and callable(obj):
                ct0 = time.perf_counter()
                try:
                    obj()
                    dt = round((time.perf_counter() - ct0) * 1000, 1)
                    cases.append({"name": attr_name, "file": rel, "status": "passed", "durationMs": dt})
                    raw_lines.append(f"PASS {rel}::{attr_name} ({dt}ms)")
                except AssertionError as exc:
                    dt = round((time.perf_counter() - ct0) * 1000, 1)
                    tb = "\\n".join(_clean_traceback(exc))
                    cases.append({"name": attr_name, "file": rel, "status": "failed", "durationMs": dt, "message": tb})
                    raw_lines.append(f"FAIL {rel}::{attr_name}: {exc}")
                except Exception as exc:
                    dt = round((time.perf_counter() - ct0) * 1000, 1)
                    tb = "\\n".join(_clean_traceback(exc))
                    cases.append({"name": attr_name, "file": rel, "status": "error", "durationMs": dt, "message": tb})
                    raw_lines.append(f"ERROR {rel}::{attr_name}: {exc}")

            # 2) unittest.TestCase subclasses
            elif isinstance(obj, type) and issubclass(obj, unittest.TestCase) and obj is not unittest.TestCase:
                loader = unittest.TestLoader()
                for test_name in loader.getTestCaseNames(obj):
                    ct0 = time.perf_counter()
                    inst = obj(methodName=test_name)
                    res = unittest.TestResult()
                    inst.run(res)
                    dt = round((time.perf_counter() - ct0) * 1000, 1)
                    label = f"{attr_name}.{test_name}"
                    if res.wasSuccessful():
                        cases.append({"name": label, "file": rel, "status": "passed", "durationMs": dt})
                        raw_lines.append(f"PASS {rel}::{label}")
                    elif res.failures:
                        cases.append({"name": label, "file": rel, "status": "failed", "durationMs": dt, "message": res.failures[0][1]})
                        raw_lines.append(f"FAIL {rel}::{label}")
                    elif res.errors:
                        cases.append({"name": label, "file": rel, "status": "error", "durationMs": dt, "message": res.errors[0][1]})
                        raw_lines.append(f"ERROR {rel}::{label}")

    passed = sum(1 for c in cases if c["status"] == "passed")
    failed = sum(1 for c in cases if c["status"] == "failed")
    errors = sum(1 for c in cases if c["status"] == "error")
    total = len(cases)
    duration = round((time.perf_counter() - t0) * 1000, 1)
    raw_lines.append(f"\\nSummary: {passed} passed, {failed} failed, {errors} errors in {duration}ms")

    return json.dumps({
        "passed": passed,
        "failed": failed,
        "errors": errors,
        "total": total,
        "durationMs": duration,
        "cases": cases,
        "rawOutput": "\\n".join(raw_lines)
    })
`;

function clearDirRecursive(fs: PyodideInterface['FS'], dirPath: string) {
  if (!fs.analyzePath(dirPath).exists) return;
  for (const entry of fs.readdir(dirPath)) {
    if (entry === '.' || entry === '..') continue;
    const full = `${dirPath}/${entry}`;
    const stat = fs.stat(full);
    if (fs.isDir(stat.mode)) {
      clearDirRecursive(fs, full);
      fs.rmdir(full);
    } else {
      fs.unlink(full);
    }
  }
}

function writeWorkspaceFiles(
  files: Record<string, WorkspaceFile>,
  changedPaths?: string[]
) {
  if (!pyodide) return;
  const fs = pyodide.FS;
  fs.mkdirTree('/workspace');

  if (!changedPaths) {
    // Full sync: reset /workspace cleanly
    clearDirRecursive(fs, '/workspace');
  }

  for (const [relPath, file] of Object.entries(files)) {
    const clean = relPath.replace(/^\/+/, '');
    if (!clean) continue;
    const fullPath = `/workspace/${clean}`;
    const dir = fullPath.slice(0, fullPath.lastIndexOf('/'));
    if (dir) fs.mkdirTree(dir);
    if (file.encoding === 'base64') {
      const bin = atob(file.content);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      fs.writeFile(fullPath, arr);
    } else {
      fs.writeFile(fullPath, file.content);
    }
  }

  const invalidate = pyodide.globals.get('__studio_invalidate_modules__') as
    | ((paths: string[]) => void)
    | undefined;
  if (invalidate) {
    invalidate(changedPaths ?? []);
  }
}

async function installPackagesList(
  packages: string[]
): Promise<{ installed: string[]; failed: string[] }> {
  if (!pyodide || packages.length === 0) {
    return { installed: [], failed: [] };
  }
  const installed: string[] = [];
  const failed: string[] = [];
  const unique = Array.from(new Set(packages.map((p) => p.trim()).filter(Boolean)));
  if (unique.length === 0) return { installed, failed };

  post({ type: 'status', status: 'loading', detail: `Loading packages: ${unique.join(', ')}...` });

  // First try built-in Pyodide packages via loadPackage, fallback to micropip
  let micropipLoaded = false;
  for (const pkg of unique) {
    try {
      await pyodide.loadPackage(pkg);
      installed.push(pkg);
    } catch {
      try {
        if (!micropipLoaded) {
          await pyodide.loadPackage('micropip');
          micropipLoaded = true;
        }
        const micropip = pyodide.pyimport('micropip') as {
          install: (p: string) => Promise<void>;
        };
        await micropip.install(pkg);
        installed.push(pkg);
      } catch {
        failed.push(pkg);
      }
    }
  }
  post({ type: 'status', status: 'ready' });
  return { installed, failed };
}

function extractPipPackages(code: string): { packages: string[]; strippedCode: string } {
  const packages: string[] = [];
  const keptLines: string[] = [];
  for (const line of code.split('\n')) {
    const m = line.trim().match(/^[%!]pip\s+install\s+(.+)$/);
    if (m) {
      const tokens = m[1]
        .split(/\s+/)
        .filter((t) => t && !t.startsWith('-'));
      packages.push(...tokens);
    } else {
      keptLines.push(line);
    }
  }
  return { packages, strippedCode: keptLines.join('\n') };
}

async function ensurePyodide(
  interruptBuffer?: SharedArrayBuffer,
  stdinBuffer?: SharedArrayBuffer
) {
  if (interruptBuffer) {
    interruptView = new Int32Array(interruptBuffer);
  }
  if (stdinBuffer) {
    stdinCtrl = new Int32Array(stdinBuffer, 0, 2);
    stdinData = new Uint8Array(stdinBuffer, 8);
  }
  if (pyodide) return;

  post({ type: 'status', status: 'loading', detail: 'Loading Python 3.12 (Pyodide WASM)...' });
  const mod = (await import(/* @vite-ignore */ PYODIDE_MODULE_URL)) as {
    loadPyodide: (cfg: { indexURL: string }) => Promise<PyodideInterface>;
  };
  pyodide = await mod.loadPyodide({ indexURL: PYODIDE_INDEX_URL });

  if (interruptView && pyodide.setInterruptBuffer) {
    pyodide.setInterruptBuffer(interruptView);
  }

  pyodide.FS.mkdirTree('/workspace');
  pyodide.FS.chdir('/workspace');

  pyodide.globals.set('__js_emit_output__', (jsonStr: string) => {
    try {
      emitOutput(JSON.parse(jsonStr) as CellOutput);
    } catch {
      // ignore malformed output
    }
  });
  pyodide.globals.set('__js_read_stdin__', (promptText: string) => readStdinSync(promptText));

  pyodide.runPython(STUDIO_BOOTSTRAP_PY);
  post({ type: 'status', status: 'ready' });
}

self.onmessage = async (event: MessageEvent) => {
  const msg = event.data as Record<string, unknown>;
  const id = String(msg.id ?? '');
  const type = String(msg.type ?? '');

  try {
    if (type === 'init') {
      await ensurePyodide(
        msg.interruptBuffer as SharedArrayBuffer | undefined,
        msg.stdinBuffer as SharedArrayBuffer | undefined
      );
      if (msg.files) {
        writeWorkspaceFiles(msg.files as Record<string, WorkspaceFile>);
      }
      if (Array.isArray(msg.packages) && msg.packages.length > 0) {
        await installPackagesList(msg.packages as string[]);
      }
      post({ type: 'response', id, ok: true });
      return;
    }

    await ensurePyodide();
    if (!pyodide) throw new Error('Pyodide failed to initialize');

    if (type === 'sync_files') {
      writeWorkspaceFiles(
        msg.files as Record<string, WorkspaceFile>,
        msg.changedPaths as string[] | undefined
      );
      post({ type: 'response', id, ok: true });
      return;
    }

    if (type === 'install_packages') {
      const res = await installPackagesList(msg.packages as string[]);
      post({ type: 'response', id, ok: true, result: res });
      return;
    }

    if (type === 'execute') {
      if (interruptView) Atomics.store(interruptView, 0, 0);
      executionCounter += 1;
      activeExecId = id;
      post({ type: 'status', status: 'running' });

      const rawCode = String(msg.code ?? '');
      const { packages, strippedCode } = extractPipPackages(rawCode);
      if (packages.length > 0) {
        emitOutput({
          output_type: 'stream',
          name: 'stdout',
          text: `Installing packages: ${packages.join(', ')}...\n`,
        });
        const pkgRes = await installPackagesList(packages);
        if (pkgRes.installed.length > 0) {
          emitOutput({
            output_type: 'stream',
            name: 'stdout',
            text: `Installed: ${pkgRes.installed.join(', ')}\n`,
          });
        }
        if (pkgRes.failed.length > 0) {
          emitOutput({
            output_type: 'stream',
            name: 'stderr',
            text: `Could not install: ${pkgRes.failed.join(', ')}\n`,
          });
        }
        post({ type: 'status', status: 'running' });
      }

      // Auto-load common scientific packages if imported directly (matplotlib, numpy, pandas)
      const autoPkgs: string[] = [];
      if (/\b(import|from)\s+matplotlib\b/.test(strippedCode)) autoPkgs.push('matplotlib');
      if (/\b(import|from)\s+numpy\b/.test(strippedCode)) autoPkgs.push('numpy');
      if (/\b(import|from)\s+pandas\b/.test(strippedCode)) autoPkgs.push('pandas');
      if (autoPkgs.length > 0) {
        const missing = autoPkgs.filter((p) => {
          try {
            return !pyodide!.runPython(`"${p}" in sys.modules`);
          } catch {
            return true;
          }
        });
        if (missing.length > 0) {
          await installPackagesList(missing);
          post({ type: 'status', status: 'running' });
        }
      }

      const runner = pyodide.globals.get('__studio_run_cell__') as (
        code: string,
        count: number
      ) => string;
      const summaryJson = runner(strippedCode, executionCounter);
      const summary = JSON.parse(summaryJson) as { ok: boolean; durationMs: number };

      const listVars = pyodide.globals.get('__studio_list_variables__') as () => string;
      const variables = JSON.parse(listVars()) as VariableInfo[];

      activeExecId = null;
      post({ type: 'status', status: 'ready' });
      post({
        type: 'response',
        id,
        ok: true,
        result: {
          ok: summary.ok,
          executionCount: executionCounter,
          durationMs: summary.durationMs,
          variables,
        },
      });
      return;
    }

    if (type === 'list_variables') {
      const listVars = pyodide.globals.get('__studio_list_variables__') as () => string;
      const variables = JSON.parse(listVars()) as VariableInfo[];
      post({ type: 'response', id, ok: true, result: variables });
      return;
    }

    if (type === 'run_tests') {
      post({ type: 'status', status: 'running', detail: 'Running tests...' });
      const testRunner = pyodide.globals.get('__studio_run_tests__') as (
        dir: string
      ) => string;
      const result = JSON.parse(
        testRunner(String(msg.testDir ?? 'tests'))
      ) as TestRunResult;
      post({ type: 'status', status: 'ready' });
      post({ type: 'response', id, ok: true, result });
      return;
    }

    if (type === 'run_json_rpc') {
      if (interruptView) Atomics.store(interruptView, 0, 0);
      post({ type: 'status', status: 'running', detail: 'Running strategy...' });
      pyodide.globals.set('__rpc_code__', String(msg.code ?? ''));
      pyodide.globals.set('__rpc_payload_json__', JSON.stringify(msg.payload ?? null));
      const rawResult = pyodide.runPython(`
import json as _rpc_json
_rpc_ns = {"__rpc_payload__": _rpc_json.loads(__rpc_payload_json__)}
exec(__rpc_code__, _rpc_ns, _rpc_ns)
_rpc_json.dumps(_rpc_ns.get("__rpc_result__", None))
`) as string;
      post({ type: 'status', status: 'ready' });
      post({ type: 'response', id, ok: true, result: JSON.parse(rawResult) });
      return;
    }
  } catch (err) {
    activeExecId = null;
    post({ type: 'status', status: 'error', detail: String(err) });
    post({
      type: 'response',
      id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
