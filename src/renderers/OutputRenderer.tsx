import React from 'react';
import DOMPurify from 'dompurify';
import type { CellOutput, DisplayDataOutput, ErrorOutput } from '../core/types';

export type MimeRenderer = (value: string, output: DisplayDataOutput) => React.ReactNode;

/**
 * Pluggable MIME output renderer registry.
 * Add new renderers (e.g., interactive Plotly, Canvas/Turtle) via registerMimeRenderer().
 */
const mimeRenderers = new Map<string, MimeRenderer>([
  [
    'image/png',
    (val) => (
      <img
        src={`data:image/png;base64,${val.replace(/\s+/g, '')}`}
        alt="Python figure output"
        className="max-w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1"
      />
    ),
  ],
  [
    'image/svg+xml',
    (val) => (
      <div
        className="max-w-full overflow-x-auto bg-white rounded-lg p-2 border border-slate-200 dark:border-slate-700"
        dangerouslySetInnerHTML={{
          __html: DOMPurify.sanitize(val, { USE_PROFILES: { svg: true } }),
        }}
      />
    ),
  ],
  [
    'text/html',
    (val) => (
      <div
        className="html-output overflow-x-auto py-1"
        dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(val) }}
      />
    ),
  ],
  [
    'text/plain',
    (val) => (
      <pre className="font-mono text-xs whitespace-pre-wrap break-words text-slate-800 dark:text-slate-200 m-0">
        {val}
      </pre>
    ),
  ],
]);

const MIME_PRIORITY = ['image/png', 'image/svg+xml', 'text/html', 'text/plain'];

export function registerMimeRenderer(mime: string, renderer: MimeRenderer) {
  mimeRenderers.set(mime, renderer);
}

function renderDisplayData(output: DisplayDataOutput, key: number) {
  for (const mime of MIME_PRIORITY) {
    if (mime in output.data) {
      const renderer = mimeRenderers.get(mime);
      if (renderer) {
        return (
          <div key={key} className="py-1">
            {renderer(output.data[mime], output)}
          </div>
        );
      }
    }
  }
  const fallbackMime = Object.keys(output.data)[0];
  if (fallbackMime) {
    return (
      <pre
        key={key}
        className="font-mono text-xs whitespace-pre-wrap text-slate-700 dark:text-slate-300"
      >
        {output.data[fallbackMime]}
      </pre>
    );
  }
  return null;
}

function renderError(output: ErrorOutput, key: number) {
  return (
    <div
      key={key}
      className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 space-y-1.5"
    >
      <div className="font-mono text-xs font-semibold text-rose-700 dark:text-rose-300">
        {output.ename}: {output.evalue}
      </div>
      {output.hint && (
        <div className="text-xs bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 rounded px-2.5 py-1.5">
          <strong>Hint:</strong> {output.hint}
        </div>
      )}
      {output.traceback.length > 0 && (
        <pre className="font-mono text-xs whitespace-pre-wrap text-rose-800 dark:text-rose-200/90 overflow-x-auto m-0 pt-1">
          {output.traceback.join('\n')}
        </pre>
      )}
    </div>
  );
}

export const OutputList: React.FC<{ outputs: CellOutput[] }> = ({ outputs }) => {
  if (!outputs || outputs.length === 0) return null;

  // Coalesce adjacent same-name stream outputs for clean stdout rendering
  const grouped: CellOutput[] = [];
  for (const out of outputs) {
    const prev = grouped[grouped.length - 1];
    if (
      out.output_type === 'stream' &&
      prev &&
      prev.output_type === 'stream' &&
      prev.name === out.name
    ) {
      grouped[grouped.length - 1] = { ...prev, text: prev.text + out.text };
    } else {
      grouped.push(out);
    }
  }

  return (
    <div className="mt-2 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-900/70 px-3 py-2 space-y-1.5">
      {grouped.map((out, idx) => {
        if (out.output_type === 'stream') {
          return (
            <pre
              key={idx}
              className={`font-mono text-xs whitespace-pre-wrap break-words m-0 ${
                out.name === 'stderr'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-800 dark:text-slate-200'
              }`}
            >
              {out.text}
            </pre>
          );
        }
        if (out.output_type === 'error') {
          return renderError(out, idx);
        }
        return renderDisplayData(out, idx);
      })}
    </div>
  );
};
