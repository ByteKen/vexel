/** Clean-room original starter indicator templates & syntax highlighting helpers. */

export interface ScriptTemplate {
  id: string;
  name: string;
  overlay: boolean;
  summary: string;
  code: string;
}

export const SCRIPT_TEMPLATES: readonly ScriptTemplate[] = [
  {
    id: 'ema-cross-cloud',
    name: 'EMA Cross & Cloud',
    overlay: true,
    summary: 'Fast/slow EMA with shaded trend cloud and cross markers',
    code: `//@version=5
indicator("EMA Cross & Cloud", shorttitle="EMA Cloud", overlay=true)

fastLen = input.int(9, "Fast Length", minval=1, maxval=200)
slowLen = input.int(21, "Slow Length", minval=2, maxval=400)
src     = input.source(close, "Source")
bullCol = input.color(#089981, "Bull Color")
bearCol = input.color(#f23645, "Bear Color")

fast = ta.ema(src, fastLen)
slow = ta.ema(src, slowLen)
isBull = fast >= slow

pFast = plot(fast, "Fast EMA", color=bullCol, linewidth=2)
pSlow = plot(slow, "Slow EMA", color=bearCol, linewidth=2)
fill(pFast, pSlow, color=color.new(isBull ? bullCol : bearCol, 86), title="Cloud")

plotshape(ta.crossover(fast, slow), "Bull Cross", style=shape.triangleup, location=location.belowbar, color=bullCol, size=size.small)
plotshape(ta.crossunder(fast, slow), "Bear Cross", style=shape.triangledown, location=location.abovebar, color=bearCol, size=size.small)
`,
  },
  {
    id: 'bollinger-bands',
    name: 'Bollinger Bands',
    overlay: true,
    summary: 'SMA basis with standard-deviation upper/lower envelope',
    code: `//@version=5
indicator("Bollinger Bands", shorttitle="BB", overlay=true)

len  = input.int(20, "Length", minval=2, maxval=200)
mult = input.float(2.0, "Multiplier", minval=0.5, maxval=5.0, step=0.1)
src  = input.source(close, "Source")

[basis, upper, lower] = ta.bb(src, len, mult)

plot(basis, "Basis", color=#9a9a9a, linewidth=1)
pUp = plot(upper, "Upper", color=#2962ff, linewidth=1)
pLo = plot(lower, "Lower", color=#2962ff, linewidth=1)
fill(pUp, pLo, color=color.new(#2962ff, 90), title="Band Fill")
`,
  },
  {
    id: 'supertrend',
    name: 'Supertrend',
    overlay: true,
    summary: 'ATR trailing regime line with direction flip markers',
    code: `//@version=5
indicator("Supertrend", shorttitle="ST", overlay=true)

atrLen = input.int(10, "ATR Period", minval=1, maxval=100)
factor = input.float(3.0, "Factor", minval=0.5, maxval=10.0, step=0.1)
paintBars = input.bool(false, "Color Candles")

[st, dir] = ta.supertrend(factor, atrLen)
upTrend = dir < 0

plot(upTrend ? st : na, "Up", color=#089981, linewidth=2, style=plot.style_linebr)
plot(not upTrend ? st : na, "Down", color=#f23645, linewidth=2, style=plot.style_linebr)

flipUp = dir < 0 and dir[1] > 0
flipDn = dir > 0 and dir[1] < 0
plotshape(flipUp, "Buy", style=shape.labelup, location=location.belowbar, color=#089981, text="UP", size=size.small)
plotshape(flipDn, "Sell", style=shape.labeldown, location=location.abovebar, color=#f23645, text="DN", size=size.small)
barcolor(paintBars ? (upTrend ? #089981 : #f23645) : na)
`,
  },
  {
    id: 'rsi-oscillator',
    name: 'RSI Oscillator',
    overlay: false,
    summary: 'Wilder RSI sub-pane with 30/70 shaded zone & extreme tint',
    code: `//@version=5
indicator("RSI Oscillator", shorttitle="RSI", overlay=false)

len = input.int(14, "RSI Length", minval=2, maxval=100)
ob  = input.int(70, "Overbought", minval=50, maxval=95)
os  = input.int(30, "Oversold", minval=5, maxval=50)
src = input.source(close, "Source")

r = ta.rsi(src, len)
plot(r, "RSI", color=#d4d4d8, linewidth=2)
plot(ta.sma(r, 14), "RSI MA", color=#f59e0b, linewidth=1)

hOb = hline(ob, "OB", color=#52525b, linestyle=hline.style_dashed)
hline(50, "Mid", color=#3f3f46, linestyle=hline.style_dotted)
hOs = hline(os, "OS", color=#52525b, linestyle=hline.style_dashed)
fill(hOb, hOs, color=color.new(#ffffff, 94), title="Mid Band")

bgcolor(r > ob ? color.new(#f23645, 90) : r < os ? color.new(#089981, 90) : na)
`,
  },
  {
    id: 'macd-histogram',
    name: 'MACD',
    overlay: false,
    summary: 'MACD line, signal line, and momentum-shaded histogram',
    code: `//@version=5
indicator("MACD", shorttitle="MACD", overlay=false)

fast = input.int(12, "Fast", minval=2, maxval=100)
slow = input.int(26, "Slow", minval=3, maxval=200)
sig  = input.int(9, "Signal", minval=1, maxval=50)

[macdLine, signalLine, hist] = ta.macd(close, fast, slow, sig)
hCol = hist >= 0 ? (hist >= hist[1] ? #089981 : #0d5c4e) : (hist <= hist[1] ? #f23645 : #6e2128)

plot(hist, "Histogram", color=hCol, style=plot.style_histogram, linewidth=2)
plot(macdLine, "MACD", color=#2962ff, linewidth=1)
plot(signalLine, "Signal", color=#ff9800, linewidth=1)
hline(0, "Zero", color=#3f3f46, linestyle=hline.style_dotted)
`,
  },
  {
    id: 'atr-channels',
    name: 'ATR Volatility Envelope',
    overlay: true,
    summary: 'EMA midline framed by ATR multiples for stop/target sizing',
    code: `//@version=5
indicator("ATR Envelope", shorttitle="ATR Env", overlay=true)

emaLen = input.int(20, "Center EMA", minval=2, maxval=200)
atrLen = input.int(14, "ATR Length", minval=1, maxval=100)
mult   = input.float(1.5, "ATR Mult", minval=0.5, maxval=5.0, step=0.25)

mid = ta.ema(close, emaLen)
band = ta.atr(atrLen) * mult

plot(mid, "Mid", color=#e4e4e7, linewidth=1)
pHi = plot(mid + band, "Upper ATR", color=#71717a, linewidth=1)
pLo = plot(mid - band, "Lower ATR", color=#71717a, linewidth=1)
fill(pHi, pLo, color=color.new(#a1a1aa, 92), title="ATR Zone")
`,
  },
  {
    id: 'ema-cross-strategy',
    name: 'EMA Cross Strategy',
    overlay: true,
    summary: 'Backtestable EMA crossover strategy with ATR stop-loss and take-profit brackets',
    code: `//@version=5
strategy("EMA Cross Strategy", shorttitle="EMA Strat", overlay=true, initial_capital=10000, default_qty_value=0.1)

fastLen = input.int(9, "Fast EMA", minval=2, maxval=100)
slowLen = input.int(21, "Slow EMA", minval=5, maxval=300)
atrLen  = input.int(14, "ATR Length", minval=2, maxval=100)
slMult  = input.float(1.5, "SL ATR Mult", minval=0.5, maxval=6.0, step=0.25)
tpMult  = input.float(3.0, "TP ATR Mult", minval=0.5, maxval=10.0, step=0.25)

fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)
atr  = ta.atr(atrLen)

plot(fast, "Fast EMA", color=#089981, linewidth=2)
plot(slow, "Slow EMA", color=#f23645, linewidth=2)

if ta.crossover(fast, slow)
    strategy.entry("Long", strategy.long)
    strategy.exit("Long Bracket", from_entry="Long", stop=close - atr * slMult, limit=close + atr * tpMult, comment="L-Exit")

if ta.crossunder(fast, slow)
    strategy.entry("Short", strategy.short)
    strategy.exit("Short Bracket", from_entry="Short", stop=close + atr * slMult, limit=close - atr * tpMult, comment="S-Exit")
`,
  },
];

