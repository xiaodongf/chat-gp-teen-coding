import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  MessageSquare,
  Upload,
} from 'lucide-react';
import type {
  GradeStatus,
  ProjectManifest,
  StudentProfile,
  StudentWorkspace,
  SubmissionRevision,
} from '../core/types';
import { triggerBlobDownload } from '../core/formats/zipBundle';

interface InstructorDashboardProps {
  profiles: StudentProfile[];
  projects: ProjectManifest[];
  workspaces: StudentWorkspace[];
  submissions: SubmissionRevision[];
  onBack: () => void;
  onOpenStudentWorkspace: (studentId: string, projectId: string) => void;
  onSaveReview: (input: {
    revisionId: string;
    instructorFeedback: string;
    gradeStatus: GradeStatus;
  }) => Promise<void>;
  onExportClassBackup: () => Promise<string>;
  onImportClassBackup: (json: string) => Promise<void>;
}

export const InstructorDashboard: React.FC<InstructorDashboardProps> = ({
  profiles,
  projects,
  workspaces,
  submissions,
  onBack,
  onOpenStudentWorkspace,
  onSaveReview,
  onExportClassBackup,
  onImportClassBackup,
}) => {
  const students = useMemo(
    () => profiles.filter((p) => p.role === 'student'),
    [profiles]
  );

  const [selected, setSelected] = useState<{
    studentId: string;
    projectId: string;
  } | null>(
    students[0] && projects[0]
      ? { studentId: students[0].id, projectId: projects[0].id }
      : null
  );
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const importRef = useRef<HTMLInputElement | null>(null);

  const wsIndex = useMemo(() => {
    const map = new Map<string, StudentWorkspace>();
    for (const w of workspaces) map.set(`${w.studentId}::${w.projectId}`, w);
    return map;
  }, [workspaces]);

  const subsIndex = useMemo(() => {
    const map = new Map<string, SubmissionRevision[]>();
    for (const s of submissions) {
      const key = `${s.studentId}::${s.projectId}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    }
    for (const list of map.values()) list.sort((a, b) => b.version - a.version);
    return map;
  }, [submissions]);

  const selectedKey = selected ? `${selected.studentId}::${selected.projectId}` : null;
  const selectedRevs = selectedKey ? subsIndex.get(selectedKey) ?? [] : [];
  const latestRev = selectedRevs[0] ?? null;

  useEffect(() => {
    setFeedback(latestRev?.instructorFeedback ?? '');
  }, [latestRev?.id]);

  const handleSave = async (gradeStatus: GradeStatus) => {
    if (!latestRev) return;
    setSaving(true);
    try {
      await onSaveReview({
        revisionId: latestRev.id,
        instructorFeedback: feedback,
        gradeStatus,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    const json = await onExportClassBackup();
    const blob = new Blob([json], { type: 'application/json' });
    triggerBlobDownload(
      blob,
      `class-submissions-${new Date().toISOString().slice(0, 10)}.json`
    );
  };

  const statusPill = (ws?: StudentWorkspace, revs?: SubmissionRevision[]) => {
    const latest = revs?.[0];
    if (ws?.editedSinceSubmit && latest) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
          Edited after v{latest.version}
        </span>
      );
    }
    if (latest?.gradeStatus === 'approved') {
      return (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
          Approved (v{latest.version})
        </span>
      );
    }
    if (latest?.gradeStatus === 'needs_revision') {
      return (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300">
          Needs Edit (v{latest.version})
        </span>
      );
    }
    if (latest) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
          Submitted v{latest.version}
        </span>
      );
    }
    if (ws) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
          In Progress
        </span>
      );
    }
    return <span className="text-[11px] text-slate-400">—</span>;
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Catalog
          </button>
          <div>
            <h1 className="text-lg font-bold">Instructor Review Dashboard</h1>
            <p className="text-xs text-slate-500">
              Review student submissions, open live runnable copies in the playground, and leave feedback.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export Class JSON
          </button>
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" /> Import Class JSON
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              await onImportClassBackup(await f.text());
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Students x Projects Matrix */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto shadow-xs">
        <table className="w-full text-xs text-left border-collapse">
          <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="px-4 py-3 font-semibold sticky left-0 bg-slate-50 dark:bg-slate-800/70">
                Student
              </th>
              {projects.map((p) => (
                <th key={p.id} className="px-3 py-3 font-semibold whitespace-nowrap">
                  {p.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {students.map((st) => (
              <tr key={st.id}>
                <td className="px-4 py-2.5 font-semibold sticky left-0 bg-white dark:bg-slate-900 whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-6 h-6 rounded-full text-white text-[10px] font-bold flex items-center justify-center"
                      style={{ backgroundColor: st.avatarColor }}
                    >
                      {st.displayName.slice(0, 2).toUpperCase()}
                    </span>
                    {st.displayName}
                  </div>
                </td>
                {projects.map((p) => {
                  const key = `${st.id}::${p.id}`;
                  const ws = wsIndex.get(key);
                  const revs = subsIndex.get(key);
                  const isSel =
                    selected?.studentId === st.id && selected?.projectId === p.id;
                  return (
                    <td key={p.id} className="px-2 py-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelected({ studentId: st.id, projectId: p.id })}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg border transition cursor-pointer ${
                          isSel
                            ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                            : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {statusPill(ws, revs)}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Selected Student x Project Detail Review Card */}
      {selected && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-semibold">
                {students.find((s) => s.id === selected.studentId)?.displayName} ·{' '}
                {projects.find((p) => p.id === selected.projectId)?.title}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedRevs.length > 0
                  ? `${selectedRevs.length} submission revision(s) recorded`
                  : 'No submissions yet for this project'}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onOpenStudentWorkspace(selected.studentId, selected.projectId)
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Open &amp; Run in Playground
            </button>
          </div>

          {latestRev ? (
            <div className="space-y-3 text-xs">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">
                    Latest Submission: v{latestRev.version}
                  </span>
                  <span className="text-slate-500">
                    {new Date(latestRev.submittedAt).toLocaleString()}
                  </span>
                </div>
                {latestRev.studentNote && (
                  <div className="text-slate-700 dark:text-slate-200">
                    Student note: “{latestRev.studentNote}”
                  </div>
                )}
                {latestRev.testSummary && (
                  <div className="font-mono text-emerald-600 dark:text-emerald-400">
                    Tests attached: {latestRev.testSummary.passed}/{latestRev.testSummary.total} passed
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="font-medium flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-indigo-500" />
                  Instructor Feedback (shown directly in student&apos;s workspace)
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    placeholder="Write encouraging feedback or suggest an improvement..."
                    className="flex-1 min-w-[240px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave('approved')}
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave('needs_revision')}
                    className="px-3.5 py-2 rounded-lg border border-amber-400 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    Request Edit
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Once this student clicks <strong>Submit Work</strong>, their revision snapshot and test summary will appear here for review.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
