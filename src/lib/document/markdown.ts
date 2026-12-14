import type {
  BlockContent,
  Definition,
  DefinitionContent,
  FootnoteDefinition,
  ListItem as MdListItem,
  Nodes,
  PhrasingContent,
  RootContent,
} from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { type DocBody, DocBuilder } from "./builder";
import type { Atom, Block, ListItem, MarkRun, Marks } from "./types";

interface InlineAcc {
  text: string;
  runs: MarkRun[];
  atoms: Atom[];
}

interface Context {
  builder: DocBuilder;
  definitions: Map<string, Definition>;
  footnotes: FootnoteDefinition[];
}

/** Only these URL schemes become clickable links or images. */
function isSafeUrl(url: string, kind: "link" | "image"): boolean {
  if (/^https?:\/\//i.test(url)) return true;
  if (kind === "link") return /^mailto:/i.test(url);
  return /^data:image\/(png|jpe?g|gif|webp|avif);/i.test(url);
}

function sameMarks(a: Marks, b: Marks): boolean {
  return a.strong === b.strong && a.em === b.em && a.del === b.del && a.code === b.code && a.link === b.link;
}

function hasMarks(marks: Marks): boolean {
  return Boolean(marks.strong || marks.em || marks.del || marks.code || marks.link);
}

function appendText(acc: InlineAcc, value: string, marks: Marks): void {
  if (!value) return;
  const start = acc.text.length;
  acc.text += value;
  if (!hasMarks(marks)) return;
  const last = acc.runs.at(-1);
  if (last && last.end === start && sameMarks(last.marks, marks)) {
    last.end = acc.text.length;
  } else {
    acc.runs.push({ start, end: acc.text.length, marks: { ...marks } });
  }
}

const stripTags = (html: string) =>
  html
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"');

function walkInline(nodes: PhrasingContent[], marks: Marks, acc: InlineAcc, ctx: Context): void {
  for (const node of nodes) {
    switch (node.type) {
      case "text":
        appendText(acc, node.value, marks);
        break;
      case "strong":
        walkInline(node.children, { ...marks, strong: true }, acc, ctx);
        break;
      case "emphasis":
        walkInline(node.children, { ...marks, em: true }, acc, ctx);
        break;
      case "delete":
        walkInline(node.children, { ...marks, del: true }, acc, ctx);
        break;
      case "inlineCode":
        appendText(acc, node.value, { ...marks, code: true });
        break;
      case "break":
        acc.atoms.push({ kind: "br", at: acc.text.length });
        appendText(acc, "\n", {});
        break;
      case "link":
        addLink(node.url, node.children, marks, acc, ctx);
        break;
      case "linkReference": {
        const definition = ctx.definitions.get(node.identifier);
        if (definition) addLink(definition.url, node.children, marks, acc, ctx);
        else walkInline(node.children, marks, acc, ctx);
        break;
      }
      case "image":
        if (isSafeUrl(node.url, "image")) {
          acc.atoms.push({ kind: "image", at: acc.text.length, src: node.url, alt: node.alt ?? "" });
        }
        break;
      case "imageReference": {
        const definition = ctx.definitions.get(node.identifier);
        if (definition && isSafeUrl(definition.url, "image")) {
          acc.atoms.push({ kind: "image", at: acc.text.length, src: definition.url, alt: node.alt ?? "" });
        }
        break;
      }
      case "footnoteReference":
        acc.atoms.push({ kind: "footnoteRef", at: acc.text.length, label: node.label ?? node.identifier });
        break;
      case "html":
        if (/^<br\s*\/?>$/i.test(node.value.trim())) {
          acc.atoms.push({ kind: "br", at: acc.text.length });
          appendText(acc, "\n", {});
        } else {
          appendText(acc, stripTags(node.value), marks);
        }
        break;
    }
  }
}

function addLink(url: string, children: PhrasingContent[], marks: Marks, acc: InlineAcc, ctx: Context): void {
  const safe = isSafeUrl(url, "link");
  walkInline(children, safe ? { ...marks, link: url } : marks, acc, ctx);
  if (safe) acc.atoms.push({ kind: "linkOut", at: acc.text.length, href: url });
}

function inlineSegment(
  nodes: PhrasingContent[],
  ctx: Context,
  options: { group?: number; leadingAtoms?: Atom[] } = {},
): number {
  const acc: InlineAcc = { text: "", runs: [], atoms: [...(options.leadingAtoms ?? [])] };
  walkInline(nodes, {}, acc, ctx);
  return ctx.builder.addSegment(acc.text, acc.runs, acc.atoms, { group: options.group });
}

type FlowNode = RootContent | BlockContent | DefinitionContent;

function convertBlocks(nodes: FlowNode[], ctx: Context): Block[] {
  const blocks: Block[] = [];
  for (const node of nodes) {
    switch (node.type) {
      case "paragraph":
        blocks.push({ type: "paragraph", segment: inlineSegment(node.children, ctx) });
        break;
      case "heading":
        blocks.push({ type: "heading", depth: node.depth, segment: inlineSegment(node.children, ctx) });
        break;
      case "thematicBreak":
        blocks.push({ type: "thematicBreak" });
        break;
      case "blockquote":
        blocks.push({ type: "blockquote", children: convertBlocks(node.children, ctx) });
        break;
      case "list":
        blocks.push({
          type: "list",
          ordered: Boolean(node.ordered),
          start: node.start ?? 1,
          spread: Boolean(node.spread),
          items: node.children.map((item) => convertListItem(item, ctx)),
        });
        break;
      case "code":
        blocks.push({
          type: "code",
          lang: node.lang ?? null,
          segment: ctx.builder.addSegment(node.value, [], [], { code: true }),
        });
        break;
      case "html": {
        const text = stripTags(node.value).trim();
        if (text) blocks.push({ type: "paragraph", segment: ctx.builder.addSegment(text) });
        break;
      }
      case "table": {
        const rows = node.children.map((row) => {
          const group = ctx.builder.newGroup();
          return row.children.map((cell) => inlineSegment(cell.children, ctx, { group }));
        });
        blocks.push({ type: "table", align: (node.align ?? []).map((a) => a ?? null), rows });
        break;
      }
      case "footnoteDefinition":
        ctx.footnotes.push(node);
        break;
      default:
        // definitions, front matter and stray inline nodes are not shown
        break;
    }
  }
  return blocks;
}

function convertListItem(item: MdListItem, ctx: Context): ListItem {
  const [first, ...rest] = item.children;
  if (typeof item.checked === "boolean" && first?.type === "paragraph") {
    const segment = inlineSegment(first.children, ctx, {
      leadingAtoms: [{ kind: "task", at: 0, checked: item.checked }],
    });
    return { children: [{ type: "paragraph", segment }, ...convertBlocks(rest, ctx)] };
  }
  return { children: convertBlocks(item.children, ctx) };
}

function collectDefinitions(node: Nodes, into: Map<string, Definition>): void {
  if (node.type === "definition") {
    if (!into.has(node.identifier)) into.set(node.identifier, node);
    return;
  }
  if ("children" in node) {
    for (const child of node.children) collectDefinitions(child, into);
  }
}

export function buildMarkdown(text: string): DocBody {
  const tree = fromMarkdown(text, {
    extensions: [gfm()],
    mdastExtensions: [gfmFromMarkdown()],
  });
  const ctx: Context = { builder: new DocBuilder(), definitions: new Map(), footnotes: [] };
  collectDefinitions(tree, ctx.definitions);

  const blocks = convertBlocks(tree.children, ctx);

  // Footnotes are read and shown last, after the main text.
  if (ctx.footnotes.length > 0) {
    const pending = ctx.footnotes.splice(0);
    blocks.push({
      type: "footnotes",
      items: pending.map((definition) => ({
        label: definition.label ?? definition.identifier,
        children: convertBlocks(definition.children, ctx),
      })),
    });
  }

  return ctx.builder.finish("markdown", blocks);
}
