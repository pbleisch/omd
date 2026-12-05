import { describe, it, expect } from 'vitest';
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
