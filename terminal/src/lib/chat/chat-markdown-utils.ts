export type TableAlign = 'left' | 'center' | 'right';

export type MarkdownSegment =
  | { kind: 'lines'; lines: string[] }
  | { kind: 'table'; headers: string[]; alignments: TableAlign[]; rows: string[][] };

export type InlineToken =
  | { kind: 'text'; value: string }
  | { kind: 'bold'; value: string }
  | { kind: 'italic'; value: string }
  | { kind: 'code'; value: string }
  | { kind: 'link'; label: string; url: string };

const SAFE_URL_RE = /^https?:\/\/[^\s<>()]+$/i;
const INLINE_RE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|https?:\/\/[^\s<>()]+|\*[^*\n]+\*)/g;
const LEAKED_TOOL_BLOCK_RE = /<(?:atem:function_calls|function_calls|tool_call)\b[^>]*>[\s\S]*?(?:<\/(?:atem:function_calls|function_calls|tool_call)>|$)/gi;

/** Removes raw XML tool-call blocks occasionally leaked by local/custom LLM servers. */
export function stripLeakedToolMarkup(text: string): string {
  return text.replace(LEAKED_TOOL_BLOCK_RE, '').replace(/\n{3,}/g, '\n\n').trim();
}

export function sanitizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/[.,;:!?)\]]+$/, '');
  return SAFE_URL_RE.test(trimmed) ? trimmed : null;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '\\' && trimmed[i + 1] === '|') {
      cur += '|';
      i += 1;
    } else if (ch === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function parseSeparatorRow(line: string): TableAlign[] | null {
  if (!line.includes('|') && !/^\s*:?-{3,}:?\s*$/.test(line)) return null;
  const cells = splitTableRow(line);
  if (cells.length === 0) return null;
  const aligns: TableAlign[] = [];
  for (const cell of cells) {
    if (!/^:?-{2,}:?$/.test(cell)) return null;
    if (cell.startsWith(':') && cell.endsWith(':')) aligns.push('center');
    else if (cell.endsWith(':')) aligns.push('right');
    else aligns.push('left');
  }
  return aligns;
}

function isTableCandidateRow(line: string): boolean {
  return line.includes('|') && line.trim().length > 0;
}

/** Splits prose into plain line groups and GFM pipe tables (requires header + separator + 1+ rows). */
export function splitMarkdownBlocks(text: string): MarkdownSegment[] {
  const cleaned = stripLeakedToolMarkup(text);
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/);
  const segments: MarkdownSegment[] = [];
  let buf: string[] = [];

  const flushLines = () => {
    if (buf.length > 0) {
      segments.push({ kind: 'lines', lines: buf });
      buf = [];
    }
  };

  let i = 0;
  while (i < lines.length) {
    const headerLine = lines[i];
    const sepLine = lines[i + 1];
    const rowLine = lines[i + 2];
    const aligns = sepLine !== undefined ? parseSeparatorRow(sepLine) : null;

    if (aligns && isTableCandidateRow(headerLine) && rowLine !== undefined && isTableCandidateRow(rowLine)) {
      const headers = splitTableRow(headerLine);
      if (headers.length >= 2 && headers.length === aligns.length) {
        flushLines();
        const rows: string[][] = [];
        let j = i + 2;
        while (j < lines.length && isTableCandidateRow(lines[j])) {
          const parsed = splitTableRow(lines[j]);
          while (parsed.length < headers.length) parsed.push('');
          rows.push(parsed.slice(0, headers.length));
          j += 1;
        }
        segments.push({ kind: 'table', headers, alignments: aligns, rows });
        i = j;
        continue;
      }
    }

    buf.push(headerLine);
    i += 1;
  }

  flushLines();
  return segments;
}

/** Tokenizes inline markdown including safe http(s) links while rejecting unsafe schemes. */
export function tokenizeInlineMarkdown(line: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let lastIdx = 0;
  INLINE_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = INLINE_RE.exec(line)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ kind: 'text', value: line.slice(lastIdx, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**') && raw.length > 4) {
      tokens.push({ kind: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('`') && raw.endsWith('`') && raw.length > 2) {
      tokens.push({ kind: 'code', value: raw.slice(1, -1) });
    } else if (raw.startsWith('[') && raw.includes('](') && raw.endsWith(')')) {
      const mdMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(raw);
      const safe = mdMatch ? sanitizeHttpUrl(mdMatch[2]) : null;
      if (mdMatch && safe) tokens.push({ kind: 'link', label: mdMatch[1], url: safe });
      else tokens.push({ kind: 'text', value: mdMatch ? mdMatch[1] : raw });
    } else if (/^https?:\/\//i.test(raw)) {
      const safe = sanitizeHttpUrl(raw);
      if (safe) {
        tokens.push({ kind: 'link', label: safe, url: safe });
        const trailing = raw.slice(safe.length);
        if (trailing) tokens.push({ kind: 'text', value: trailing });
      } else {
        tokens.push({ kind: 'text', value: raw });
      }
    } else if (raw.startsWith('*') && raw.endsWith('*') && raw.length > 2) {
      tokens.push({ kind: 'italic', value: raw.slice(1, -1) });
    } else {
      tokens.push({ kind: 'text', value: raw });
    }
    lastIdx = match.index + raw.length;
  }

  if (lastIdx < line.length) {
    tokens.push({ kind: 'text', value: line.slice(lastIdx) });
  }
  return tokens;
}