export const BLANK_SCRIPT_CODE = `//@version=5
indicator("My Script", overlay=true)

len = input.int(20, "Length", minval=1, maxval=500)
ma = ta.sma(close, len)
plot(ma, "SMA", color=#ffffff, linewidth=2)
`;

export const SCRIPT_REF_GROUPS: ReadonlyArray<{ heading: string; items: string }> = [
  { heading: 'Declaration', items: 'indicator(title, shorttitle, overlay) · study(...)' },
  { heading: 'Inputs', items: 'input.int · input.float · input.bool · input.string · input.source · input.color' },
  { heading: 'Outputs', items: 'plot · hline · fill · plotshape · plotchar · bgcolor · barcolor' },
  { heading: 'Series', items: 'open · high · low · close · volume · time · hl2 · hlc3 · ohlc4 · bar_index · close[1]' },
  { heading: 'Indicators (ta.*)', items: 'sma · ema · rma · wma · vwma · hma · rsi · macd · bb · bbw · kc · atr · tr · vwap · stoch · cci · mfi · obv · mom · roc · change · supertrend · dmi · sar · pivothigh · pivotlow · highest · lowest · stdev · linreg · crossover · crossunder · rising · falling · barssince · valuewhen' },
  { heading: 'Math / Color / Control', items: 'math.* · color.new · color.rgb · color.from_gradient · str.tostring · nz · na · fixnan · var · := · if/else · for · fn(x) =>' },
];

