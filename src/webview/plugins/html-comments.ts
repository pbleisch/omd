import { $inputRule, $prose } from '@milkdown/utils';
import { InputRule } from 'prosemirror-inputrules';
import { Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import type { Node as ProseNode } from 'prosemirror-model';
import { matchAnchor } from '../../shared/threads';

/**
 * A writer's own HTML comments, shown quietly. `<!-- TODO: … -->` is a note to the next
 * person editing the file, invisible on GitHub; OMD has no rendered form for it, so it shows
 * as its source text — and in body text that reads like content. This marks every `html`
 * node that is nothing but comments with `omd-html-comment`, which mutes it.
 *
 * Comments OMD gives a meaning of its own never reach here as plain comments: smart-block
 * shortcodes (`<!-- omd:… -->`) are folded into their own nodes at parse time, and a
 * thread's `omd-start` / `omd-end` anchors are hidden by `plugins/comments.ts`.
 *
 * Decoration-only: the document is never edited, so the saved bytes cannot change.
 */

/** OMD's own comment syntax: a shortcode (`omd:`) or a thread anchor (`omd-start:` / `omd-end:`). */
const OMD_COMMENT = /^<!--\s*omd[:-]/;

/**
 * The complete HTML comments that make up `value`, or null when it holds anything else:
 * text, another tag, or an unclosed comment. Whitespace between comments is allowed.
 *
 * A scan with `indexOf`, not one regex over the whole value: a pattern like
 * `^\s*(?:<!--[\s\S]*?-->\s*)+$` backtracks exponentially on `<!--` followed by many
 * `--><!--` and no final match, and this runs on every document change.
 */
function commentsOf(value: string): string[] | null {
  const comments: string[] = [];
  let i = 0;
  for (;;) {
    while (i < value.length && /\s/.test(value[i])) i += 1;
    if (i === value.length) return comments.length > 0 ? comments : null;
    if (!value.startsWith('<!--', i)) return null;
    const end = value.indexOf('-->', i + 4);
    if (end < 0) return null;
    comments.push(value.slice(i, end + 3));
    i = end + 3;
  }
}

/** True when an `html` node's source is a writer's comment that OMD does not handle. */
export function isPlainHtmlComment(value: string): boolean {
  const comments = commentsOf(value);
  if (!comments) return false;
  return comments.every((comment) => !OMD_COMMENT.test(comment) && !matchAnchor(comment));
}

function buildDecorations(doc: ProseNode): DecorationSet {
  const decos: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== 'html') return true;
    if (isPlainHtmlComment(String(node.attrs.value ?? ''))) {
      decos.push(Decoration.node(pos, pos + node.nodeSize, { class: 'omd-html-comment' }));
    }
    return false;
  });
  return DecorationSet.create(doc, decos);
}

const key = new PluginKey<DecorationSet>('omd-html-comments');

export const htmlCommentsPlugin = $prose(
  () =>
    new Plugin<DecorationSet>({
      key,
      state: {
        init: (_config, state) => buildDecorations(state.doc),
        apply: (tr, prev) => (tr.docChanged ? buildDecorations(tr.doc) : prev)
      },
      props: {
        decorations: (state) => key.getState(state)
      }
    })
);

/**
 * A comment typed in the editor (`<!-- note -->`, completed by the closing `>`) becomes a real
 * `html` node, so it saves as a comment rather than as escaped text (`\<!-- note -->`) and
 * shows muted like one read from the file. The content may not hold `-->`, so the match is
 * always the comment that the keystroke closed. Not inside inline code, where `<!--` is
 * literal text; the input-rule plugin already skips code blocks.
 */
const TYPED_COMMENT = /<!--((?:(?!-->)[^])*)-->$/;

export const htmlCommentInputRule = $inputRule(() =>
  new InputRule(TYPED_COMMENT, (state, match, start, end) => {
    const html = state.schema.nodes.html;
    const code = state.schema.marks.inlineCode;
    if (!html) return null;
    if (code && state.doc.rangeHasMark(start, end, code)) return null;
    return state.tr.replaceWith(start, end, html.create({ value: match[0] }));
  })
);
