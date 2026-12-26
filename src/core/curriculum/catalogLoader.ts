import { createEmptyNotebook, serializeIpynb } from '../formats/ipynb';
import type {
  CatalogManifest,
  ProjectManifest,
  WorkspaceFile,
} from '../types';

export async function loadCatalog(): Promise<CatalogManifest> {
  const res = await fetch('./curriculum/catalog.json', { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`Failed to load curriculum catalog (${res.status})`);
  }
  return (await res.json()) as CatalogManifest;
}

export async function fetchStarterFiles(
  manifest: ProjectManifest
): Promise<Record<string, WorkspaceFile>> {
  const now = new Date().toISOString();
  const files: Record<string, WorkspaceFile> = {};

  for (const relPath of manifest.files) {
    const base = manifest.basePath.endsWith('/')
      ? manifest.basePath
      : `${manifest.basePath}/`;
    const url = `${base}${relPath}`;
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) {
      throw new Error(`Failed to load starter file ${relPath} (${res.status})`);
    }
    const content = await res.text();
    files[relPath] = {
      path: relPath,
      content,
      encoding: 'utf-8',
      updatedAt: now,
    };
  }

  return files;
}

export interface ProjectTemplate {
  id: string;
  title: string;
  tier: 'small' | 'medium' | 'large';
  summary: string;
  packages: string[];
  entryNotebook: string;
  buildFiles: (projectTitle: string) => Record<string, WorkspaceFile>;
}

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'tpl-blank-notebook',
    title: 'Blank Python Notebook',
    tier: 'small',
    summary: 'Clean single-notebook Colab scratchpad for quick coding experiments.',
    packages: [],
    entryNotebook: 'main.ipynb',
    buildFiles: (projectTitle) => {
      const now = new Date().toISOString();
      return {
        'main.ipynb': {
          path: 'main.ipynb',
          content: serializeIpynb(createEmptyNotebook(projectTitle)),
          encoding: 'utf-8',
          updatedAt: now,
        },
      };
    },
  },
  {
    id: 'tpl-multi-file-app',
    title: 'Multi-File Python App',
    tier: 'medium',
    summary: 'Starter layout with main.ipynb, helper module (helpers.py), and pytest unit tests.',
    packages: [],
    entryNotebook: 'main.ipynb',
    buildFiles: (projectTitle) => {
      const now = new Date().toISOString();
      const nb = {
        nbformat: 4 as const,
        nbformat_minor: 5,
        metadata: { colab: { provenance: [] } },
        cells: [
          {
            id: 'md1',
            cell_type: 'markdown' as const,
            source: `# ${projectTitle}\n\nEdit \`helpers.py\` in the left File Explorer — saving automatically reloads it for the next cell run!`,
          },
          {
            id: 'c1',
            cell_type: 'code' as const,
            source: `from helpers import greet, square_all\n\nprint(greet("Python Coder"))\nsquare_all([2, 4, 6, 8])`,
            execution_count: null,
            outputs: [],
          },
        ],
      };
      return {
        'main.ipynb': {
          path: 'main.ipynb',
          content: serializeIpynb(nb),
          encoding: 'utf-8',
          updatedAt: now,
        },
        'helpers.py': {
          path: 'helpers.py',
          content: `def greet(name: str) -> str:\n    return f"Hello, {name}! Welcome to your multi-file project."\n\n\ndef square_all(nums: list[int]) -> list[int]:\n    return [n * n for n in nums]\n`,
          encoding: 'utf-8',
          updatedAt: now,
        },
        'tests/test_helpers.py': {
          path: 'tests/test_helpers.py',
          content: `from helpers import greet, square_all\n\n\ndef test_greet():\n    assert "Ada" in greet("Ada")\n\n\ndef test_square_all():\n    assert square_all([1, 2, 3]) == [1, 4, 9]\n`,
          encoding: 'utf-8',
          updatedAt: now,
        },
      };
    },
  },
  {
    id: 'tpl-data-science',
    title: 'Data Science Starter',
    tier: 'medium',
    summary: 'Pre-configured for CSV exploration with pandas and inline matplotlib charts.',
    packages: ['pandas', 'matplotlib'],
    entryNotebook: 'analysis.ipynb',
    buildFiles: (projectTitle) => {
      const now = new Date().toISOString();
      const nb = {
        nbformat: 4 as const,
        nbformat_minor: 5,
        metadata: { colab: { provenance: [] } },
        cells: [
          {
            id: 'md1',
            cell_type: 'markdown' as const,
            source: `# ${projectTitle}\n\nExplore \`data/sample.csv\` with **pandas** and visualize it using **matplotlib**.`,
          },
          {
            id: 'c1',
            cell_type: 'code' as const,
            source: `import pandas as pd\nimport matplotlib.pyplot as plt\n\ndf = pd.read_csv("data/sample.csv")\ndf`,
            execution_count: null,
            outputs: [],
          },
          {
            id: 'c2',
            cell_type: 'code' as const,
            source: `ax = df.plot(kind="bar", x="Day", y="Minutes", legend=False, color="#4f46e5")\nax.set_title("Daily Coding Minutes")\nax.set_ylabel("Minutes")\nplt.show()`,
            execution_count: null,
            outputs: [],
          },
        ],
      };
      return {
        'analysis.ipynb': {
          path: 'analysis.ipynb',
          content: serializeIpynb(nb),
          encoding: 'utf-8',
          updatedAt: now,
        },
        'data/sample.csv': {
          path: 'data/sample.csv',
          content: `Day,Minutes\nMon,35\nTue,45\nWed,25\nThu,60\nFri,50\nSat,75\nSun,40\n`,
          encoding: 'utf-8',
          updatedAt: now,
        },
      };
    },
  },
];
