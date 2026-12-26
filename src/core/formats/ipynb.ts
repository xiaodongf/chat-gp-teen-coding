import type { CellOutput, NotebookCell, NotebookDocument } from '../types';

function normalizeText(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value.join('');
  return typeof value === 'string' ? value : '';
}

function toLines(text: string): string[] {
  if (!text) return [];
  const parts = text.split('\n');
  return parts.map((line, i) => (i < parts.length - 1 ? `${line}\n` : line));
}

function makeCellId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10);
}

function parseOutput(raw: Record<string, unknown>): CellOutput | null {
  const type = raw.output_type;
  if (type === 'stream') {
    return {
      output_type: 'stream',
      name: raw.name === 'stderr' ? 'stderr' : 'stdout',
      text: normalizeText(raw.text as string | string[] | undefined),
    };
  }
  if (type === 'display_data' || type === 'execute_result') {
    const rawData = (raw.data as Record<string, string | string[]>) || {};
    const data: Record<string, string> = {};
    for (const [mime, val] of Object.entries(rawData)) {
      data[mime] = normalizeText(val);
    }
    return {
      output_type: type,
      data,
      metadata: (raw.metadata as Record<string, unknown>) || {},
      execution_count:
        type === 'execute_result' && typeof raw.execution_count === 'number'
          ? raw.execution_count
          : null,
    };
  }
  if (type === 'error') {
    return {
      output_type: 'error',
      ename: String(raw.ename ?? 'Error'),
      evalue: String(raw.evalue ?? ''),
      traceback: Array.isArray(raw.traceback)
        ? raw.traceback.map((t) => String(t))
        : [],
    };
  }
  return null;
}

export function parseIpynb(rawJson: string): NotebookDocument {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawJson) as Record<string, unknown>;
  } catch {
    return createEmptyNotebook('Recovered Notebook');
  }

  const rawCells = Array.isArray(parsed.cells) ? parsed.cells : [];
  const cells: NotebookCell[] = rawCells.map((item) => {
    const c = (item ?? {}) as Record<string, unknown>;
    const cellType = c.cell_type === 'markdown' ? 'markdown' : 'code';
    const rawOutputs = Array.isArray(c.outputs) ? c.outputs : [];
    const outputs = rawOutputs
      .map((o) => parseOutput((o ?? {}) as Record<string, unknown>))
      .filter((o): o is CellOutput => o !== null);

    return {
      id: typeof c.id === 'string' && c.id ? c.id : makeCellId(),
      cell_type: cellType,
      source: normalizeText(c.source as string | string[] | undefined),
      execution_count:
        cellType === 'code' && typeof c.execution_count === 'number'
          ? c.execution_count
          : null,
      outputs: cellType === 'code' ? outputs : undefined,
      metadata: (c.metadata as Record<string, unknown>) || {},
    };
  });

  return {
    nbformat: 4,
    nbformat_minor: typeof parsed.nbformat_minor === 'number' ? parsed.nbformat_minor : 5,
    metadata: {
      colab: { provenance: [] },
      kernelspec: {
        name: 'python3',
        display_name: 'Python 3',
      },
      language_info: {
        name: 'python',
      },
      ...((parsed.metadata as Record<string, unknown>) || {}),
    },
    cells,
  };
}

export function serializeIpynb(doc: NotebookDocument): string {
  const payload = {
    nbformat: 4,
    nbformat_minor: doc.nbformat_minor ?? 5,
    metadata: {
      colab: { provenance: [] },
      kernelspec: {
        name: 'python3',
        display_name: 'Python 3',
      },
      language_info: {
        name: 'python',
      },
      ...doc.metadata,
    },
    cells: doc.cells.map((cell) => {
      if (cell.cell_type === 'markdown') {
        return {
          id: cell.id,
          cell_type: 'markdown',
          metadata: cell.metadata ?? {},
          source: toLines(cell.source),
        };
      }
      return {
        id: cell.id,
        cell_type: 'code',
        execution_count: cell.execution_count ?? null,
        metadata: cell.metadata ?? {},
        outputs: (cell.outputs ?? []).map((out) => {
          if (out.output_type === 'stream') {
            return {
              output_type: 'stream',
              name: out.name,
              text: toLines(out.text),
            };
          }
          if (out.output_type === 'error') {
            return {
              output_type: 'error',
              ename: out.ename,
              evalue: out.evalue,
              traceback: out.traceback,
            };
          }
          const formattedData: Record<string, string | string[]> = {};
          for (const [mime, val] of Object.entries(out.data)) {
            formattedData[mime] = mime.startsWith('image/') ? val : toLines(val);
          }
          return {
            output_type: out.output_type,
            metadata: out.metadata ?? {},
            data: formattedData,
            ...(out.output_type === 'execute_result'
              ? { execution_count: out.execution_count ?? null }
              : {}),
          };
        }),
        source: toLines(cell.source),
      };
    }),
  };

  return JSON.stringify(payload, null, 2);
}

export function createEmptyNotebook(title = 'Python Scratchpad'): NotebookDocument {
  return {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {
      colab: { provenance: [] },
      kernelspec: { name: 'python3', display_name: 'Python 3' },
      language_info: { name: 'python' },
    },
    cells: [
      {
        id: makeCellId(),
        cell_type: 'markdown',
        source: `# ${title}\n\nPress **Shift + Enter** or click **▶** to run a cell.`,
        metadata: {},
      },
      {
        id: makeCellId(),
        cell_type: 'code',
        source: `print("Hello from Chat-GP-Teen Python Studio!")`,
        execution_count: null,
        outputs: [],
        metadata: {},
      },
    ],
  };
}

export function createCell(cellType: 'code' | 'markdown', source = ''): NotebookCell {
  return {
    id: makeCellId(),
    cell_type: cellType,
    source,
    execution_count: cellType === 'code' ? null : undefined,
    outputs: cellType === 'code' ? [] : undefined,
    metadata: {},
  };
}
