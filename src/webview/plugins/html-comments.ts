import { $prose } from '@milkdown/utils';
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

/** One or more complete HTML comments and the whitespace between them, and nothing else. */
const ONLY_COMMENTS = /^\s*(?:<!--[\s\S]*?-->\s*)+$/;
const COMMENT = /<!--[\s\S]*?-->/g;
/** OMD's own comment syntax: a shortcode (`omd:`) or a thread anchor (`omd-start:` / `omd-end:`). */
const OMD_COMMENT = /^<!--\s*omd[:-]/;

/** True when an `html` node's source is a writer's comment that OMD does not handle. */
export function isPlainHtmlComment(value: string): boolean {
  if (!ONLY_COMMENTS.test(value)) return false;
  for (const comment of value.match(COMMENT) ?? []) {
    if (OMD_COMMENT.test(comment) || matchAnchor(comment)) return false;
  }
  return true;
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
