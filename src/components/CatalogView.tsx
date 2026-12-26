import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  Upload,
  Plus,
  Sparkles,
  Clock,
  FolderCode,
  CheckCircle2,
  FileEdit,
  Globe,
  ClipboardCheck,
  Presentation,
} from 'lucide-react';
import type {
  CatalogManifest,
  ProjectManifest,
  ProjectTier,
  StudentProfile,
  StudentWorkspace,
  SubmissionRevision,
} from '../core/types';
import { PROJECT_TEMPLATES, type ProjectTemplate } from '../core/curriculum/catalogLoader';

interface CatalogViewProps {
  catalog: CatalogManifest;
  activeProfile: StudentProfile;
  studentWorkspaces: StudentWorkspace[];
  studentSubmissions: SubmissionRevision[];
  onOpenProject: (project: ProjectManifest) => void;
  onCreateFromTemplate: (template: ProjectTemplate, customTitle: string) => void;
  onImportFile: (file: File) => void;
  onImportUrl: (url: string) => void;
  onOpenInstructorDashboard: () => void;
}

export const CatalogView: React.FC<CatalogViewProps> = ({
  catalog,
  activeProfile,
  studentWorkspaces,
  studentSubmissions,
  onOpenProject,
  onCreateFromTemplate,
  onImportFile,
  onImportUrl,
  onOpenInstructorDashboard,
}) => {
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'all' | ProjectTier>('all');
  const [urlInput, setUrlInput] = useState('');
  const [showUrlBar, setShowUrlBar] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const wsByProject = useMemo(() => {
    const map = new Map<string, StudentWorkspace>();
    for (const w of studentWorkspaces) map.set(w.projectId, w);
    return map;
  }, [studentWorkspaces]);

  const subsByProject = useMemo(() => {
    const map = new Map<string, SubmissionRevision[]>();
    for (const s of studentSubmissions) {
      if (!map.has(s.projectId)) map.set(s.projectId, []);
      map.get(s.projectId)!.push(s);
    }
    return map;
  }, [studentSubmissions]);

  // Include custom student-created projects alongside curriculum catalog
  const allProjects = useMemo(() => {
    const knownIds = new Set(catalog.projects.map((p) => p.id));
    const customProjects: ProjectManifest[] = studentWorkspaces
      .filter((w) => !knownIds.has(w.projectId))
      .map((w) => ({
        id: w.projectId,
        title: w.projectTitle,
        trackId: 'custom',
        tier: w.tier,
        estimatedMinutes: 0,
        summary: 'Custom workspace created or imported by you.',
        tags: ['custom'],
        packages: w.packages,
        entryNotebook: w.entryNotebook,
        files: Object.keys(w.files),
        hasTests: Object.keys(w.files).some((f) => f.startsWith('tests/')),
        basePath: '',
        isCustom: true,
      }));
    return [...customProjects, ...catalog.projects];
  }, [catalog.projects, studentWorkspaces]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allProjects.filter((p) => {
      if (tierFilter !== 'all' && p.tier !== tierFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [allProjects, search, tierFilter]);

  const submittedCount = catalog.projects.filter(
    (p) => (subsByProject.get(p.id)?.length ?? 0) > 0
  ).length;
  const inProgressCount = studentWorkspaces.filter(
    (w) => w.status === 'in_progress' || w.editedSinceSubmit
  ).length;
  const feedbackCount = studentWorkspaces.filter((w) => Boolean(w.latestFeedback)).length;

  const tierBadge = (tier: ProjectTier) => {
    if (tier === 'small')
      return 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300';
    if (tier === 'medium')
      return 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300';
    return 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300';
  };

  const renderStatusBadge = (projectId: string) => {
    const ws = wsByProject.get(projectId);
    const revs = subsByProject.get(projectId) ?? [];
    const latest = revs[0];
    if (ws?.editedSinceSubmit && latest) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
          <FileEdit className="w-3 h-3" /> Edited after v{latest.version}
        </span>
      );
    }
    if (latest?.gradeStatus === 'approved') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-3 h-3" /> Reviewed ✓ (v{latest.version})
        </span>
      );
    }
    if (latest) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
          <CheckCircle2 className="w-3 h-3" /> Submitted (v{latest.version})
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
    return null;
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      {/* Welcome + Actions */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold">
            Welcome, {activeProfile.displayName}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Run Python right in your browser like Google Colab. All edits auto-save to your personal workspace, and you can submit &amp; edit revisions anytime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="./slides/student-guide-deck.html"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
          >
            <Presentation className="w-3.5 h-3.5" /> Student Guide Deck
          </a>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" /> Import .ipynb / .zip
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".ipynb,.zip"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                onImportFile(f);
                e.target.value = '';
              }
            }}
          />
          <button
            type="button"
            onClick={() => setShowUrlBar((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" /> Load URL
          </button>
          <button
            type="button"
            onClick={onOpenInstructorDashboard}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-xs font-medium hover:bg-indigo-100 cursor-pointer"
          >
            <ClipboardCheck className="w-3.5 h-3.5" /> Instructor Review
          </button>
        </div>
      </div>

      {showUrlBar && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!urlInput.trim()) return;
            onImportUrl(urlInput.trim());
            setUrlInput('');
            setShowUrlBar(false);
          }}
          className="flex flex-wrap gap-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 p-3"
        >
          <input
            type="url"
            required
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Paste raw .ipynb URL (e.g. https://raw.githubusercontent.com/.../notebook.ipynb)"
            className="flex-1 min-w-[240px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
          />
          <button
            type="submit"
            className="px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
          >
            Open Notebook
          </button>
        </form>
      )}

      {/* Per-student Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="text-xs text-slate-500">Submitted Tasks</div>
          <div className="text-xl font-bold mt-0.5">
            {submittedCount} <span className="text-xs font-normal text-slate-400">/ {catalog.projects.length}</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="text-xs text-slate-500">Active Drafts</div>
          <div className="text-xl font-bold mt-0.5">{inProgressCount}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="text-xs text-slate-500">Total Revisions</div>
          <div className="text-xl font-bold mt-0.5">{studentSubmissions.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="text-xs text-slate-500">Instructor Notes</div>
          <div className="text-xl font-bold mt-0.5">{feedbackCount}</div>
        </div>
      </div>

      {/* Start From Template */}
      <section className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-indigo-500" /> Start a New Project
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {PROJECT_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                const customName = window.prompt(
                  `Name your new ${tpl.title}:`,
                  tpl.title
                );
                if (customName !== null) {
                  onCreateFromTemplate(tpl, customName.trim() || tpl.title);
                }
              }}
              className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-400 p-4 transition flex flex-col justify-between gap-2 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sm flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-indigo-600" /> {tpl.title}
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium capitalize ${tierBadge(tpl.tier)}`}>
                  {tpl.tier}
                </span>
              </div>
              <p className="text-xs text-slate-500 m-0">{tpl.summary}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Curriculum Projects */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Guided Coding Tasks &amp; Projects
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search projects or tags..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs w-52 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="flex rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden text-xs">
              {(['all', 'small', 'medium', 'large'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setTierFilter(tier)}
                  className={`px-3 py-1.5 capitalize font-medium cursor-pointer ${
                    tierFilter === tier
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {tier === 'all' ? 'All Tiers' : tier}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredProjects.map((project) => {
            const ws = wsByProject.get(project.id);
            const statusNode = renderStatusBadge(project.id);
            return (
              <div
                key={project.id}
                onClick={() => onOpenProject(project)}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-400 hover:shadow-sm p-4 flex flex-col justify-between gap-3 transition cursor-pointer"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-sm leading-snug">{project.title}</h3>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium capitalize shrink-0 ${tierBadge(
                        project.tier
                      )}`}
                    >
                      {project.isCustom ? 'custom' : project.tier}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed m-0">
                    {project.summary}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {statusNode}
                    {ws?.latestFeedback && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300">
                        Feedback
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500">
                  <div className="flex items-center gap-3">
                    {project.estimatedMinutes > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {project.estimatedMinutes}m
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <FolderCode className="w-3 h-3" /> {project.files.length} file
                      {project.files.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <span className="text-indigo-600 dark:text-indigo-400 font-semibold">
                    {ws ? 'Continue →' : 'Open →'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
