import { describe, it, expect } from 'vitest';
import { TextSelection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { mountEditor, roundTrip } from './helpers/editor';
import { isPlainHtmlComment } from '../src/webview/plugins/html-comments';

/**
 * A writer's own HTML comments render muted (`omd-html-comment`). Decoration-only: the
 * saved bytes never change, and comments OMD gives a meaning of its own are left alone.
 */

async function mutedTexts(md: string): Promise<string[]> {
  const { handle } = await mountEditor(md);
  const dom = handle.getView().dom;
  return Array.from(dom.querySelectorAll('.omd-html-comment')).map((el) => el.textContent ?? '');
}

describe('html comments: which ones are muted', () => {
  it('mutes a block comment, an inline comment and a multi-line comment', async () => {
    expect(await mutedTexts('x\n\n<!-- TODO: check this -->\n\ny\n')).toEqual([
      '<!-- TODO: check this -->'
    ]);
    expect(await mutedTexts('a <!-- inline --> b\n')).toEqual(['<!-- inline -->']);
    expect(await mutedTexts('<!--\nmulti\nline\n-->\n')).toEqual(['<!--\nmulti\nline\n-->']);
  });

  it('leaves other raw HTML alone', async () => {
    expect(await mutedTexts('<div>raw</div>\n')).toEqual([]);
    expect(await mutedTexts('<!-- note --> <div>raw</div>\n')).toEqual([]);
    expect(isPlainHtmlComment('<!-- unclosed')).toBe(false);
  });

  it("leaves OMD's own comments alone", () => {
    expect(isPlainHtmlComment('<!-- omd-start:t1 -->')).toBe(false);
    expect(isPlainHtmlComment('<!-- omd-end:t1 -->')).toBe(false);
    expect(isPlainHtmlComment('<!-- omd-start:t1 --><!-- omd-end:t1 -->')).toBe(false);
    expect(isPlainHtmlComment('<!-- omd:toc {} -->')).toBe(false);
    expect(isPlainHtmlComment('<!-- a --> <!-- b -->')).toBe(true);
  });

  it('answers in linear time on input that makes a backtracking regex explode', () => {
    // `<!--` then many `--><!--` and a non-comment tail: exponential for
    // /^\s*(?:<!--[\s\S]*?-->\s*)+$/, which CodeQL flagged.
    const hostile = '<!--' + '--><!--'.repeat(50_000) + 'x';
    const started = performance.now();
    expect(isPlainHtmlComment(hostile)).toBe(false);
    expect(isPlainHtmlComment('<!--' + '--><!--'.repeat(50_000) + '-->')).toBe(true);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('does not mute a thread anchor in the editor', async () => {
    expect(await mutedTexts('a <!-- omd-start:t1 -->b<!-- omd-end:t1 --> c\n')).toEqual([]);
  });
});

describe('html comments: the saved bytes do not change', () => {
  const cases = [
    'x\n\n<!-- TODO: check this -->\n\ny\n',
    'a <!-- inline --> b\n',
    '<!--\nmulti\nline\n-->\n\nafter\n',
    '- item <!-- why --> here\n'
  ];
  for (const md of cases) {
    it(JSON.stringify(md), async () => {
      expect(await roundTrip(md)).toBe(md);
    });
  }
});

/** Type `text` one character at a time at the end of the first paragraph, as a writer would. */
async function typeInto(md: string, text: string) {
  const { handle } = await mountEditor(md);
  const view = handle.getView();
  let pos = 0;
  view.state.doc.descendants((node, p) => {
    if (pos === 0 && node.type.name === 'paragraph') pos = p + node.nodeSize - 1;
    return pos === 0;
  });
  typeAt(view, pos, text);
  return { handle, view };
}

/** Type `text` at `pos` one character at a time, letting input rules see each keystroke. */
function typeAt(view: EditorView, pos: number, text: string): void {
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)));
  for (const ch of text) {
    const from = view.state.selection.from;
    const handled = view.someProp('handleTextInput', (f) => f(view, from, from, ch));
    if (!handled) view.dispatch(view.state.tr.insertText(ch, from));
  }
}

describe('html comments: typing one', () => {
  it('turns a typed comment into a real comment that saves unescaped', async () => {
    const { handle, view } = await typeInto('Hello\n', ' <!-- check this -->');
    expect(handle.getMarkdown()).toBe('Hello <!-- check this -->\n');
    const muted = Array.from(view.dom.querySelectorAll('.omd-html-comment'));
    expect(muted.map((el) => el.textContent)).toEqual(['<!-- check this -->']);
  });

  it('closes only the comment the keystroke finished', async () => {
    const { handle } = await typeInto('a\n', ' <!-- one --> b <!-- two -->');
    expect(handle.getMarkdown()).toBe('a <!-- one --> b <!-- two -->\n');
  });

  it('leaves an unfinished comment as text', async () => {
    const { handle } = await typeInto('a\n', ' <!-- open');
    // Until `-->` is typed it is ordinary text, which the serializer escapes.
    expect(handle.getMarkdown()).toBe('a \\<!-- open\n');
  });

  it('does not convert inside inline code', async () => {
    const { handle } = await typeInto('a `x`\n', '');
    const view = handle.getView();
    // Type inside the code span, just before its last character.
    let pos = 0;
    view.state.doc.descendants((node, p) => {
      if (node.isText && node.text === 'x') pos = p + 1;
      return true;
    });
    typeAt(view, pos, '<!-- c -->');
    expect(handle.getMarkdown()).toBe('a `x<!-- c -->`\n');
  });
});
