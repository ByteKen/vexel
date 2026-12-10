import { ScriptFailure } from './script.types';

export type TokenKind =
  | 'number' | 'string' | 'color' | 'ident' | 'kw' | 'op' | 'punct'
  | 'newline' | 'indent' | 'dedent' | 'eof';

export const MAX_SCRIPT_SOURCE_BYTES = 256 * 1024;

export interface Token {
  kind: TokenKind;
  value: string;
  line: number;
  col: number;
}

const KEYWORDS = new Set([
  'if', 'else', 'switch', 'for', 'to', 'by', 'var', 'varip',
  'and', 'or', 'not', 'true', 'false', 'na',
  'int', 'float', 'bool', 'string', 'color', 'series', 'simple', 'const',
]);

const TWO_CHAR_OPS = new Set([':=', '==', '!=', '<=', '>=', '=>', '+=', '-=', '*=', '/=']);
const ONE_CHAR_OPS = new Set(['+', '-', '*', '/', '%', '=', '<', '>', '?', ':']);
const PUNCT = new Set(['(', ')', '[', ']', ',', '.']);

function isIdentStart(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isHex(ch: string): boolean {
  return isDigit(ch) || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F');
}

function measureIndent(lineText: string): { spaces: number; firstIdx: number } {
  let spaces = 0;
  let i = 0;
  while (i < lineText.length) {
    const ch = lineText[i];
    if (ch === ' ') spaces += 1;
    else if (ch === '\t') spaces += 4;
    else break;
    i += 1;
  }
  return { spaces, firstIdx: i };
}

/**
 * Clean-room tokenizer supporting indentation-based blocks, `//` comments,
 * `//@version=5` directives, hex color literals (`#RRGGBB[AA]`), and
 * bracket-depth line continuation.
 */
export function tokenizeScript(source: string): Token[] {
  if (source.length > MAX_SCRIPT_SOURCE_BYTES) {
    throw new ScriptFailure(`Script exceeds maximum size (${MAX_SCRIPT_SOURCE_BYTES / 1024} KiB)`, 1, 1);
  }
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const tokens: Token[] = [];
  const indentStack = [0];
  let parenDepth = 0;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const raw = lines[lineIdx];
    const lineNo = lineIdx + 1;
    const { spaces, firstIdx } = measureIndent(raw);

    // Skip blank & full-line comment lines (including //@version=5 directives)
    if (firstIdx >= raw.length || (raw[firstIdx] === '/' && raw[firstIdx + 1] === '/')) {
      continue;
    }

    // Track indentation only outside (), [] expressions
    if (parenDepth === 0) {
      const top = indentStack[indentStack.length - 1];
      if (spaces > top) {
        // Pine line-continuation rule: non-multiple-of-4 indent right after a binary/arrow/comma stays inline,
        // otherwise if previous line started a block (`=>`, `if`, `else`, `for`) emit INDENT.
        const prev = tokens[tokens.length - 1];
        const canIndent =
          prev &&
          prev.kind === 'newline' &&
          !isContinuationOp(tokens[tokens.length - 2]);
        if (canIndent && startsBlockHeader(tokens)) {
          indentStack.push(spaces);
          tokens.push({ kind: 'indent', value: '', line: lineNo, col: 1 });
        } else if (prev?.kind === 'newline') {
          // Wrapped multi-line expression continuation — drop preceding newline
          tokens.pop();
        }
      } else if (spaces < top) {
        while (indentStack.length > 1 && spaces < indentStack[indentStack.length - 1]) {
          indentStack.pop();
          tokens.push({ kind: 'dedent', value: '', line: lineNo, col: 1 });
        }
      }
    }

    let i = firstIdx;
    while (i < raw.length) {
      const ch = raw[i];
      const col = i + 1;

      if (ch === ' ' || ch === '\t') { i += 1; continue; }
      if (ch === '/' && raw[i + 1] === '/') break;

      // Strings
      if (ch === '"' || ch === "'") {
        const quote = ch;
        i += 1;
        let str = '';
        while (i < raw.length && raw[i] !== quote) {
          if (raw[i] === '\\' && i + 1 < raw.length) {
            const esc = raw[i + 1];
            str += esc === 'n' ? '\n' : esc === 't' ? '\t' : esc;
            i += 2;
          } else {
            str += raw[i];
            i += 1;
          }
        }
        if (i >= raw.length) throw new ScriptFailure('Unterminated string literal', lineNo, col);
        i += 1;
        tokens.push({ kind: 'string', value: str, line: lineNo, col });
        continue;
      }

      // Hex color literal (#RGB, #RRGGBB, #RRGGBBAA)
      if (ch === '#') {
        let j = i + 1;
        while (j < raw.length && isHex(raw[j])) j += 1;
        const len = j - (i + 1);
        if (len !== 3 && len !== 6 && len !== 8) {
          throw new ScriptFailure(`Invalid hex color literal '${raw.slice(i, j)}'`, lineNo, col);
        }
        tokens.push({ kind: 'color', value: raw.slice(i, j), line: lineNo, col });
        i = j;
        continue;
      }

      // Numbers (including .5 and 1e-4)
      if (isDigit(ch) || (ch === '.' && i + 1 < raw.length && isDigit(raw[i + 1]))) {
        let j = i;
        while (j < raw.length && isDigit(raw[j])) j += 1;
        if (raw[j] === '.' && isDigit(raw[j + 1] ?? '')) {
          j += 1;
          while (j < raw.length && isDigit(raw[j])) j += 1;
        }
        if (raw[j] === 'e' || raw[j] === 'E') {
          let k = j + 1;
          if (raw[k] === '+' || raw[k] === '-') k += 1;
          if (isDigit(raw[k] ?? '')) {
            j = k;
            while (j < raw.length && isDigit(raw[j])) j += 1;
          }
        }
        tokens.push({ kind: 'number', value: raw.slice(i, j), line: lineNo, col });
        i = j;
        continue;
      }

      // Identifiers & keywords
      if (isIdentStart(ch)) {
        let j = i + 1;
        while (j < raw.length && isIdentPart(raw[j])) j += 1;
        const word = raw.slice(i, j);
        tokens.push({ kind: KEYWORDS.has(word) ? 'kw' : 'ident', value: word, line: lineNo, col });
        i = j;
        continue;
      }

      // Two-char operators
      const two = raw.slice(i, i + 2);
      if (TWO_CHAR_OPS.has(two)) {
        tokens.push({ kind: 'op', value: two, line: lineNo, col });
        i += 2;
        continue;
      }

      if (ONE_CHAR_OPS.has(ch)) {
        tokens.push({ kind: 'op', value: ch, line: lineNo, col });
        i += 1;
        continue;
      }

      if (PUNCT.has(ch)) {
        if (ch === '(' || ch === '[') parenDepth += 1;
        else if (ch === ')' || ch === ']') parenDepth = Math.max(0, parenDepth - 1);
        tokens.push({ kind: 'punct', value: ch, line: lineNo, col });
        i += 1;
        continue;
      }

      throw new ScriptFailure(`Unexpected character '${ch}'`, lineNo, col);
    }

    if (parenDepth === 0) {
      tokens.push({ kind: 'newline', value: '\n', line: lineNo, col: raw.length + 1 });
    }
  }

  while (indentStack.length > 1) {
    indentStack.pop();
    tokens.push({ kind: 'dedent', value: '', line: lines.length, col: 1 });
  }
  tokens.push({ kind: 'eof', value: '', line: lines.length, col: 1 });
  return tokens;
}

