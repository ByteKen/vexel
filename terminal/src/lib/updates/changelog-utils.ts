export type InlineToken =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'link'; label: string; href: string };

export type ChangelogBlock =
  | { kind: 'heading'; level: 1 | 2 | 3; tokens: InlineToken[] }
  | { kind: 'bullet'; tokens: InlineToken[] }
  | { kind: 'ordered'; marker: string; tokens: InlineToken[] }
  | { kind: 'quote'; tokens: InlineToken[] }
  | { kind: 'rule' }
  | { kind: 'paragraph'; tokens: InlineToken[] };

const INLINE_RE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https:\/\/[^)\s]+\))/g;

export function isSafeHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export function parseInlineMarkdown(line: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let cursor = 0;
  INLINE_RE.lastIndex = 0;

  for (let match = INLINE_RE.exec(line); match !== null; match = INLINE_RE.exec(line)) {
    if (match.index > cursor) {
      tokens.push({ kind: 'text', text: line.slice(cursor, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**') && raw.length > 4) {
      tokens.push({ kind: 'bold', text: raw.slice(2, -2) });
    } else if (raw.startsWith('`') && raw.endsWith('`') && raw.length > 2) {
      tokens.push({ kind: 'code', text: raw.slice(1, -1) });
    } else if (raw.startsWith('[')) {
      const split = raw.indexOf('](');
      const label = raw.slice(1, split);
      const href = raw.slice(split + 2, -1);
      if (isSafeHttpsUrl(href)) {
        tokens.push({ kind: 'link', label, href });
      } else {
        tokens.push({ kind: 'text', text: label });
      }
    } else {
      tokens.push({ kind: 'text', text: raw });
    }
    cursor = match.index + raw.length;
  }

  if (cursor < line.length) {
    tokens.push({ kind: 'text', text: line.slice(cursor) });
  }
  return tokens.length > 0 ? tokens : [{ kind: 'text', text: line }];
}

export function parseChangelogMarkdown(markdown: string): ChangelogBlock[] {
  const blocks: ChangelogBlock[] = [];
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let paragraphBuf: string[] = [];

  const flushParagraph = () => {
    if (paragraphBuf.length === 0) return;
    blocks.push({ kind: 'paragraph', tokens: parseInlineMarkdown(paragraphBuf.join(' ')) });
    paragraphBuf = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      flushParagraph();
      blocks.push({ kind: 'rule' });
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      flushParagraph();
      const level = Math.min(3, heading[1].length) as 1 | 2 | 3;
      blocks.push({ kind: 'heading', level, tokens: parseInlineMarkdown(heading[2].trim()) });
      continue;
    }
    const bullet = /^[-*+]\s+(.+)$/.exec(line);
    if (bullet) {
      flushParagraph();
      blocks.push({ kind: 'bullet', tokens: parseInlineMarkdown(bullet[1].trim()) });
      continue;
    }
    const ordered = /^(\d+\.)\s+(.+)$/.exec(line);
    if (ordered) {
      flushParagraph();
      blocks.push({ kind: 'ordered', marker: ordered[1], tokens: parseInlineMarkdown(ordered[2].trim()) });
      continue;
    }
    const quote = /^>\s?(.*)$/.exec(line);
    if (quote) {
      flushParagraph();
      const cleaned = quote[1].replace(/^\[!(NOTE|IMPORTANT|WARNING|TIP)\]\s*/i, '').trim();
      if (cleaned) blocks.push({ kind: 'quote', tokens: parseInlineMarkdown(cleaned) });
      continue;
    }
    paragraphBuf.push(line);
  }

  flushParagraph();
  return blocks;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatReleaseDate(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
