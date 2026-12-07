import { ScriptFailure } from './script.types';
import type { Token } from './script-lexer';
import type { AstExpr, AstStmt, ScriptCallArg, SrcLoc } from './script.types';

export const TYPE_ANNOTATIONS = new Set(['int', 'float', 'bool', 'string', 'color', 'series', 'simple', 'const']);

export class ParserCursor {
  pos = 0;
  private nextCallId = 1;
  constructor(readonly tokens: readonly Token[]) {}

  peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  advance(): Token {
    const t = this.peek();
    if (t.kind !== 'eof') this.pos += 1;
    return t;
  }

  loc(t: Token = this.peek()): SrcLoc {
    return { line: t.line, col: t.col };
  }

  match(kind: Token['kind'], value?: string): boolean {
    const t = this.peek();
    if (t.kind !== kind || (value !== undefined && t.value !== value)) return false;
    this.pos += 1;
    return true;
  }

  expect(kind: Token['kind'], value?: string, label?: string): Token {
    const t = this.peek();
    if (t.kind !== kind || (value !== undefined && t.value !== value)) {
      throw new ScriptFailure(`Expected ${label ?? value ?? kind}, got '${t.value || t.kind}'`, t.line, t.col);
    }
    this.pos += 1;
    return t;
  }

  skipNewlines(): void {
    while (this.peek().kind === 'newline') this.pos += 1;
  }

  allocCallId(): number {
    return this.nextCallId++;
  }

  expectIdentOrType(): string {
    const t = this.peek();
    if (t.kind === 'ident' || (t.kind === 'kw' && TYPE_ANNOTATIONS.has(t.value))) {
      this.pos += 1;
      return t.value;
    }
    throw new ScriptFailure(`Expected identifier, got '${t.value || t.kind}'`, t.line, t.col);
  }
}

export function parseExpression(cur: ParserCursor, parseIf: () => Extract<AstStmt, { kind: 'if' }>): AstExpr {
  if (cur.peek().kind === 'kw' && cur.peek().value === 'if') {
    const s = parseIf();
    return { kind: 'if-expr', cond: s.cond, thenBody: s.thenBody, elseBody: s.elseBody, loc: s.loc };
  }
  return parseTernary(cur, parseIf);
}

function parseTernary(cur: ParserCursor, parseIf: () => Extract<AstStmt, { kind: 'if' }>): AstExpr {
  const cond = parseOr(cur, parseIf);
  if (cur.match('op', '?')) {
    const thenExpr = parseTernary(cur, parseIf);
    cur.expect('op', ':', "':' in ternary expression");
    return { kind: 'ternary', cond, thenExpr, elseExpr: parseTernary(cur, parseIf), loc: cond.loc };
  }
  return cond;
}

function parseOr(cur: ParserCursor, parseIf: () => Extract<AstStmt, { kind: 'if' }>): AstExpr {
  let left = parseAnd(cur, parseIf);
  while (cur.match('kw', 'or')) left = { kind: 'binary', op: 'or', left, right: parseAnd(cur, parseIf), loc: left.loc };
  return left;
}

function parseAnd(cur: ParserCursor, parseIf: () => Extract<AstStmt, { kind: 'if' }>): AstExpr {
  let left = parseEquality(cur, parseIf);
  while (cur.match('kw', 'and')) left = { kind: 'binary', op: 'and', left, right: parseEquality(cur, parseIf), loc: left.loc };
  return left;
}

function parseEquality(cur: ParserCursor, parseIf: () => Extract<AstStmt, { kind: 'if' }>): AstExpr {
  let left = parseCompare(cur, parseIf);
  while (cur.peek().kind === 'op' && (cur.peek().value === '==' || cur.peek().value === '!=')) {
    left = { kind: 'binary', op: cur.advance().value, left, right: parseCompare(cur, parseIf), loc: left.loc };
  }
  return left;
}

function parseCompare(cur: ParserCursor, parseIf: () => Extract<AstStmt, { kind: 'if' }>): AstExpr {
  let left = parseAdd(cur, parseIf);
  while (cur.peek().kind === 'op' && (cur.peek().value === '<' || cur.peek().value === '>' || cur.peek().value === '<=' || cur.peek().value === '>=')) {
    left = { kind: 'binary', op: cur.advance().value, left, right: parseAdd(cur, parseIf), loc: left.loc };
  }
  return left;
}

