import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';

export type MarkdownTocItem = {
  id: string;
  text: string;
  level: 2 | 3;
  line: number;
};

export type MarkdownToc = {
  items: MarkdownTocItem[];
  headingIdsByLine: Map<number, string>;
};

type MdNode = {
  type: string;
  depth?: number;
  value?: string;
  children?: MdNode[];
  position?: { start?: { line?: number } };
};

function extractDisplayText(node: MdNode): string {
  if ((node.type === 'text' || node.type === 'inlineCode') && typeof node.value === 'string') {
    return node.value;
  }
  if (!node.children) {
    return '';
  }
  return node.children.map(extractDisplayText).join('');
}

function slugify(text: string): string {
  const slug = text
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'section';
}

/**
 * Extract H2/H3 headings from markdown content and generate unique heading IDs.
 *
 * Duplicate IDs are suffixed starting at `-2` (`foo`, `foo-2`, `foo-3`...).
 * This intentionally differs from GitHub's behavior, which starts at `-1`.
 * To become GitHub-compatible in the future, only the starting counter needs
 * to be changed from 2 to 1.
 */
export function extractMarkdownToc(content: string): MarkdownToc {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(content) as unknown as MdNode;

  const items: MarkdownTocItem[] = [];
  const headingIdsByLine = new Map<number, string>();
  const usedIds = new Set<string>();

  const walk = (node: MdNode) => {
    if (node.type === 'heading' && (node.depth === 2 || node.depth === 3)) {
      const text = extractDisplayText(node);
      const base = slugify(text);
      let id = base;
      if (usedIds.has(id)) {
        let n = 2;
        while (usedIds.has(`${base}-${n}`)) {
          n += 1;
        }
        id = `${base}-${n}`;
      }
      usedIds.add(id);
      const line = node.position?.start?.line ?? 0;
      headingIdsByLine.set(line, id);
      items.push({
        id,
        text,
        level: node.depth,
        line,
      });
    }

    if (node.children) {
      for (const child of node.children) {
        walk(child);
      }
    }
  };

  walk(tree);

  return { items, headingIdsByLine };
}
