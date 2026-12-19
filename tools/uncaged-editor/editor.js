import { Compartment, EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from '@codemirror/commands';
import { bracketMatching, indentOnInput, indentUnit, syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { pythonLanguage } from '@codemirror/lang-python';
import { tags } from '@lezer/highlight';

const colors = HighlightStyle.define([
  {tag: [tags.keyword, tags.bool, tags.null], color: 'var(--violet)'},
  {tag: [tags.typeName, tags.number, tags.function(tags.variableName), tags.standard(tags.variableName)], color: 'var(--cyan)'},
  {tag: tags.comment, color: 'var(--muted)'},
  {tag: tags.string, color: 'var(--green)'},
]);

// Normalize leading tabs only. Tabs within string literals and data stay intact.
function leadingSpaces(text) {
  return text.replace(/^[ \t]+/gm, indent => {
    let width = 0;
    for (const char of indent) width += char === '\t' ? 4 - width % 4 : 1;
    return ' '.repeat(width);
  });
}

function tab(view) {
  const {state} = view;
  if (state.readOnly) return true;
  const range = state.selection.main;
  if (!range.empty) return indentMore(view);
  const column = range.head - state.doc.lineAt(range.head).from;
  view.dispatch(state.replaceSelection(' '.repeat(4 - column % 4)), {
    scrollIntoView: true, userEvent: 'input.indent'
  });
  return true;
}

window.createPythonEditor = (parent, onChange, submit) => {
  const lock = new Compartment();
  const access = busy => [EditorState.readOnly.of(busy), EditorView.editable.of(!busy)];
  const extensions = [
    pythonLanguage, indentUnit.of('    '), EditorState.tabSize.of(4),
    indentOnInput(), history(), bracketMatching(), syntaxHighlighting(colors),
    lineNumbers(), highlightActiveLine(), highlightActiveLineGutter(),
    EditorView.contentAttributes.of({
      'aria-label': 'Python solution', 'aria-multiline': 'true',
      autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false'
    }),
    EditorView.clipboardInputFilter.of(leadingSpaces),
    EditorView.updateListener.of(change => { if (change.docChanged) onChange(); }),
    keymap.of([
      {key: 'Tab', run: tab, shift: indentLess},
      {key: 'Mod-Enter', run: () => { submit(); return true; }},
      ...defaultKeymap, ...historyKeymap
    ]),
    lock.of(access(false))
  ];
  const create = (doc = '') => EditorState.create({
    doc, extensions, selection: {anchor: doc.length}
  });
  const view = new EditorView({parent, state: create()});
  return {
    get value() { return view.state.doc.toString(); },
    load(text) { view.setState(create(leadingSpaces(text))); },
    reset(text) {
      view.dispatch({changes: {from: 0, to: view.state.doc.length, insert: text},
        selection: {anchor: text.length}, scrollIntoView: true});
      view.focus();
    },
    indent(more) {
      if (view.state.readOnly) return;
      (more ? tab : indentLess)(view);
      view.focus();
    },
    set readOnly(busy) {
      if (view.state.readOnly !== busy) view.dispatch({effects: lock.reconfigure(access(busy))});
    }
  };
};
