/**
 * Round-trip comparison. Principle 2 ("open then save with no edit reproduces the
 * file") is asserted "after whitespace normalization" (docs/design/FORMATS.md). This is the
 * one place that defines what "identical after whitespace normalization" means, so
 * the host's loop guard and the round-trip test suite agree byte-for-byte.
 */

/** A GFM table delimiter row: only pipes, colons, dashes, spaces, and at least one dash. */
const DELIMITER_ROW = /^\s*\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

/**
 * Canonicalize a table delimiter row to fixed dashes *and* fixed padding, preserving
 * alignment colons. remark-gfm sizes delimiter dashes to the column's content width and
 * pads each cell, so a compact hand-authored `|---|---|` re-serializes as `| --- | --- |`.
 * Normalizing both sides to the same `| --- | --- |` shape means the host's loop guard sees
 * no change and never rewrites the file — the user's original bytes survive on disk
 * untouched (Principle 2). Rebuilding the padding, rather than only collapsing whitespace
 * that already exists, is what closes the compact-table hole; content rows get the same
 * treatment in `canonicalizeContentRow`.
 *
 * Only a row that actually contains a `|` is rebuilt: a bare `---` is a thematic break or a
 * front-matter delimiter, and must not grow pipes. Those keep the older dash-count-only
 * normalization.
 */
function canonicalizeDelimiterRow(line: string): string {
  if (!line.includes('|')) return line.replace(/-+/g, '---');
  const indent = /^\s*/.exec(line)?.[0] ?? '';
  const cells = line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => {
      const t = cell.trim();
      const left = t.startsWith(':') ? ':' : '';
      const right = t.endsWith(':') ? ':' : '';
      return `${left}---${right}`;
    });
  return `${indent}| ${cells.join(' | ')} |`;
}

/**
 * Canonicalize a table content row to `| a | b |`: one space either side of every cell
 * pipe, however much (or little) the source had. remark-gfm pads cells to the column width,
 * so a compact hand-authored `|a|b|` re-serializes as `| a | b |`; collapsing only the
 * whitespace that already exists cannot make those equal (#32). Cells split where GFM splits
 * them — on every pipe a backslash does not escape, inside a code span included — so a
 * `\|` in a cell stays part of the cell.
 */
function canonicalizeContentRow(line: string): string {
  const indent = /^\s*/.exec(line)?.[0] ?? '';
  const cells: string[] = [];
  let cell = '';
  const body = line.trim().slice(1); // drop the leading pipe TABLE_ROW guarantees
  for (let i = 0; i < body.length; i += 1) {
    if (body[i] === '\\' && i + 1 < body.length) {
      cell += body.slice(i, i + 2);
      i += 1;
    } else if (body[i] === '|') {
      cells.push(cell);
      cell = '';
    } else {
      cell += body[i];
    }
  }
  if (cell.trim() !== '') cells.push(cell); // a row whose last pipe is escaped has no closing pipe
  const inner = cells.map((c) => c.trim().replace(/ {2,}/g, ' '));
  // An empty cell would leave two spaces between its pipes; it reads as `| |`.
  return indent + `| ${inner.join(' | ')} |`.replace(/ {2,}/g, ' ');
}

/** A table row: begins (after optional indent) with a pipe. */
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const FENCE = /^\s*(```|~~~)/;

/**
 * Rebuild table rows with one space of padding per cell, and rewrite delimiter
 * rows to their canonical shape. remark-gfm pads cells to the column's content width for
 * visual alignment, so a compact hand-authored table re-serializes wider. Making the
 * comparison padding-agnostic (like the delimiter dashes) means the host never rewrites an
 * untouched table. Fence-aware so a `|` or a `---` inside a code block is never touched.
 */
function canonicalizeTables(text: string): string {
  let inFence = false;
  return text
    .split('\n')
    .map((line) => {
      if (FENCE.test(line)) inFence = !inFence;
      if (inFence) return line;
      if (DELIMITER_ROW.test(line)) return canonicalizeDelimiterRow(line);
      if (!TABLE_ROW.test(line)) return line;
      return canonicalizeContentRow(line);
    })
    .join('\n');
}

/** Normalize trailing whitespace and final-newline noise without touching content. */
export function normalizeMarkdown(text: string): string {
  return canonicalizeTables(
    text
      .replace(/\r\n/g, '\n') // CRLF -> LF
      .replace(/[ \t]+$/gm, '') // strip trailing spaces on each line
      .replace(/\n{3,}/g, '\n\n') // collapse 3+ blank lines to one blank line
      .replace(/\s+$/, '') // strip trailing blank lines at EOF
  ).concat('\n'); // exactly one final newline
}

/** True when two markdown strings are equal after whitespace normalization. */
export function roundTripEqual(a: string, b: string): boolean {
  return normalizeMarkdown(a) === normalizeMarkdown(b);
}
