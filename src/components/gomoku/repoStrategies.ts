import type { StrategySourceSpec } from './gomokuBridge';

/**
 * Automatically discovers every student Gomoku strategy file committed under
 * `/submissions/gomoku/*.py` at dev/build time — zero central manifest edits needed,
 * so multiple students pushing to the same GitHub repo never hit merge conflicts!
 */
const rawModules = import.meta.glob('/submissions/gomoku/*.py', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

function extractStudentName(source: string, fallbackFile: string): string {
  const match = source.match(
    /def\s+get_student_name\s*\([^)]*\)[^:]*:\s*(?:#[^\n]*\n\s*)*(?:"""[\s\S]*?"""\s*|'''[\s\S]*?'''\s*)?return\s+["']([^"']+)["']/
  );
  if (match && match[1].trim()) {
    return match[1].trim();
  }
  return fallbackFile
    .replace(/_strategy\.py$/i, '')
    .replace(/\.py$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function extractStrategyClassName(source: string): string {
  const match = source.match(/class\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(\s*BaseStrategy\s*\)/);
  return match?.[1] ?? 'StudentStrategy';
}

export const REPO_STRATEGY_SPECS: StrategySourceSpec[] = Object.entries(rawModules)
  .filter(([path]) => {
    const base = path.split('/').pop() ?? '';
    return base.endsWith('.py') && !base.startsWith('_');
  })
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([path, sourceCode]) => {
    const filename = path.split('/').pop() ?? 'strategy.py';
    const studentName = extractStudentName(sourceCode, filename);
    const strategyName = extractStrategyClassName(sourceCode);
    return {
      id: `repo:${filename}`,
      label: `${studentName} — ${strategyName} (GitHub Repo)`,
      studentName,
      strategyName,
      kind: 'repo',
      sourceCode,
    };
  });