export interface HighlightSpan {
  text: string;
  cls: string;
}

const TOKEN_RE = /(\/\/.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|#[0-9a-fA-F]{3,8}\b|\b(?:if|else|switch|for|to|by|var|varip|and|or|not|true|false|na|int|float|bool|string|series|simple|const)\b|\b(?:indicator|study|strategy|plot|hline|fill|plotshape|plotchar|bgcolor|barcolor|nz|fixnan|input|ta|math|color|str|shape|location|size|syminfo|timeframe|barstate|display)\b|\b\d+(?:\.\d+)?\b|:=|=>|==|!=|<=|>=)/;

export function highlightScriptLine(line: string): HighlightSpan[] {
  if (!line) return [{ text: '', cls: '' }];
  const out: HighlightSpan[] = [];
  let rest = line;
  while (rest.length > 0) {
    const m = TOKEN_RE.exec(rest);
    if (!m || m.index === undefined) { out.push({ text: rest, cls: 'text-[#d4d4d8]' }); break; }
    if (m.index > 0) out.push({ text: rest.slice(0, m.index), cls: 'text-[#d4d4d8]' });
    const tok = m[0];
    let cls = 'text-[#d4d4d8]';
    if (tok.startsWith('//')) cls = 'text-[#5c6370] italic';
    else if (tok.startsWith('"') || tok.startsWith("'")) cls = 'text-[#98c379]';
    else if (tok.startsWith('#')) cls = 'text-[#e5c07b]';
    else if (/^\d/.test(tok)) cls = 'text-[#d19a66]';
    else if (tok === ':=' || tok === '=>' || tok === '==' || tok === '!=' || tok === '<=' || tok === '>=') cls = 'text-[#56b6c2]';
    else if (/^(if|else|switch|for|to|by|var|varip|and|or|not|true|false|na|int|float|bool|string|series|simple|const)$/.test(tok)) cls = 'text-[#c678dd]';
    else cls = 'text-[#61afef]';
    out.push({ text: tok, cls });
    rest = rest.slice(m.index + tok.length);
  }
  return out;
}
