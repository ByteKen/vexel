import { parseExpression, ParserCursor, TYPE_ANNOTATIONS } from './script-expr-parser';
import { tokenizeScript } from './script-lexer';
import type { AstExpr, AstFnParam, AstStmt, AstSwitchArm } from './script.types';

export function parseScript(source: string): AstStmt[] {
  const cur = new ParserCursor(tokenizeScript(source));
  const parseExpr = (): AstExpr => parseExpression(cur, { parseIf: parseIfStmt, parseSwitch: parseSwitchExpr });

  const parseBlock = (): AstStmt[] => {
    cur.skipNewlines();
    if (cur.match('indent')) {
      const body: AstStmt[] = [];
      cur.skipNewlines();
      while (cur.peek().kind !== 'dedent' && cur.peek().kind !== 'eof') {
        body.push(parseStmt());
        cur.skipNewlines();
      }
      cur.match('dedent');
      return body;
    }
    return [parseStmt()];
  };

  const skipTypeQualifiers = (): void => {
    while (cur.peek().kind === 'kw' && TYPE_ANNOTATIONS.has(cur.peek().value)) {
      if (cur.peek(1).kind === 'op' && (cur.peek(1).value === '=' || cur.peek(1).value === ':=')) break;
      cur.pos += 1;
    }
  };

  const looksLikeTypedDecl = (): boolean => {
    let k = 0;
    while (cur.peek(k).kind === 'kw' && TYPE_ANNOTATIONS.has(cur.peek(k).value)) k += 1;
    return k > 0 && cur.peek(k).kind === 'ident' && cur.peek(k + 1).kind === 'op' && cur.peek(k + 1).value === '=';
  };

  const looksLikeTupleDecl = (): boolean => {
    let k = 1;
    while (cur.peek(k).kind !== 'eof') {
      const tk = cur.peek(k);
      if (tk.kind === 'punct' && tk.value === ']') return cur.peek(k + 1).kind === 'op' && cur.peek(k + 1).value === '=';
      if (tk.kind !== 'ident' && tk.kind !== 'kw' && !(tk.kind === 'punct' && tk.value === ',')) return false;
      k += 1;
    }
    return false;
  };

  const looksLikeFnDecl = (): boolean => {
    let k = 1, depth = 0;
    while (cur.peek(k).kind !== 'eof') {
      const tk = cur.peek(k);
      if (tk.kind === 'punct' && tk.value === '(') depth += 1;
      else if (tk.kind === 'punct' && tk.value === ')') {
        depth -= 1;
        if (depth === 0) return cur.peek(k + 1).kind === 'op' && cur.peek(k + 1).value === '=>';
      } else if (tk.kind === 'newline' && depth === 0) return false;
      k += 1;
    }
    return false;
  };

  const parseIfStmt = (): Extract<AstStmt, { kind: 'if' }> => {
    const start = cur.expect('kw', 'if');
    const cond = parseExpr();
    const thenBody = parseBlock();
    cur.skipNewlines();
    let elseBody: AstStmt[] | null = null;
    if (cur.match('kw', 'else')) {
      elseBody = cur.peek().kind === 'kw' && cur.peek().value === 'if' ? [parseIfStmt()] : parseBlock();
    }
    return { kind: 'if', cond, thenBody, elseBody, loc: cur.loc(start) };
  };

  const parseSwitchExpr = (): Extract<AstExpr, { kind: 'switch' }> => {
    const start = cur.expect('kw', 'switch');
    const subject = cur.peek().kind === 'newline' || cur.peek().kind === 'indent' ? null : parseExpr();
    cur.skipNewlines();
    const arms: AstSwitchArm[] = [];
    if (cur.match('indent')) {
      cur.skipNewlines();
      while (cur.peek().kind !== 'dedent' && cur.peek().kind !== 'eof') {
        const match = cur.match('op', '=>')
          ? null
          : (() => { const m = parseExpr(); cur.expect('op', '=>', "'=>' in switch arm"); return m; })();
        const body = cur.peek().kind === 'newline' ? parseBlock() : [parseStmt()];
        arms.push({ match, body });
        cur.skipNewlines();
      }
      cur.match('dedent');
    }
    return { kind: 'switch', subject, arms, loc: cur.loc(start) };
  };

  const parseForStmt = (): AstStmt => {
    const start = cur.expect('kw', 'for');
    const iter = cur.expect('ident', undefined, 'loop variable').value;
    cur.expect('op', '=');
    const rangeStart = parseExpr();
    cur.expect('kw', 'to');
    const rangeEnd = parseExpr();
    const step = cur.match('kw', 'by') ? parseExpr() : null;
    return { kind: 'for', iter, start: rangeStart, end: rangeEnd, step, body: parseBlock(), loc: cur.loc(start) };
  };

  const parseFnDecl = (): AstStmt => {
    const start = cur.advance();
    cur.expect('punct', '(');
    const params: AstFnParam[] = [];
    if (!(cur.peek().kind === 'punct' && cur.peek().value === ')')) {
      do {
        while (cur.peek().kind === 'kw' && TYPE_ANNOTATIONS.has(cur.peek().value) && cur.peek(1).kind === 'ident') cur.pos += 1;
        const name = cur.expectIdentOrType();
        params.push({ name, defaultValue: cur.match('op', '=') ? parseExpr() : null });
      } while (cur.match('punct', ','));
    }
    cur.expect('punct', ')');
    cur.expect('op', '=>');
    const body = cur.peek().kind === 'newline' ? parseBlock() : [{ kind: 'expr' as const, expr: parseExpr(), loc: cur.loc() }];
    return { kind: 'fn-decl', name: start.value, params, body, loc: cur.loc(start) };
  };

  const parseStmt = (): AstStmt => {
    const t = cur.peek();
    if (t.kind === 'kw' && t.value === 'if') return parseIfStmt();
    if (t.kind === 'kw' && t.value === 'for') return parseForStmt();

    if (t.kind === 'punct' && t.value === '[' && looksLikeTupleDecl()) {
      const startLoc = cur.loc(t);
      cur.advance();
      const names: string[] = [];
      do { names.push(cur.expectIdentOrType()); } while (cur.match('punct', ','));
      cur.expect('punct', ']', "']'");
      cur.expect('op', '=', "'='");
      return { kind: 'tuple-decl', names, value: parseExpr(), loc: startLoc };
    }

    if (t.kind === 'kw' && (t.value === 'var' || t.value === 'varip')) {
      const startLoc = cur.loc(t);
      cur.advance();
      skipTypeQualifiers();
      const name = cur.expect('ident', undefined, 'variable name').value;
      cur.expect('op', '=', "'='");
      return { kind: 'var-decl', name, persistent: true, value: parseExpr(), loc: startLoc };
    }

    if (t.kind === 'kw' && TYPE_ANNOTATIONS.has(t.value) && looksLikeTypedDecl()) {
      const startLoc = cur.loc(t);
      skipTypeQualifiers();
      const name = cur.expect('ident', undefined, 'variable name').value;
      cur.expect('op', '=', "'='");
      return { kind: 'var-decl', name, persistent: false, value: parseExpr(), loc: startLoc };
    }

    if (t.kind === 'ident' && cur.peek(1).kind === 'punct' && cur.peek(1).value === '(' && looksLikeFnDecl()) {
      return parseFnDecl();
    }

    if (t.kind === 'ident') {
      const next = cur.peek(1);
      if (next.kind === 'op' && next.value === '=') {
        cur.pos += 2;
        return { kind: 'var-decl', name: t.value, persistent: false, value: parseExpr(), loc: cur.loc(t) };
      }
      if (next.kind === 'op' && next.value === ':=') {
        cur.pos += 2;
        return { kind: 'reassign', name: t.value, value: parseExpr(), loc: cur.loc(t) };
      }
      if (next.kind === 'op' && (next.value === '+=' || next.value === '-=' || next.value === '*=' || next.value === '/=')) {
        const op = next.value[0];
        cur.pos += 2;
        const loc = cur.loc(t);
        return { kind: 'reassign', name: t.value, value: { kind: 'binary', op, left: { kind: 'ident', name: t.value, loc }, right: parseExpr(), loc }, loc };
      }
    }
    return { kind: 'expr', expr: parseExpr(), loc: cur.loc(t) };
  };

  const stmts: AstStmt[] = [];
  cur.skipNewlines();
  while (cur.peek().kind !== 'eof') {
    if (cur.peek().kind === 'dedent') { cur.pos += 1; cur.skipNewlines(); continue; }
    stmts.push(parseStmt());
    cur.skipNewlines();
  }
  return stmts;
}
