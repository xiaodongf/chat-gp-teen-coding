import React, { useEffect, useRef } from 'react';
import { EditorState, Prec, type Extension } from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  drawSelection,
} from '@codemirror/view';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands';
import {
  HighlightStyle,
  syntaxHighlighting,
  indentOnInput,
  bracketMatching,
} from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { python } from '@codemirror/lang-python';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { tags } from '@lezer/highlight';

const lightHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#4f46e5', fontWeight: '600' },
  { tag: tags.comment, color: '#64748b', fontStyle: 'italic' },
  { tag: tags.string, color: '#059669' },
  { tag: tags.number, color: '#d97706' },
  { tag: tags.bool, color: '#d97706', fontWeight: '600' },
  { tag: tags.function(tags.variableName), color: '#0284c7' },
  { tag: tags.definition(tags.variableName), color: '#0284c7' },
  { tag: tags.className, color: '#7c3aed', fontWeight: '600' },
  { tag: tags.operator, color: '#475569' },
]);

const editorTheme = EditorView.theme({
  '&': {
    backgroundColor: 'transparent',
    color: 'inherit',
  },
  '.cm-content': {
    padding: '8px 0',
    caretColor: '#4f46e5',
  },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    color: '#94a3b8',
    border: 'none',
    paddingRight: '6px',
  },
  '.cm-activeLine': {
    backgroundColor: 'rgba(99, 102, 241, 0.06)',
  },
  '.cm-line': {
    padding: '0 8px',
  },
});

export interface CodeMirrorEditorProps {
  value: string;
  onChange: (next: string) => void;
  language?: 'python' | 'json' | 'markdown' | 'plain';
  onRun?: () => void;
  onRunAndAdvance?: () => void;
  readOnly?: boolean;
  minHeight?: string;
}

export const CodeMirrorEditor: React.FC<CodeMirrorEditorProps> = ({
  value,
  onChange,
  language = 'python',
  onRun,
  onRunAndAdvance,
  readOnly = false,
  minHeight = '52px',
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const callbacksRef = useRef({ onChange, onRun, onRunAndAdvance });
  callbacksRef.current = { onChange, onRun, onRunAndAdvance };

  useEffect(() => {
    if (!hostRef.current) return;

    const langExt: Extension[] =
      language === 'python'
        ? [python()]
        : language === 'json'
          ? [json()]
          : language === 'markdown'
            ? [markdown()]
            : [];

    const runKeymap = Prec.highest(
      keymap.of([
        {
          key: 'Shift-Enter',
          run: () => {
            if (callbacksRef.current.onRunAndAdvance) {
              callbacksRef.current.onRunAndAdvance();
              return true;
            }
            if (callbacksRef.current.onRun) {
              callbacksRef.current.onRun();
              return true;
            }
            return false;
          },
        },
        {
          key: 'Mod-Enter',
          run: () => {
            if (callbacksRef.current.onRun) {
              callbacksRef.current.onRun();
              return true;
            }
            return false;
          },
        },
      ])
    );

    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        drawSelection(),
        highlightActiveLine(),
        history(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        syntaxHighlighting(lightHighlight),
        editorTheme,
        ...langExt,
        runKeymap,
        keymap.of([
          indentWithTab,
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        EditorState.readOnly.of(readOnly),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            callbacksRef.current.onChange(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: hostRef.current,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [language, readOnly]);

  // Sync external updates (e.g., switching files, restoring snapshots)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  return (
    <div
      ref={hostRef}
      style={{ minHeight }}
      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden"
    />
  );
};
