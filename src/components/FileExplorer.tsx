import React, { useRef, useState } from 'react';
import {
  FileCode2,
  FileJson,
  FileSpreadsheet,
  FileText,
  BookOpen,
  Folder,
  Plus,
  Upload,
  Trash2,
} from 'lucide-react';
import type { WorkspaceFile } from '../core/types';

interface FileExplorerProps {
  files: Record<string, WorkspaceFile>;
  activePath: string;
  entryNotebook: string;
  onSelectFile: (path: string) => void;
  onCreateFile: (path: string) => void;
  onDeleteFile: (path: string) => void;
  onUploadFiles: (files: FileList) => void;
  readOnly?: boolean;
}

function getFileIcon(path: string) {
  if (path.endsWith('.ipynb')) return <BookOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
  if (path.endsWith('.py')) return <FileCode2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />;
  if (path.endsWith('.json')) return <FileJson className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
  if (path.endsWith('.csv')) return <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-600 shrink-0" />;
  return <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
}

export const FileExplorer: React.FC<FileExplorerProps> = ({
  files,
  activePath,
  entryNotebook,
  onSelectFile,
  onCreateFile,
  onDeleteFile,
  onUploadFiles,
  readOnly = false,
}) => {
  const [creating, setCreating] = useState(false);
  const [newPath, setNewPath] = useState('');
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const sortedPaths = Object.keys(files).sort((a, b) => {
    if (a === entryNotebook) return -1;
    if (b === entryNotebook) return 1;
    const aDepth = a.includes('/') ? 1 : 0;
    const bDepth = b.includes('/') ? 1 : 0;
    if (aDepth !== bDepth) return aDepth - bDepth;
    return a.localeCompare(b);
  });

  // Group by top-level directory for clean readability
  const rootFiles: string[] = [];
  const folders = new Map<string, string[]>();
  for (const p of sortedPaths) {
    const slash = p.indexOf('/');
    if (slash === -1) {
      rootFiles.push(p);
    } else {
      const dir = p.slice(0, slash);
      if (!folders.has(dir)) folders.set(dir, []);
      folders.get(dir)!.push(p);
    }
  }

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newPath.trim().replace(/^\/+/, '');
    if (!cleaned) return;
    onCreateFile(cleaned);
    setNewPath('');
    setCreating(false);
  };

  const renderRow = (path: string, indent = false) => {
    const isActive = activePath === path;
    const displayName = indent ? path.slice(path.indexOf('/') + 1) : path;
    const isEntry = path === entryNotebook;

    return (
      <div
        key={path}
        className={`group flex items-center justify-between gap-1 rounded-md px-2 py-1.5 text-xs cursor-pointer transition ${
          indent ? 'pl-6' : ''
        } ${
          isActive
            ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200 font-semibold'
            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
        }`}
        onClick={() => onSelectFile(path)}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {getFileIcon(path)}
          <span className="truncate font-mono">{displayName}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {isEntry && (
            <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300">
              main
            </span>
          )}
          {!readOnly && !isEntry && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteFile(path);
              }}
              className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:text-rose-600 cursor-pointer"
              title={`Delete ${path}`}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col bg-slate-50 dark:bg-slate-900/60 border-r border-slate-200 dark:border-slate-800 p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Workspace (/workspace)
        </span>
        {!readOnly && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setCreating((v) => !v)}
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              title="New file (e.g. utils.py or data/items.json)"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              title="Upload file into /workspace"
            >
              <Upload className="w-3.5 h-3.5" />
            </button>
            <input
              ref={uploadInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onUploadFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
          </div>
        )}
      </div>

      {creating && !readOnly && (
        <form onSubmit={handleCreateSubmit} className="mb-2 flex gap-1">
          <input
            type="text"
            autoFocus
            value={newPath}
            onChange={(e) => setNewPath(e.target.value)}
            placeholder="e.g. engine/helper.py"
            className="flex-1 min-w-0 rounded border border-indigo-400 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-mono focus:outline-none"
          />
          <button
            type="submit"
            className="px-2 py-1 rounded bg-indigo-600 text-white text-xs font-medium cursor-pointer"
          >
            Add
          </button>
        </form>
      )}

      <div className="flex-1 overflow-y-auto space-y-0.5">
        {rootFiles.map((p) => renderRow(p, false))}
        {Array.from(folders.entries()).map(([dir, paths]) => (
          <div key={dir} className="pt-1.5">
            <div className="flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-slate-500">
              <Folder className="w-3.5 h-3.5 text-slate-400" />
              <span className="font-mono">{dir}/</span>
            </div>
            <div className="space-y-0.5">{paths.map((p) => renderRow(p, true))}</div>
          </div>
        ))}
      </div>

      <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 space-y-0.5">
        <div>Editing `.py` files auto-reloads imports on the next cell run.</div>
      </div>
    </div>
  );
};