function parseAdd(cur: ParserCursor, parseIf: () => Extract<AstStmt, { kind: 'if' }>): AstExpr {
  let left = parseMul(cur, parseIf);
  while (cur.peek().kind === 'op' && (cur.peek().value === '+' || cur.peek().value === '-')) {
    left = { kind: 'binary', op: cur.advance().value, left, right: parseMul(cur, parseIf), loc: left.loc };
  }
  return left;
}

function parseMul(cur: ParserCursor, parseIf: () => Extract<AstStmt, { kind: 'if' }>): AstExpr {
  let left = parseUnary(cur, parseIf);
  while (cur.peek().kind === 'op' && (cur.peek().value === '*' || cur.peek().value === '/' || cur.peek().value === '%')) {
    left = { kind: 'binary', op: cur.advance().value, left, right: parseUnary(cur, parseIf), loc: left.loc };
  }
  return left;
}

function parseUnary(cur: ParserCursor, parseIf: () => Extract<AstStmt, { kind: 'if' }>): AstExpr {
  const t = cur.peek();
  if (t.kind === 'kw' && t.value === 'not') { cur.advance(); return { kind: 'unary', op: 'not', expr: parseUnary(cur, parseIf), loc: cur.loc(t) }; }
  if (t.kind === 'op' && (t.value === '-' || t.value === '+')) { cur.advance(); return { kind: 'unary', op: t.value, expr: parseUnary(cur, parseIf), loc: cur.loc(t) }; }
  return parsePostfix(cur, parseIf);
}

function parsePostfix(cur: ParserCursor, parseIf: () => Extract<AstStmt, { kind: 'if' }>): AstExpr {
  let expr = parsePrimary(cur, parseIf);
  while (true) {
    if (cur.match('punct', '.')) {
      expr = { kind: 'member', object: expr, prop: cur.expectIdentOrType(), loc: expr.loc };
    } else if (cur.match('punct', '(')) {
      const args: ScriptCallArg[] = [];
      if (!(cur.peek().kind === 'punct' && cur.peek().value === ')')) {
        do {
          const tk = cur.peek();
          if ((tk.kind === 'ident' || tk.kind === 'kw') && cur.peek(1).kind === 'op' && cur.peek(1).value === '=') {
            cur.pos += 2;
            args.push({ name: tk.value, value: parseExpression(cur, parseIf) });
          } else {
            args.push({ name: null, value: parseExpression(cur, parseIf) });
          }
        } while (cur.match('punct', ','));
      }
      cur.expect('punct', ')', "')'");
      expr = { kind: 'call', callee: expr, args, callId: cur.allocCallId(), loc: expr.loc };
    } else if (cur.match('punct', '[')) {
      const idx = parseExpression(cur, parseIf);
      cur.expect('punct', ']', "']'");
      expr = { kind: 'index', target: expr, index: idx, loc: expr.loc };
    } else {
      break;
    }
  }
  return expr;
}

function parsePrimary(cur: ParserCursor, parseIf: () => Extract<AstStmt, { kind: 'if' }>): AstExpr {
  const t = cur.peek();
  if (t.kind === 'number') { cur.advance(); return { kind: 'number', value: Number(t.value), loc: cur.loc(t) }; }
  if (t.kind === 'string') { cur.advance(); return { kind: 'string', value: t.value, loc: cur.loc(t) }; }
  if (t.kind === 'color') { cur.advance(); return { kind: 'color', value: t.value, loc: cur.loc(t) }; }
  if (t.kind === 'kw' && (t.value === 'true' || t.value === 'false')) { cur.advance(); return { kind: 'bool', value: t.value === 'true', loc: cur.loc(t) }; }
  if (t.kind === 'kw' && t.value === 'na') { cur.advance(); return { kind: 'na', loc: cur.loc(t) }; }
  if (t.kind === 'ident' || (t.kind === 'kw' && TYPE_ANNOTATIONS.has(t.value))) { cur.advance(); return { kind: 'ident', name: t.value, loc: cur.loc(t) }; }
  if (cur.match('punct', '(')) {
    const inner = parseExpression(cur, parseIf);
    cur.expect('punct', ')', "')'");
    return inner;
  }
  if (cur.match('punct', '[')) {
    const items: AstExpr[] = [];
    if (!(cur.peek().kind === 'punct' && cur.peek().value === ']')) {
      do { items.push(parseExpression(cur, parseIf)); } while (cur.match('punct', ','));
    }
    cur.expect('punct', ']', "']'");
    return { kind: 'tuple', items, loc: cur.loc(t) };
  }
  throw new ScriptFailure(`Unexpected token '${t.value || t.kind}'`, t.line, t.col);
}
