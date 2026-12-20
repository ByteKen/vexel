import { describe, expect, it } from 'vitest';
import { evaluateScript } from '@/lib/script/script-runtime';
import type { Bar } from '@/lib/market/market.types';

function make15mBars(count: number, startSec = 1_700_002_800): Bar[] {
  const aligned = Math.floor(startSec / 3600) * 3600;
  const out: Bar[] = [];
  let price = 3600;
  for (let i = 0; i < count; i += 1) {
    const trend = Math.floor(i / 48) % 2 === 0 ? 1.4 : -1.1;
    const wave = Math.sin(i * 0.45) * 7 + (i % 13 === 0 ? 9 : i % 11 === 0 ? -8 : 0);
    const open = Number(price.toFixed(2));
    const close = Number((open + trend + wave * 0.35).toFixed(2));
    const high = Number((Math.max(open, close) + 3.2).toFixed(2));
    const low = Number((Math.min(open, close) - 3.2).toFixed(2));
    out.push({ time: aligned + i * 900, open, high, low, close, volume: 120 + (i % 10) * 15 });
    price = close;
  }
  return out;
}

const OPTS_15M = { symbol: 'GOLD', timeframe: '15m' as const, mintick: 0.01 };

describe('Pine Script v5 arrays, drawing objects, and HTF request.security', () => {
  it('supports array<T>, T[], array.new<T>(), method syntax, and helpful error for invalid array.box', () => {
    const bars = make15mBars(12);
    const bad = evaluateScript('indicator("Bad")\nvar array.box obs = array.new_box()\n', bars, OPTS_15M);
    expect(bad.ok).toBe(false);
    expect(bad.error?.message).toContain("use 'array<box>'");

    const code = `//@version=5
indicator("Array & Methods", overlay=true)
var array<float> vals = array.new<float>(0)
var box[] boxes = array.new_box()
vals.push(close)
if vals.size() > 3
    vals.shift()
if bar_index == 2 or bar_index == 6
    b = box.new(bar_index, high, bar_index + 5, low, bgcolor=color.new(color.blue, 85), text="OB")
    boxes.push(b)
if bar_index == 8 and boxes.size() > 1
    boxes.get(0).set_right(bar_index + 10)
    old = boxes.remove(1)
    old.delete()
plot(vals.avg(), "Avg3")
`;
    const res = evaluateScript(code, bars, OPTS_15M);
    expect(res.error).toBeNull();
    expect(res.ok).toBe(true);
    expect(res.boxes).toHaveLength(1);
    expect(res.boxes?.[0].left).toBe(2);
    expect(res.boxes?.[0].right).toBe(18);
    expect(res.boxes?.[0].text).toBe('OB');
    const lastAvg = res.plots[0].points[bars.length - 1].value;
    const expected = (bars[9].close + bars[10].close + bars[11].close) / 3;
    expect(lastAvg).toBeCloseTo(expected, 5);
  });

  it('evaluates line.*, label.*, and plotshape offset with accurate barIndex and timestamp shift', () => {
    const bars = make15mBars(25);
    const code = `//@version=5
indicator("Lines Labels Offset", overlay=true)
var line trendLn = na
if bar_index == 5
    trendLn := line.new(bar_index, low, bar_index + 10, low + 10, extend=extend.right, color=color.green, width=2)
if bar_index == 12
    label.new(bar_index, high, text="SHORT\\nBOS", yloc=yloc.abovebar, color=color.red, style=label.style_label_down, textcolor=color.white)
midPrice = not na(trendLn) ? line.get_price(trendLn, 10) : na
plot(midPrice, "LineMid")
plotshape(bar_index == 10, title="Shifted", style=shape.xcross, location=location.abovebar, offset=-3)
`;
    const res = evaluateScript(code, bars, OPTS_15M);
    expect(res.error).toBeNull();
    expect(res.ok).toBe(true);
    expect(res.lines).toHaveLength(1);
    expect(res.lines?.[0].extend).toBe('right');
    expect(res.plots[0].points[10].value).toBeCloseTo(bars[5].low + 5, 4);
    expect(res.labels).toHaveLength(1);
    expect(res.labels?.[0].text).toBe('SHORT\nBOS');
    expect(res.labels?.[0].yloc).toBe('abovebar');
    expect(res.shapes[0].points).toHaveLength(1);
    expect(res.shapes[0].points[0].barIndex).toBe(7);
    expect(res.shapes[0].points[0].time).toBe(bars[7].time);
  });

  it('resamples 15m bars to 1H in request.security without repainting closed HTF values', () => {
    const bars: Bar[] = [];
    const base = 1_700_002_800 - (1_700_002_800 % 3600); // exact top of hour
    // 3 full hours = 12 x 15m bars; hour 0 closes at 110, hour 1 closes at 220, hour 2 closes at 330
    const hourCloses = [101, 104, 107, 110, 205, 210, 215, 220, 305, 315, 325, 330];
    hourCloses.forEach((c, i) => {
      bars.push({ time: base + i * 900, open: c - 1, high: c + 2, low: c - 2, close: c, volume: 50 });
    });

    const code = `//@version=5
indicator("HTF Check", overlay=true)
htfNonRepaint = request.security(syminfo.tickerid, "60", close[1], lookahead=barmerge.lookahead_on)
htfClosed = request.security(syminfo.tickerid, "60", close, lookahead=barmerge.lookahead_off)
[htfC, htfSma] = request.security(syminfo.tickerid, "60", [close[1], ta.sma(close, 2)[1]], lookahead=1)
plot(htfNonRepaint, "NR")
plot(htfClosed, "Closed")
plot(htfSma, "Sma2")
`;
    const res = evaluateScript(code, bars, OPTS_15M);
    expect(res.error).toBeNull();
    expect(res.ok).toBe(true);
    // Hour 0 (bars 0..3): no previous closed 1H bar -> null
    // Hour 1 (bars 4..7): previous closed 1H bar closed at 110 (uniform across all 4 LTF bars, zero future leak!)
    // Hour 2 (bars 8..11): previous closed 1H bar closed at 220
    expect(res.plots[0].points.map((p) => p.value)).toEqual([
      null, null, null, null,
      110, 110, 110, 110,
      220, 220, 220, 220,
    ]);
    // lookahead_off: reveals hour 0 close (110) starting on bar 3 (close of hour 0), hour 1 (220) on bar 7
    expect(res.plots[1].points.map((p) => p.value)).toEqual([
      null, null, null, 110,
      110, 110, 110, 220,
      220, 220, 220, 220,
    ]);
    // SMA(2)[1] on hour 2 = avg(110, 220) = 165
    expect(res.plots[2].points[8].value).toBe(165);
  });

  it('executes the fixed SMC Structure 15m + 1H Bias (GOLD) indicator end-to-end', () => {
    const bars = make15mBars(240);
    const smcCode = `//@version=5
indicator("SMC Structure 15m + 1H Bias (GOLD)", shorttitle="SMC 15m+1H", overlay=true, max_boxes_count=500, max_labels_count=500)
swingLen = input.int(3, "Swing Length", minval=2, maxval=10, group="Structure")
atrLen = input.int(14, "ATR Length", minval=5, maxval=50, group="Structure")
minBreakATR = input.float(0.0, "Min Break (x ATR)", minval=0.0, step=0.05, group="Structure")
htfTF = input.timeframe("60", "HTF Timeframe", group="HTF Bias")
htfFastLen = input.int(5, "HTF Fast EMA", minval=2, maxval=100, group="HTF Bias")
htfSlowLen = input.int(12, "HTF Slow EMA", minval=5, maxval=200, group="HTF Bias")
requireHTF = input.bool(true, "Require HTF Alignment", group="HTF Bias")
showBiasBg = input.bool(true, "Show HTF Bias Background", group="HTF Bias")
showOB = input.bool(true, "Show Order Blocks", group="FVG & Order Blocks")
maxBoxes = input.int(5, "Max FVG / OB Boxes", minval=1, maxval=10, group="FVG & Order Blocks")
requireConfirmed = input.bool(true, "Signals on Confirmed Bars Only", group="Signals")
htfClose = request.security(syminfo.tickerid, htfTF, close[1], lookahead=barmerge.lookahead_on)
htfEmaFast = request.security(syminfo.tickerid, htfTF, ta.ema(close, htfFastLen)[1], lookahead=barmerge.lookahead_on)
htfEmaSlow = request.security(syminfo.tickerid, htfTF, ta.ema(close, htfSlowLen)[1], lookahead=barmerge.lookahead_on)
int htfBias = 0
if not na(htfClose) and not na(htfEmaFast) and not na(htfEmaSlow)
    if htfClose > htfEmaFast and htfEmaFast > htfEmaSlow
        htfBias := 1
    else if htfClose < htfEmaFast and htfEmaFast < htfEmaSlow
        htfBias := -1
float ph = ta.pivothigh(high, swingLen, swingLen)
float pl = ta.pivotlow(low, swingLen, swingLen)
var float lastSwingHigh = na
var bool swingHighUsed = false
var float lastSwingLow = na
var bool swingLowUsed = false
var int structureTrend = 0
if not na(ph)
    lastSwingHigh := ph
    swingHighUsed := false
if not na(pl)
    lastSwingLow := pl
    swingLowUsed := false
float atr = ta.atr(atrLen)
bool bullBreak = false
bool bearBreak = false
bool bullCHoCH = false
bool bearCHoCH = false
if bar_index > 0 and not na(lastSwingHigh) and not swingHighUsed and close > lastSwingHigh and close[1] <= lastSwingHigh and (close - lastSwingHigh) >= minBreakATR * atr
    bullBreak := true
    bullCHoCH := structureTrend == -1
    swingHighUsed := true
    structureTrend := 1
if bar_index > 0 and not na(lastSwingLow) and not swingLowUsed and close < lastSwingLow and close[1] >= lastSwingLow and (lastSwingLow - close) >= minBreakATR * atr
    bearBreak := true
    bearCHoCH := structureTrend == 1
    swingLowUsed := true
    structureTrend := -1
var float lastDownHigh = na
var float lastDownLow = na
var int lastDownBar = na
var float lastUpHigh = na
var float lastUpLow = na
var int lastUpBar = na
var array<box> bullOBs = array.new_box()
var array<box> bearOBs = array.new_box()
if bullBreak and showOB and not na(lastDownLow) and not na(lastDownBar) and lastDownBar < bar_index
    if array.size(bullOBs) >= maxBoxes
        box.delete(array.remove(bullOBs, 0))
    ob = box.new(lastDownBar, lastDownHigh, bar_index + 20, lastDownLow, xloc=xloc.bar_index, bgcolor=color.new(color.blue, 85), border_color=color.new(color.blue, 40), border_width=1, text="Bull OB")
    array.push(bullOBs, ob)
if bearBreak and showOB and not na(lastUpHigh) and not na(lastUpBar) and lastUpBar < bar_index
    if array.size(bearOBs) >= maxBoxes
        box.delete(array.remove(bearOBs, 0))
    ob = box.new(lastUpBar, lastUpHigh, bar_index + 20, lastUpLow, xloc=xloc.bar_index, bgcolor=color.new(color.red, 85), border_color=color.new(color.red, 40), border_width=1, text="Bear OB")
    array.push(bearOBs, ob)
if close < open
    lastDownHigh := high
    lastDownLow := low
    lastDownBar := bar_index
if close > open
    lastUpHigh := high
    lastUpLow := low
    lastUpBar := bar_index
if array.size(bullOBs) > 0
    for i = array.size(bullOBs) - 1 to 0
        ob = array.get(bullOBs, i)
        if close < box.get_bottom(ob)
            box.delete(array.remove(bullOBs, i))
if array.size(bearOBs) > 0
    for i = array.size(bearOBs) - 1 to 0
        ob = array.get(bearOBs, i)
        if close > box.get_top(ob)
            box.delete(array.remove(bearOBs, i))
bool longSignal = bullBreak and (not requireHTF or htfBias == 1) and (not requireConfirmed or barstate.isconfirmed)
bool shortSignal = bearBreak and (not requireHTF or htfBias == -1) and (not requireConfirmed or barstate.isconfirmed)
plotshape(longSignal, title="Long Signal", style=shape.triangleup, location=location.belowbar, color=color.new(color.green, 0), size=size.small)
plotshape(shortSignal, title="Short Signal", style=shape.triangledown, location=location.abovebar, color=color.new(color.red, 0), size=size.small)
plotshape(ph, title="Swing High", style=shape.xcross, location=location.abovebar, color=color.new(color.blue, 0), size=size.tiny, offset=-swingLen)
plotshape(pl, title="Swing Low", style=shape.xcross, location=location.belowbar, color=color.new(color.orange, 0), size=size.tiny, offset=-swingLen)
if longSignal
    label.new(bar_index, low, text="LONG\\n" + (bullCHoCH ? "CHoCH" : "BOS"), xloc=xloc.bar_index, yloc=yloc.belowbar, color=color.new(color.green, 0), textcolor=color.white, style=label.style_label_up, size=size.small)
if shortSignal
    label.new(bar_index, high, text="SHORT\\n" + (bearCHoCH ? "CHoCH" : "BOS"), xloc=xloc.bar_index, yloc=yloc.abovebar, color=color.new(color.red, 0), textcolor=color.white, style=label.style_label_down, size=size.small)
bgcolor((htfBias == 1 and showBiasBg) ? color.new(color.green, 93) : (htfBias == -1 and showBiasBg) ? color.new(color.red, 93) : na, title="1H Bias Background")
if longSignal
    alert("GOLD 15m LONG", alert.freq_once_per_bar_close)
if shortSignal
    alert("GOLD 15m SHORT", alert.freq_once_per_bar_close)
`;
    const res = evaluateScript(smcCode, bars, OPTS_15M);
    expect(res.error).toBeNull();
    expect(res.ok).toBe(true);
    expect(res.overlay).toBe(true);
    expect(res.shortTitle).toBe('SMC 15m+1H');
    expect(res.bgColors.some((c) => c !== null)).toBe(true);
    expect((res.boxes?.length ?? 0)).toBeGreaterThan(0);
    expect((res.labels?.length ?? 0)).toBeGreaterThan(0);
    expect(res.shapes.some((s) => s.points.length > 0)).toBe(true);
  });
});
