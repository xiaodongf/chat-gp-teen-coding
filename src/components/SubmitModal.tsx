import React, { useState } from 'react';
import { Send, X, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import type { TestRunResult } from '../core/types';

interface SubmitModalProps {
  open: boolean;
  studentName: string;
  projectTitle: string;
  nextVersion: number;
  fileCount: number;
  hasTests: boolean;
  latestTestResult: TestRunResult | null;
  onRunTests: () => Promise<TestRunResult>;
  onConfirm: (note: string, testResult: TestRunResult | null) => Promise<void>;
  onClose: () => void;
}

export const SubmitModal: React.FC<SubmitModalProps> = ({
  open,
  studentName,
  projectTitle,
  nextVersion,
  fileCount,
  hasTests,
  latestTestResult,
  onRunTests,
  onConfirm,
  onClose,
}) => {
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [runningTests, setRunningTests] = useState(false);
  const [testResult, setTestResult] = useState<TestRunResult | null>(latestTestResult);

  if (!open) return null;

  const handleRunTests = async () => {
    setRunningTests(true);
    try {
      const res = await onRunTests();
      setTestResult(res);
    } finally {
      setRunningTests(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onConfirm(note, testResult);
      setNote('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-semibold">
              {nextVersion === 1
                ? 'Submit Work'
                : `Update Submission (v${nextVersion})`}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Creates an immutable snapshot — you can still reopen and edit anytime.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-500">Student</span>
            <span className="font-semibold">{studentName}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Project</span>
            <span className="font-semibold">{projectTitle}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Files included</span>
            <span className="font-mono">{fileCount} file(s)</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Revision</span>
            <span className="px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-semibold">
              v{nextVersion}
            </span>
          </div>
        </div>

        {hasTests && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              {testResult ? (
                testResult.failed + testResult.errors === 0 && testResult.total > 0 ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                )
              ) : null}
              <div>
                <div className="font-medium">Project Test Suite</div>
                <div className="text-slate-500">
                  {testResult
                    ? `${testResult.passed}/${testResult.total} passed`
                    : 'Optional: attach test results to submission'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRunTests}
              disabled={runningTests}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium cursor-pointer"
            >
              {runningTests && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Run Tests
            </button>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium mb-1.5">
            Note for Instructor (optional)
          </label>
          <textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              nextVersion === 1
                ? 'Describe what you built or any bonus features you added...'
                : 'What did you change or fix in this revision?'
            }
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            {nextVersion === 1 ? 'Submit v1' : `Submit v${nextVersion}`}
          </button>
        </div>
      </form>
    </div>
  );
};
