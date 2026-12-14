"use client";

import { Check, ExternalLink } from "lucide-react";
import { Fragment, memo, type ReactNode } from "react";
import type { Atom, Block, Marks, ReadDoc, Segment } from "@/lib/document/types";

/**
 * Renders a ReadDoc. Every token becomes `<span class="w" data-w={index}>`, so
 * the highlighter and click-to-seek can find words by their global index.
 * Memoized on the document: highlighting never re-renders this tree.
 */
export const DocumentView = memo(function DocumentView({ doc }: { doc: ReadDoc }) {
  return (
    <>
      {doc.blocks.map((block, index) => (
        <BlockView key={index} block={block} doc={doc} />
      ))}
    </>
  );
});

function footnoteId(label: string): string {
  return `fn-${label.replace(/[^\w-]/g, "_")}`;
}

function BlockView({ block, doc }: { block: Block; doc: ReadDoc }): ReactNode {
  switch (block.type) {
    case "heading": {
      const Tag = `h${block.depth}` as "h1";
      return (
        <Tag>
          <SegmentText doc={doc} segment={doc.segments[block.segment]} />
        </Tag>
      );
    }
    case "paragraph":
      return (
        <p>
          <SegmentText doc={doc} segment={doc.segments[block.segment]} />
        </p>
      );
    case "code":
      return (
        <pre data-code="" data-lang={block.lang ?? undefined}>
          {block.lang ? <span className="rf-code-lang">{block.lang}</span> : null}
          <code>
            <SegmentText doc={doc} segment={doc.segments[block.segment]} />
          </code>
        </pre>
      );
    case "blockquote":
      return (
        <blockquote>
          {block.children.map((child, index) => (
            <BlockView key={index} block={child} doc={doc} />
          ))}
        </blockquote>
      );
    case "list": {
      const items = block.items.map((item, index) => {
        const first = item.children[0];
        const isTask = first?.type === "paragraph" && doc.segments[first.segment].atoms[0]?.kind === "task";
        return (
          <li key={index} className={isTask ? "rf-task-item" : undefined}>
            {item.children.map((child, childIndex) => (
              <BlockView key={childIndex} block={child} doc={doc} />
            ))}
          </li>
        );
      });
      return block.ordered ? (
        <ol start={block.start !== 1 ? block.start : undefined} data-spread={block.spread || undefined}>
          {items}
        </ol>
      ) : (
        <ul data-spread={block.spread || undefined}>{items}</ul>
      );
    }
    case "table": {
      const [header, ...body] = block.rows;
      const align = (column: number) => block.align[column] ?? undefined;
      return (
        <div className="rf-table-wrap">
          <table>
            {header ? (
              <thead>
                <tr>
                  {header.map((segment, column) => (
                    <th key={column} style={{ textAlign: align(column) }}>
                      <SegmentText doc={doc} segment={doc.segments[segment]} />
                    </th>
                  ))}
                </tr>
              </thead>
            ) : null}
            <tbody>
              {body.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((segment, column) => (
                    <td key={column} style={{ textAlign: align(column) }}>
                      <SegmentText doc={doc} segment={doc.segments[segment]} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    case "thematicBreak":
      return <hr />;
    case "footnotes":
      return (
        <section className="rf-footnotes" aria-label="Footnotes">
          <ol>
            {block.items.map((item) => (
              <li key={item.label} id={footnoteId(item.label)}>
                {item.children.map((child, index) => (
                  <BlockView key={index} block={child} doc={doc} />
                ))}
              </li>
            ))}
          </ol>
        </section>
      );
  }
}

function renderAtom(atom: Atom, key: string): ReactNode {
  switch (atom.kind) {
    case "br":
      return <br key={key} />;
    case "image":
      return (
        // Pasted images can come from anywhere and the site is a static export (no image optimizer).
        // eslint-disable-next-line @next/next/no-img-element
        <img key={key} className="rf-img" src={atom.src} alt={atom.alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
      );
    case "linkOut":
      return (
        <a
          key={key}
          className="rf-linkout"
          href={atom.href}
          target="_blank"
          rel="noopener noreferrer nofollow"
          title={atom.href}
          aria-label="Open link in a new tab"
        >
          <ExternalLink size={12} strokeWidth={2.4} aria-hidden="true" />
        </a>
      );
    case "footnoteRef":
      return (
        <sup key={key} className="rf-fnref">
          <a href={`#${footnoteId(atom.label)}`}>{atom.label}</a>
        </sup>
      );
    case "task":
      return (
        <span key={key} className="rf-task" data-checked={atom.checked} role="img" aria-label={atom.checked ? "Done" : "To do"}>
          {atom.checked ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : null}
        </span>
      );
  }
}

function wrapMarks(text: string, marks: Marks, isStart: boolean, isEnd: boolean, key: string): ReactNode {
  let node: ReactNode = text;
  if (marks.code) {
    node = <code className={["ic", isStart && "ic-s", isEnd && "ic-e"].filter(Boolean).join(" ")}>{node}</code>;
  }
  if (marks.del) node = <del>{node}</del>;
  if (marks.em) node = <em>{node}</em>;
  if (marks.strong) node = <strong>{node}</strong>;
  if (marks.link) node = <span className="lnk">{node}</span>;
  return <Fragment key={key}>{node}</Fragment>;
}

/** Text of `segment` between `from` and `to`, with its formatting runs applied. */
function markedText(segment: Segment, from: number, to: number): ReactNode[] {
  const out: ReactNode[] = [];
  const { runs, text } = segment;
  let position = from;
  // Runs are sorted: skip straight to the first one that can overlap.
  let low = 0;
  let high = runs.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (runs[mid].end <= from) low = mid + 1;
    else high = mid;
  }
  for (let i = low; i < runs.length; i++) {
    const run = runs[i];
    if (run.start >= to) break;
    if (run.start > position) {
      out.push(text.slice(position, run.start));
      position = run.start;
    }
    const end = Math.min(run.end, to);
    out.push(wrapMarks(text.slice(position, end), run.marks, position === run.start, end === run.end, `m${position}`));
    position = end;
  }
  if (position < to) out.push(text.slice(position, to));
  return out;
}

function SegmentText({ doc, segment }: { doc: ReadDoc; segment: Segment }) {
  const nodes: ReactNode[] = [];
  const { text, atoms } = segment;
  let atomIndex = 0;
  let position = 0;
  let tokenIndex = segment.tokenStart;

  const flushAtoms = (upTo: number) => {
    while (atomIndex < atoms.length && atoms[atomIndex].at <= upTo) {
      nodes.push(renderAtom(atoms[atomIndex], `a${atomIndex}`));
      atomIndex++;
    }
  };

  while (position < text.length) {
    flushAtoms(position);
    const token = tokenIndex < segment.tokenEnd ? doc.tokens[tokenIndex] : null;
    if (token && token.start === position) {
      nodes.push(
        <span key={`w${token.index}`} className="w" data-w={token.index}>
          {markedText(segment, token.start, token.end)}
        </span>,
      );
      position = token.end;
      tokenIndex++;
      continue;
    }
    const nextAtom = atomIndex < atoms.length ? atoms[atomIndex].at : Infinity;
    const stop = Math.min(token ? token.start : text.length, nextAtom > position ? nextAtom : Infinity, text.length);
    nodes.push(<Fragment key={`g${position}`}>{markedText(segment, position, stop)}</Fragment>);
    position = stop;
  }
  flushAtoms(Infinity);
  return <>{nodes}</>;
}
