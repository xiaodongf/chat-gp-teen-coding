import React, { useState } from 'react';
import {
  Variable,
  FlaskConical,
  History,
  Bookmark,
  Play,
  RotateCcw,
  Trash2,
  CheckCircle2,
  XCircle,
  Loader2,
  Plus,
} from 'lucide-react';
import type {
  ProjectSnapshot,
  SubmissionRevision,
  TestRunResult,
  VariableInfo,
  WorkspaceFile,
} from '../core/types';

export type DrawerTab = 'variables' | 'tests' | 'submissions' | 'snapshots';

interface RightDrawerProps {
  activeTab: DrawerTab;
  onTabChange: (tab: DrawerTab) => void;
  variables: VariableInfo[];
  testResult: TestRunResult | null;
  runningTests: boolean;
  onRunTests: () => void;
  submissions: SubmissionRevision[];
  snapshots: ProjectSnapshot[];
  onSaveSnapshot: (label: string) => void;
  onDeleteSnapshot: (snapshotId: string) => void;
  onRestoreFiles: (files: Record<string, WorkspaceFile>, label: string) => void;
  readOnly?: boolean;
}

export const RightDrawer: React.FC<RightDrawerProps> = ({
  activeTab,
  onTabChange,
  variables,
  testResult,
  runningTests,
  onRunTests,
  submissions,
  snapshots,
  onSaveSnapshot,
  onDeleteSnapshot,
  onRestoreFiles,
  readOnly = false,
}) => {
  const [snapLabel, setSnapLabel] = useState('');

  const handleSaveSnap = (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapLabel.trim()) return;
    onSaveSnapshot(snapLabel.trim());
    setSnapLabel('');
  };

  const tabBtn = (tab: DrawerTab, label: string, icon: React.ReactNode, badge?: number) => (
    <button
      type="button"
      onClick={() => onTabChange(tab)}
      className={`flex-1 inline-flex items-center justify-center gap-1 py-2 px-1.5 text-[11px] font-medium border-b-2 transition cursor-pointer ${
        activeTab === tab
          ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-slate-900'
          : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
      }`}
    >
      {icon}
      <span className="truncate">{label}</span>
      {badge !== undefined && badge > 0 && (
        <span className="px-1.5 py-0.2 rounded-full bg-slate-200 dark:bg-slate-700 text-[10px]">
          {badge}
        </span>
      )}
    </button>
  );

  return (
    <aside className="h-full flex flex-col bg-slate-50 dark:bg-slate-900/60 border-l border-slate-200 dark:border-slate-800">
      <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900">
        {tabBtn('variables', 'Vars', <Variable className="w-3.5 h-3.5" />, variables.length)}
        {tabBtn('tests', 'Tests', <FlaskConical className="w-3.5 h-3.5" />)}
        {tabBtn('submissions', 'Submits', <History className="w-3.5 h-3.5" />, submissions.length)}
        {tabBtn('snapshots', 'Snaps', <Bookmark className="w-3.5 h-3.5" />, snapshots.length)}
      </div>

      <div className="flex-1 overflow-y-auto p-3 text-xs space-y-2.5">
        {/* VARIABLES TAB */}
        {activeTab === 'variables' && (
          <>
            {variables.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center text-slate-500">
                Run a code cell to inspect live Python variables in memory.
              </div>
            ) : (
              variables.map((v) => (
                <div
                  key={v.name}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 font-mono">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {v.name}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[11px] shrink-0">
                      {v.type}
                    </span>
                  </div>
                  {v.summary && (
                    <div className="text-[11px] text-slate-500 font-mono">{v.summary}</div>
                  )}
                  <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 break-all bg-slate-50 dark:bg-slate-950/60 rounded px-2 py-1">
                    {v.preview}
                  </div>
                </div>
              ))
            )}
          </>
        )}

        {/* TESTS TAB */}
        {activeTab === 'tests' && (
          <>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                tests/ Runner
              </span>
              <button
                type="button"
                onClick={onRunTests}
                disabled={runningTests}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white font-medium disabled:opacity-50 cursor-pointer"
              >
                {runningTests ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3 h-3 fill-current" />
                )}
                Run Tests
              </button>
            </div>

            {!testResult ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center text-slate-500">
                Click <strong>Run Tests</strong> to execute any <code>tests/test_*.py</code> files in this workspace.
              </div>
            ) : testResult.total === 0 ? (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-slate-500">
                {testResult.rawOutput}
              </div>
            ) : (
              <div className="space-y-2">
                <div
                  className={`rounded-lg px-3 py-2 font-medium flex items-center justify-between ${
                    testResult.failed + testResult.errors === 0
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                      : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                  }`}
                >
                  <span>
                    {testResult.passed} passed · {testResult.failed + testResult.errors} failed
                  </span>
                  <span className="font-mono text-[11px]">{testResult.durationMs}ms</span>
                </div>

                {testResult.cases.map((tc, i) => (
                  <div
                    key={`${tc.file}-${tc.name}-${i}`}
                    className={`rounded-lg border p-2.5 bg-white dark:bg-slate-900 space-y-1 ${
                      tc.status === 'passed'
                        ? 'border-slate-200 dark:border-slate-800'
                        : 'border-rose-300 dark:border-rose-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-medium truncate">{tc.name}</span>
                      {tc.status === 'passed' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                      )}
                    </div>
                    {tc.file && (
                      <div className="text-[11px] text-slate-400 font-mono">{tc.file}</div>
                    )}
                    {tc.message && (
                      <pre className="font-mono text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 rounded p-2 whitespace-pre-wrap overflow-x-auto m-0">
                        {tc.message}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* SUBMISSIONS HISTORY TAB */}
        {activeTab === 'submissions' && (
          <>
            {submissions.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center text-slate-500">
                No submissions yet. Click <strong>Submit Work</strong> in the toolbar when ready — you can always keep editing and resubmit later.
              </div>
            ) : (
              submissions.map((sub) => (
                <div
                  key={sub.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-semibold">
                      v{sub.version}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {new Date(sub.submittedAt).toLocaleString()}
                    </span>
                  </div>

                  {sub.studentNote && (
                    <p className="text-slate-700 dark:text-slate-300 m-0">
                      “{sub.studentNote}”
                    </p>
                  )}

                  {sub.testSummary && (
                    <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                      Tests: {sub.testSummary.passed}/{sub.testSummary.total} passed
                    </div>
                  )}

                  {sub.instructorFeedback && (
                    <div className="rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 p-2 space-y-0.5">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                        <span>Instructor Feedback</span>
                        <span className="capitalize">
                          {sub.gradeStatus.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="text-slate-700 dark:text-slate-200">
                        {sub.instructorFeedback}
                      </div>
                    </div>
                  )}

                  {!readOnly && (
                    <div className="pt-1 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          onRestoreFiles(sub.filesSnapshot, `Submission v${sub.version}`)
                        }
                        className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline font-medium cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" /> Restore v{sub.version} to Draft
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </>
        )}

        {/* SNAPSHOTS TAB */}
        {activeTab === 'snapshots' && (
          <>
            {!readOnly && (
              <form onSubmit={handleSaveSnap} className="flex gap-1.5">
                <input
                  type="text"
                  value={snapLabel}
                  onChange={(e) => setSnapLabel(e.target.value)}
                  placeholder="Checkpoint name..."
                  className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-medium cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Save
                </button>
              </form>
            )}

            {snapshots.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center text-slate-500">
                Save named checkpoints before big refactors so you can restore anytime.
              </div>
            ) : (
              snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold truncate">{snap.label}</span>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => onDeleteSnapshot(snap.id)}
                        className="text-slate-400 hover:text-rose-500 cursor-pointer"
                        title="Delete snapshot"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      {Object.keys(snap.filesSnapshot).length} files ·{' '}
                      {new Date(snap.createdAt).toLocaleTimeString()}
                    </span>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => onRestoreFiles(snap.filesSnapshot, snap.label)}
                        className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium cursor-pointer"
                      >
                        Restore
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </>
        )}
      </div>
    </aside>
  );
};
