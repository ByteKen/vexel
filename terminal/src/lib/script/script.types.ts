import type { EquityPoint, OpenSimulatedPosition, SimulatedTrade } from '@/lib/backtest/backtest.types';
import type { ScriptBoxOutput, ScriptLabelOutput, ScriptLineOutput } from './script-objects.types';

export type { ScriptBoxOutput, ScriptLabelOutput, ScriptLineOutput } from './script-objects.types';

/**
 * Pure domain types for Tavi's clean-room local indicator Script engine
 * (compatible with common Pine Script v5 indicator syntax; strictly read-only).
 */

export interface StrategyCostOptions {
  initialCapital?: number;
  defaultQty?: number;
  riskPct?: number;
  pnlPerPriceUnit?: number;
  halfSpread?: number;
  slippage?: number;
  commissionPerLot?: number;
  fromTime?: number | null;
  toTime?: number | null;
}

export interface StrategyBacktestSummary {
  initialCapital: number;
  finalEquity: number;
  netProfit: number;
  totalCommission: number;
  trades: SimulatedTrade[];
  equityCurve: EquityPoint[];
  openPosition: OpenSimulatedPosition | null;
}

export type ScriptInputKind = 'int' | 'float' | 'bool' | 'string' | 'source' | 'color';

export type ScriptInputValue = number | boolean | string;

export interface ScriptInputDef {
  id: string;
  title: string;
  kind: ScriptInputKind;
  defaultValue: ScriptInputValue;
  value: ScriptInputValue;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
}

export type PlotStyleKind =
  | 'line'
  | 'linebr'
  | 'stepline'
  | 'histogram'
  | 'columns'
  | 'area'
  | 'circles'
  | 'cross';

export type HlineStyleKind = 'solid' | 'dashed' | 'dotted';

export type ShapeStyleKind =
  | 'triangleup'
  | 'triangledown'
  | 'circle'
  | 'cross'
  | 'xcross'
  | 'square'
  | 'diamond'
  | 'labelup'
  | 'labeldown'
  | 'flag'
  | 'arrowup'
  | 'arrowdown';

export type ShapeLocationKind = 'abovebar' | 'belowbar' | 'top' | 'bottom' | 'absolute';
export type ShapeSizeKind = 'tiny' | 'small' | 'normal' | 'large';

export interface ScriptPlotPoint {
  time: number;
  value: number | null;
  color: string | null;
}

export interface ScriptPlotOutput {
  id: string;
  title: string;
  color: string;
  linewidth: number;
  style: PlotStyleKind;
  offset: number;
  visible: boolean;
  points: ScriptPlotPoint[];
}

export interface ScriptHlineOutput {
  id: string;
  price: number;
  title: string;
  color: string;
  linestyle: HlineStyleKind;
  linewidth: number;
}

export interface ScriptFillOutput {
  id: string;
  refA: string;
  refB: string;
  title: string;
  /** Per-bar CSS color (or null when transparent/na). */
  colors: Array<string | null>;
}

export interface ScriptShapeOutput {
  id: string;
  title: string;
  style: ShapeStyleKind;
  location: ShapeLocationKind;
  size: ShapeSizeKind;
  text: string;
  charGlyph: string;
  points: Array<{
    barIndex: number;
    time: number;
    value: number | null;
    color: string;
    textColor: string;
    text?: string;
  }>;
}

export interface ScriptBgColorOutput {
  /** Per-bar background fill color (indexed by bar index). */
  colors: Array<string | null>;
}

export interface ScriptEvalError {
  message: string;
  line: number;
  col: number;
}

