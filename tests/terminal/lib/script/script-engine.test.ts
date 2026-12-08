import { describe, expect, it } from 'vitest';
import { colorFromGradient, colorNew, colorRgb } from '@/lib/script/script-colors';
import { evaluateScript } from '@/lib/script/script-runtime';
import { highlightScriptLine, SCRIPT_TEMPLATES } from '@/lib/script/script-templates';
import type { Bar } from '@/lib/market/market.types';

function makeBars(count: number, base = 2000): Bar[] {
  const out: Bar[] = [];
  const start = 1_700_000_000;
  let price = base;
  for (let i = 0; i < count; i += 1) {
    const wave = Math.sin(i * 0.28) * 6 + (i % 7 === 0 ? 4 : -0.6);
    const open = price;
    const close = Number((open + wave).toFixed(2));
    const high = Number((Math.max(open, close) + 2.5).toFixed(2));
    const low = Number((Math.min(open, close) - 2.5).toFixed(2));
    out.push({ time: start + i * 300, open, high, low, close, volume: 100 + (i % 15) * 20 });
    price = close;
  }
  return out;
}

const OPTS = { symbol: 'XAUUSD', timeframe: '5m' as const, mintick: 0.01 };

describe('Vexel clean-room Script engine', () => {
  it('computes exact ta.sma, ta.ema, history indexing close[1], and nz()', () => {
    const bars: Bar[] = [10, 20, 30, 40, 50].map((c, i) => ({
      time: 1000 + i * 60, open: c, high: c + 1, low: c - 1, close: c, volume: 10,
    }));
    const code = `//@version=5
indicator("Math Check", overlay=true)
s = ta.sma(close, 3)
e = ta.ema(close, 3)
d = close - nz(close[1], close)
plot(s, "SMA")
plot(e, "EMA")
plot(d, "Diff")
`;
    const res = evaluateScript(code, bars, OPTS);
    expect(res.ok).toBe(true);
    expect(res.title).toBe('Math Check');
    expect(res.overlay).toBe(true);
    expect(res.plots[0].points.map((p) => p.value)).toEqual([null, null, 20, 30, 40]);
    expect(res.plots[1].points.map((p) => p.value)).toEqual([null, null, 20, 30, 40]);
    expect(res.plots[2].points.map((p) => p.value)).toEqual([0, 10, 10, 10, 10]);
  });

  it('preserves persistent var state, := reassignment, if/else blocks, for loops, and user functions', () => {
    const bars = makeBars(12, 100);
    const code = `
indicator("Control Flow", overlay=false)
var int count = 0
if close >= open
    count += 1
else
    count := count
doubleMa(src, len = 3) =>
    a = ta.sma(src, len)
    a * 2
sum3 = 0.0
for i = 0 to 2
    sum3 += nz(close[i], 0)
plot(count, "UpBars")
plot(doubleMa(close, 3), "DoubleSMA")
plot(doubleMa(high, 2), "DoubleHigh")
plot(sum3, "Sum3")
`;
    const res = evaluateScript(code, bars, OPTS);
    expect(res.ok).toBe(true);
    const expectedUps = bars.filter((b) => b.close >= b.open).length;
    expect(res.plots[0].points[bars.length - 1].value).toBe(expectedUps);
    expect(res.plots[1].points[2].value).toBeCloseTo(((bars[0].close + bars[1].close + bars[2].close) / 3) * 2, 6);
    expect(res.plots[2].points[1].value).toBeCloseTo(((bars[0].high + bars[1].high) / 2) * 2, 6);
    expect(res.plots[3].points[2].value).toBeCloseTo(bars[0].close + bars[1].close + bars[2].close, 6);
  });

  it('registers input.* definitions and applies user input overrides', () => {
    const bars = makeBars(30);
    const code = `
indicator("Inputs", overlay=true)
len = input.int(5, "Len", minval=1, maxval=50)
src = input.source(close, "Source")
col = input.color(#ffffff, "Line Color")
plot(ta.sma(src, len), "MA", color=col)
`;
    const base = evaluateScript(code, bars, OPTS);
    expect(base.ok).toBe(true);
    expect(base.inputs.map((i) => [i.title, i.kind, i.value])).toEqual([
      ['Len', 'int', 5],
      ['Source', 'source', 'close'],
      ['Line Color', 'color', '#ffffff'],
    ]);
    const over = evaluateScript(code, bars, { ...OPTS, inputOverrides: { Len: 10, Source: 'high', 'Line Color': '#089981' } });
    expect(over.ok).toBe(true);
    expect(over.plots[0].points[4].value).toBeNull();
    expect(over.plots[0].points[9].value).not.toBeNull();
    expect(over.plots[0].color).toBe('#089981');
  });

  it('compiles and runs every built-in starter template cleanly on 120 bars', () => {
    const bars = makeBars(120);
    for (const tpl of SCRIPT_TEMPLATES) {
      const res = evaluateScript(tpl.code, bars, OPTS);
      expect(res.ok, `${tpl.name}: ${res.error?.message}`).toBe(true);
      expect(res.overlay).toBe(tpl.overlay);
      expect(res.plots.length).toBeGreaterThan(0);
    }
  });

  it('simulates strategy.* scripts as strictly read-only visual signal markers', () => {
    const bars = makeBars(80, 2000);
    const code = `//@version=6
strategy("Moving average crossover", overlay=true, initial_capital=50000, commission_type=strategy.commission.percent)
length = input(9, "Length")
confirmBars = input(1, "Confirm bars")
price = close
ma = ta.sma(price, length)
bcond = price > ma
bcount = 0
bcount := bcond ? nz(bcount[1]) + 1 : 0
if (bcount == confirmBars)
    strategy.entry("MACrossLE", strategy.long, comment="MACrossLE")
scond = price < ma
scount = 0
scount := scond ? nz(scount[1]) + 1 : 0
if (scount == confirmBars)
    strategy.entry("MACrossSE", strategy.short, comment="MACrossSE")
plot(strategy.equity, title="equity", color=color.red, linewidth=2, style=plot.style_areabr)
`;
    const res = evaluateScript(code, bars, OPTS);
    expect(res.ok, res.error?.message).toBe(true);
    expect(res.isStrategy).toBe(true);
    expect(res.overlay).toBe(true);
    expect(res.signalCount).toBeGreaterThan(2);
    const labels = res.shapes.flatMap((s) => s.points.map((p) => p.text));
    expect(labels).toContain('MACrossLE');
    expect(labels).toContain('MACrossSE');
    expect(res.plots[0].points[0].value).toBe(50000);
    expect(res.plots[0].points[bars.length - 1].value).not.toBeNull();
  });

  it('evaluates read-only strategy.exit SL/TP brackets and strategy.close markers', () => {
    const bars: Bar[] = [
      { time: 1000, open: 100, high: 101, low: 99, close: 100, volume: 10 },
      { time: 1060, open: 100, high: 112, low: 99.5, close: 110, volume: 10 },
      { time: 1120, open: 110, high: 111, low: 109, close: 110, volume: 10 },
      { time: 1180, open: 110, high: 110, low: 105, close: 106, volume: 10 },
    ];
    const code = `
strategy("Bracket Sim", overlay=true)
if bar_index == 0
    strategy.entry("L1", strategy.long)
    strategy.exit("TP1", from_entry="L1", limit=110, stop=95, comment="HitTP")
if bar_index == 2
    strategy.entry("S1", strategy.short)
if bar_index == 3
    strategy.close("S1", "")
plot(strategy.netprofit, "Net")
`;
    const res = evaluateScript(code, bars, OPTS);
    expect(res.ok, res.error?.message).toBe(true);
    expect(res.isStrategy).toBe(true);
    const labels = res.shapes.flatMap((s) => s.points.map((p) => p.text));
    expect(labels).toEqual(expect.arrayContaining(['L1', 'HitTP', 'S1']));
    expect(res.plots[0].points[1].value).toBeCloseTo(10, 6);
    expect(res.plots[0].points[3].value).toBeCloseTo(14, 6);
  });

  it('guards against runaway loops, deep recursion, and reports line numbers on syntax errors', () => {
    const loopRes = evaluateScript('indicator("Loop")\nfor i = 0 to 100000\n    x = i', makeBars(2), OPTS);
    expect(loopRes.ok).toBe(false);
    expect(loopRes.error?.message).toMatch(/exceeded/i);

    const recRes = evaluateScript('f(x) => f(x + 1)\nf(0)', makeBars(2), OPTS);
    expect(recRes.ok).toBe(false);
    expect(recRes.error?.message).toMatch(/call depth/i);

    const synRes = evaluateScript('a = 1\nb = (1 + 2', makeBars(2), OPTS);
    expect(synRes.ok).toBe(false);
    expect(synRes.error?.line).toBe(2);
  });

  it('runs the TradingView EMA script with switch arms, input(close), display bitmasks, and trailing commas', () => {
    const bars = makeBars(45, 2000);
    const code = `//@version=6
indicator(title="Moving Average Exponential", shorttitle="EMA", overlay=true, timeframe="", timeframe_gaps=true)
len = input.int(9, minval=1, title="Length")
src = input(close, title="Source")
offset = input.int(title="Offset", defval=0, minval=-500, maxval=500, display = display.data_window)
out = ta.ema(src, len)
plot(out, title="EMA", color=color.blue, offset=offset)
GRP = "Smoothing"
maTypeInput = input.string("None", "Type", options = ["None", "SMA", "SMA + Bollinger Bands", "EMA", "SMMA (RMA)", "WMA", "VWMA",], group = GRP)
var isBB = maTypeInput == "SMA + Bollinger Bands"
maLengthInput = input.int(14, "Length", group = GRP, display = display.all - display.status_line)
bbMultInput = input.float(2.0, "BB StdDev", minval = 0.001, maxval = 50, step = 0.5, group = GRP)
var enableMA = maTypeInput != "None"
ma(source, length, MAtype) =>
    switch MAtype
        "SMA"                   => ta.sma(source, length)
        "SMA + Bollinger Bands" => ta.sma(source, length)
        "EMA"                   => ta.ema(source, length)
        "SMMA (RMA)"            => ta.rma(source, length)
        "WMA"                   => ta.wma(source, length)
        "VWMA"                  => ta.vwma(source, length)
        => na
smoothingMA = enableMA ? ma(out, maLengthInput, maTypeInput) : na
smoothingStDev = isBB ? ta.stdev(out, maLengthInput) * bbMultInput : na
plot(smoothingMA, "EMA-based MA", color=color.yellow, display = enableMA ? display.all : display.none)
bbUpper = plot(smoothingMA + smoothingStDev, title = "Upper BB", color=color.green, display = isBB ? display.all : display.none)
bbLower = plot(smoothingMA - smoothingStDev, title = "Lower BB", color=color.green, display = isBB ? display.all : display.none)
fill(bbUpper, bbLower, color = isBB ? color.new(color.green, 90) : na, display = isBB ? display.all : display.none)
mode = switch
    close > out => 1
    => -1
plot(mode, "Mode", display = display.data_window)
`;
    const base = evaluateScript(code, bars, OPTS);
    expect(base.ok, base.error?.message).toBe(true);
    expect(base.inputs.find((i) => i.title === 'Source')?.kind).toBe('source');
    expect(base.plots[0].visible).toBe(true);
    expect(base.plots[0].points[bars.length - 1].value).not.toBe(bars[0].close);
    expect(base.plots[1].visible).toBe(false);
    expect(base.plots[4].visible).toBe(false);
    expect([1, -1]).toContain(base.plots[4].points[bars.length - 1].value);

    const withBb = evaluateScript(code, bars, { ...OPTS, inputOverrides: { Type: 'SMA + Bollinger Bands' } });
    expect(withBb.ok, withBb.error?.message).toBe(true);
    expect(withBb.plots[1].visible).toBe(true);
    expect(withBb.plots[2].visible).toBe(true);
    expect(withBb.plots[2].points[bars.length - 1].value).toBeGreaterThan(withBb.plots[3].points[bars.length - 1].value as number);
    expect(withBb.fills[0].colors[bars.length - 1]).not.toBeNull();
  });

  it('formats colors and syntax highlights lines accurately', () => {
    expect(colorNew('#2962ff', 80)).toBe('rgba(41, 98, 255, 0.2)');
    expect(colorRgb(8, 153, 129, 0)).toBe('#089981');
    expect(colorFromGradient(50, 0, 100, '#000000', '#ffffff')).toBe('#808080');
    const spans = highlightScriptLine('fast = ta.ema(close, 9) // comment');
    expect(spans.map((s) => s.text).join('')).toBe('fast = ta.ema(close, 9) // comment');
    expect(spans[spans.length - 1].cls).toContain('italic');
  });
});
