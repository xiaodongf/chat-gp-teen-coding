import React, { useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import {
  Play,
  Square,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Edit3,
  Check,
  Code2,
  FileText,
  CornerDownLeft,
} from 'lucide-react';
import type { NotebookCell, NotebookDocument, StdinRequest } from '../core/types';
import { createCell } from '../core/formats/ipynb';
import { CodeMirrorEditor } from './CodeMirrorEditor';
import { OutputList } from '../renderers/OutputRenderer';

interface NotebookViewProps {
  notebook: NotebookDocument;
  onChange: (next: NotebookDocument) => void;
  runningCellId: string | null;
  stdinRequest: StdinRequest | null;
  onRunCell: (cellId: string) => Promise<void>;
  onStopExecution: () => void;
  onSubmitStdin: (value: string) => void;
  onCancelStdin: () => void;
  readOnly?: boolean;
}

export const NotebookView: React.FC<NotebookViewProps> = ({
  notebook,
  onChange,
  runningCellId,
  stdinRequest,
  onRunCell,
  onStopExecution,
  onSubmitStdin,
  onCancelStdin,
  readOnly = false,
}) => {
  const [editingMarkdownIds, setEditingMarkdownIds] = useState<Set<string>>(
    () => new Set()
  );
  const [stdinValue, setStdinValue] = useState('');
  const [selectedCellId, setSelectedCellId] = useState<string | null>(
    notebook.cells[0]?.id ?? null
  );

  const updateCell = (cellId: string, patch: Partial<NotebookCell>) => {
    onChange({
      ...notebook,
      cells: notebook.cells.map((c) => (c.id === cellId ? { ...c, ...patch } : c)),
    });
  };

  const insertCell = (index: number, type: 'code' | 'markdown') => {
    const fresh = createCell(
      type,
      type === 'markdown' ? '### Notes\n\nWrite your notes here...' : ''
    );
    const nextCells = [...notebook.cells];
    nextCells.splice(index, 0, fresh);
    onChange({ ...notebook, cells: nextCells });
    setSelectedCellId(fresh.id);
    if (type === 'markdown') {
      setEditingMarkdownIds((prev) => new Set(prev).add(fresh.id));
    }
  };

  const deleteCell = (cellId: string) => {
    if (notebook.cells.length <= 1) return;
    onChange({
      ...notebook,
      cells: notebook.cells.filter((c) => c.id !== cellId),
    });
  };

  const moveCell = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= notebook.cells.length) return;
    const next = [...notebook.cells];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    onChange({ ...notebook, cells: next });
  };

  const toggleMarkdownEdit = (cellId: string, edit: boolean) => {
    setEditingMarkdownIds((prev) => {
      const next = new Set(prev);
      if (edit) next.add(cellId);
      else next.delete(cellId);
      return next;
    });
  };

  const handleStdinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmitStdin(stdinValue);
    setStdinValue('');
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-5 space-y-3">
      {notebook.cells.map((cell, idx) => {
        const isSelected = selectedCellId === cell.id;
        const isRunning = runningCellId === cell.id;
        const isEditingMd = editingMarkdownIds.has(cell.id);

        return (
          <div key={cell.id} className="group">
            <div
              onClick={() => setSelectedCellId(cell.id)}
              className={`rounded-xl border transition bg-white dark:bg-slate-900/90 ${
                isRunning
                  ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                  : isSelected
                    ? 'border-indigo-400/80 dark:border-indigo-500/70 shadow-sm'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              {/* Subtle cell action strip */}
              {!readOnly && (
                <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-100 dark:border-slate-800/80 text-xs text-slate-500">
                  <div className="flex items-center gap-1.5">
                    {cell.cell_type === 'code' ? (
                      <Code2 className="w-3.5 h-3.5 text-indigo-500" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 text-emerald-500" />
                    )}
                    <span className="font-medium capitalize">{cell.cell_type}</span>
                    {cell.cell_type === 'code' && (
                      <span className="text-slate-400 ml-1">Shift+Enter to run</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100">
                    {cell.cell_type === 'markdown' && (
                      <button
                        type="button"
                        onClick={() => toggleMarkdownEdit(cell.id, !isEditingMd)}
                        className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                        title={isEditingMd ? 'Render Markdown' : 'Edit Markdown'}
                      >
                        {isEditingMd ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Edit3 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => moveCell(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                      title="Move cell up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveCell(idx, 1)}
                      disabled={idx === notebook.cells.length - 1}
                      className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                      title="Move cell down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteCell(cell.id)}
                      disabled={notebook.cells.length <= 1}
                      className="p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                      title="Delete cell"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Cell Body */}
              {cell.cell_type === 'markdown' ? (
                <div className="p-4">
                  {isEditingMd && !readOnly ? (
                    <div className="space-y-2">
                      <CodeMirrorEditor
                        value={cell.source}
                        onChange={(val) => updateCell(cell.id, { source: val })}
                        language="markdown"
                        onRun={() => toggleMarkdownEdit(cell.id, false)}
                        minHeight="70px"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => toggleMarkdownEdit(cell.id, false)}
                          className="px-2.5 py-1 rounded-md bg-indigo-600 text-white text-xs font-medium cursor-pointer"
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onDoubleClick={() => !readOnly && toggleMarkdownEdit(cell.id, true)}
                      className="md-prose text-sm text-slate-800 dark:text-slate-200 cursor-text"
                      dangerouslySetInnerHTML={{
                        __html: DOMPurify.sanitize(
                          marked.parse(cell.source || '*Empty text cell — double-click to edit*', {
                            async: false,
                          }) as string
                        ),
                      }}
                    />
                  )}
                </div>
              ) : (
                <div className="p-3 flex items-start gap-2.5">
                  {/* Colab-style Play/Stop Gutter */}
                  <div className="flex flex-col items-center gap-1 pt-0.5 w-11 shrink-0">
                    {isRunning ? (
                      <button
                        type="button"
                        onClick={onStopExecution}
                        className="w-8 h-8 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow-sm cursor-pointer"
                        title="Stop execution"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRunCell(cell.id)}
                        disabled={runningCellId !== null}
                        className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-indigo-600 hover:text-white text-slate-700 dark:text-slate-200 flex items-center justify-center transition disabled:opacity-40 cursor-pointer"
                        title="Run cell (Shift+Enter)"
                      >
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      </button>
                    )}
                    <span className="font-mono text-[11px] text-slate-400">
                      {isRunning
                        ? '[*]'
                        : cell.execution_count != null
                          ? `[${cell.execution_count}]`
                          : '[ ]'}
                    </span>
                  </div>

                  {/* Code Editor + Outputs + Inline Stdin */}
                  <div className="flex-1 min-w-0">
                    <CodeMirrorEditor
                      value={cell.source}
                      onChange={(val) => updateCell(cell.id, { source: val })}
                      language="python"
                      readOnly={readOnly}
                      onRun={() => onRunCell(cell.id)}
                      onRunAndAdvance={() => {
                        void onRunCell(cell.id);
                        const nextCell = notebook.cells[idx + 1];
                        if (nextCell) setSelectedCellId(nextCell.id);
                      }}
                    />

                    <OutputList outputs={cell.outputs ?? []} />

                    {/* Inline Colab-style Python input() prompt */}
                    {isRunning && stdinRequest && (
                      <form
                        onSubmit={handleStdinSubmit}
                        className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border-2 border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/50 px-3 py-2"
                      >
                        <span className="font-mono text-xs font-medium text-indigo-900 dark:text-indigo-200">
                          {stdinRequest.prompt || 'input():'}
                        </span>
                        <input
                          type="text"
                          autoFocus
                          value={stdinValue}
                          onChange={(e) => setStdinValue(e.target.value)}
                          placeholder="Type your response and press Enter..."
                          className="flex-1 min-w-[160px] rounded-md border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 px-2.5 py-1 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1 text-xs font-medium cursor-pointer"
                        >
                          <CornerDownLeft className="w-3 h-3" /> Send
                        </button>
                        <button
                          type="button"
                          onClick={onCancelStdin}
                          className="rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Between-cell Quick Insert Strip */}
            {!readOnly && (
              <div className="flex items-center justify-center gap-2 py-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition">
                <button
                  type="button"
                  onClick={() => insertCell(idx + 1, 'code')}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Code
                </button>
                <button
                  type="button"
                  onClick={() => insertCell(idx + 1, 'markdown')}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-300 hover:border-emerald-400 hover:text-emerald-600 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Text
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
