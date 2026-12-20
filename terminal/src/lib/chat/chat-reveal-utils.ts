const FENCE_LINE_RE = /^[ \t]*```[ \t]*[a-zA-Z0-9_-]*(?:[ \t]+[^\r\n`]+)?[ \t]*$/gm;
const INLINE_TOKEN_RE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]]+\]\([^)]+\))/g;

export function computeRevealStepChars(remaining: number, dtMs: number): number {
  if (remaining <= 0) return 0;
  const clampedDt = Math.min(50, Math.max(8, dtMs));
  const charsPerSec = 280 + remaining * 1.15;
  return Math.min(remaining, Math.max(2, Math.round(charsPerSec * (clampedDt / 1000))));
}

function findFenceEndAt(content: string, pos: number): number | null {
  FENCE_LINE_RE.lastIndex = 0;
  const markers: Array<{ start: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = FENCE_LINE_RE.exec(content)) !== null) {
    const lineEnd = m.index + m[0].length;
    const end = content[lineEnd] === '\r' && content[lineEnd + 1] === '\n'
      ? lineEnd + 2
      : content[lineEnd] === '\n' ? lineEnd + 1 : lineEnd;
    markers.push({ start: m.index, end });
  }
  for (let i = 0; i < markers.length; i += 2) {
    const openStart = markers[i].start;
    const closeEnd = markers[i + 1]?.end ?? content.length;
    if (pos > openStart && pos < closeEnd) return closeEnd;
  }
  return null;
}

function snapToTableRowEnd(content: string, pos: number): number | null {
  const lineStart = content.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
  const nextNl = content.indexOf('\n', pos);
  const lineEnd = nextNl === -1 ? content.length : nextNl;
  const line = content.slice(lineStart, lineEnd);
  const trimmed = line.trimStart();
  if (!trimmed.startsWith('|')) return null;
  return nextNl === -1 ? content.length : nextNl + 1;
}

function snapToInlineTokenEnd(content: string, pos: number): number | null {
  const lineStart = content.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
  const nextNl = content.indexOf('\n', pos);
  const lineEnd = nextNl === -1 ? content.length : nextNl;
  const line = content.slice(lineStart, lineEnd);
  const relPos = pos - lineStart;

  INLINE_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INLINE_TOKEN_RE.exec(line)) !== null) {
    const tokStart = m.index;
    const tokEnd = m.index + m[0].length;
    if (relPos > tokStart && relPos < tokEnd && tokEnd - relPos <= 64) {
      return lineStart + tokEnd;
    }
  }
  return null;
}

/** Advances a reveal cursor without splitting fenced code blocks, table rows, inline syntax, or words. */
export function advanceRevealCursor(content: string, currentLen: number, stepChars: number): number {
  const len = content.length;
  if (len === 0) return 0;
  const cur = Math.max(0, Math.min(len, currentLen));
  if (cur >= len || stepChars <= 0) return cur;

  let target = Math.min(len, cur + stepChars);
  if (target >= len) return len;

  const fenceEnd = findFenceEndAt(content, target);
  if (fenceEnd !== null) return Math.min(len, fenceEnd);

  const tableRowEnd = snapToTableRowEnd(content, target);
  if (tableRowEnd !== null) return Math.min(len, tableRowEnd);

  const inlineEnd = snapToInlineTokenEnd(content, target);
  if (inlineEnd !== null) return Math.min(len, inlineEnd);

  if (!/\s/.test(content[target - 1] ?? '') && !/\s/.test(content[target] ?? '')) {
    const lookLimit = Math.min(len, target + 24);
    for (let i = target; i < lookLimit; i += 1) {
      if (/\s/.test(content[i])) {
        target = i + 1;
        break;
      }
    }
  }
  return Math.min(len, target);
}