export interface ScriptEvalResult {
  ok: boolean;
  title: string;
  shortTitle: string;
  overlay: boolean;
  isStrategy: boolean;
  signalCount: number;
  strategySummary?: StrategyBacktestSummary;
  inputs: ScriptInputDef[];
  plots: ScriptPlotOutput[];
  hlines: ScriptHlineOutput[];
  fills: ScriptFillOutput[];
  shapes: ScriptShapeOutput[];
  boxes?: ScriptBoxOutput[];
  labels?: ScriptLabelOutput[];
  lines?: ScriptLineOutput[];
  bgColors: Array<string | null>;
  barColors: Array<string | null>;
  error: ScriptEvalError | null;
  durationMs: number;
}

export interface SavedScript {
  id: string;
  name: string;
  code: string;
  enabled: boolean;
  overlay: boolean;
  builtin?: boolean;
  inputOverrides: Record<string, ScriptInputValue>;
  updatedAt: number;
}

export interface ScriptCallArg {
  name: string | null;
  value: AstExpr;
}

export interface SrcLoc {
  line: number;
  col: number;
}

export interface AstSwitchArm {
  match: AstExpr | null;
  body: AstStmt[];
}

export type AstExpr =
  | { kind: 'number'; value: number; loc: SrcLoc }
  | { kind: 'string'; value: string; loc: SrcLoc }
  | { kind: 'color'; value: string; loc: SrcLoc }
  | { kind: 'bool'; value: boolean; loc: SrcLoc }
  | { kind: 'na'; loc: SrcLoc }
  | { kind: 'ident'; name: string; loc: SrcLoc }
  | { kind: 'member'; object: AstExpr; prop: string; loc: SrcLoc }
  | { kind: 'index'; target: AstExpr; index: AstExpr; loc: SrcLoc }
  | { kind: 'unary'; op: '-' | '+' | 'not'; expr: AstExpr; loc: SrcLoc }
  | { kind: 'binary'; op: string; left: AstExpr; right: AstExpr; loc: SrcLoc }
  | { kind: 'ternary'; cond: AstExpr; thenExpr: AstExpr; elseExpr: AstExpr; loc: SrcLoc }
  | { kind: 'call'; callee: AstExpr; args: ScriptCallArg[]; callId: number; loc: SrcLoc }
  | { kind: 'tuple'; items: AstExpr[]; loc: SrcLoc }
  | { kind: 'if-expr'; cond: AstExpr; thenBody: AstStmt[]; elseBody: AstStmt[] | null; loc: SrcLoc }
  | { kind: 'switch'; subject: AstExpr | null; arms: AstSwitchArm[]; loc: SrcLoc };

export interface AstFnParam {
  name: string;
  defaultValue: AstExpr | null;
}

export type AstStmt =
  | { kind: 'var-decl'; name: string; persistent: boolean; value: AstExpr; loc: SrcLoc }
  | { kind: 'tuple-decl'; names: string[]; value: AstExpr; loc: SrcLoc }
  | { kind: 'reassign'; name: string; value: AstExpr; loc: SrcLoc }
  | { kind: 'fn-decl'; name: string; params: AstFnParam[]; body: AstStmt[]; loc: SrcLoc }
  | { kind: 'if'; cond: AstExpr; thenBody: AstStmt[]; elseBody: AstStmt[] | null; loc: SrcLoc }
  | { kind: 'for'; iter: string; start: AstExpr; end: AstExpr; step: AstExpr | null; body: AstStmt[]; loc: SrcLoc }
  | { kind: 'expr'; expr: AstExpr; loc: SrcLoc };

export type ScriptHandleKind = 'plot' | 'hline' | 'box' | 'label' | 'line';

export type ScriptRuntimeVal =
  | number
  | boolean
  | string
  | null
  | { readonly __tuple: readonly ScriptRuntimeVal[] }
  | { readonly __array: ScriptRuntimeVal[] }
  | { readonly __handle: string; readonly handleKind: ScriptHandleKind };

export class ScriptFailure extends Error {
  readonly line: number;
  readonly col: number;
  constructor(message: string, line = 1, col = 1) {
    super(message);
    this.line = line;
    this.col = col;
  }
}