function isContinuationOp(tok: Token | undefined): boolean {
  if (!tok) return false;
  if (tok.kind === 'punct' && tok.value === ',') return true;
  if (tok.kind === 'kw' && (tok.value === 'and' || tok.value === 'or')) return true;
  return tok.kind === 'op' && (tok.value === '?' || tok.value === ':' || tok.value === '+' || tok.value === '-' || tok.value === '*' || tok.value === '/');
}

/** Walks back to the start of the previous logical line to detect `if`, `else`, `for`, or `=>`. */
function startsBlockHeader(tokens: readonly Token[]): boolean {
  let i = tokens.length - 1;
  while (i >= 0 && tokens[i].kind === 'newline') i -= 1;
  if (i < 0) return false;
  if (tokens[i].kind === 'op' && tokens[i].value === '=>') return true;
  let lineStart = i;
  while (lineStart > 0) {
    const prev = tokens[lineStart - 1];
    if (prev.kind === 'newline' || prev.kind === 'indent' || prev.kind === 'dedent') break;
    lineStart -= 1;
  }
  const first = tokens[lineStart];
  if (first.kind === 'kw' && (first.value === 'if' || first.value === 'else' || first.value === 'switch' || first.value === 'for')) return true;
  // Support `x = if cond` and `x = switch expr` block expressions
  for (let k = lineStart; k <= i; k += 1) {
    if (tokens[k].kind === 'kw' && (tokens[k].value === 'if' || tokens[k].value === 'switch')) return true;
  }
  return false;
}
