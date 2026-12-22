import { exportDataUrlFile } from '@/lib/desktop-export';
import { formatTradeTimestamp } from './performance-calendar-utils';
import type { JournalEntry, JournalOutcome } from '@/lib/drawings/drawing.types';

export const JOURNAL_TAG_PRESETS = [
  'OB Retest',
  'FVG Fill',
  'BOS Sweep',
  'Liquidity Grab',
  'Breakout',
  'Reversal',
  'Range',
] as const;

export const JOURNAL_GRADES: readonly JournalEntry['grade'][] = ['A+', 'A', 'B', 'C'];
export const JOURNAL_BIASES: readonly JournalEntry['bias'][] = ['BULLISH', 'BEARISH', 'NEUTRAL'];
export const JOURNAL_OUTCOMES: readonly JournalOutcome[] = ['OPEN', 'WIN', 'LOSS', 'BE', 'MISSED'];

export type JournalFilterMode = 'all' | 'symbol' | 'shots' | 'WIN' | 'LOSS' | 'OPEN';

export function buildJournalFilename(
  entry: Pick<JournalEntry, 'symbol' | 'timeframe' | 'tag' | 'title' | 'createdAtUtc'>,
  kind: 'chart' | 'card',
): string {
  const sym = entry.symbol.replace(/[^A-Za-z0-9_-]/g, '') || 'CHART';
  const tf = entry.timeframe.replace(/[^A-Za-z0-9_-]/g, '') || 'TF';
  const datePart = /^\d{4}-\d{2}-\d{2}/.exec(entry.createdAtUtc)?.[0] ?? new Date().toISOString().slice(0, 10);
  const rawSlug = (entry.title?.trim() || entry.tag || 'entry')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  return `vexel-${sym}-${tf}-${datePart}${rawSlug ? `-${rawSlug}` : ''}-${kind}.png`;
}

export function filterJournalEntries(
  entries: JournalEntry[],
  opts: { query: string; filter: JournalFilterMode; activeSymbol: string },
): JournalEntry[] {
  const q = opts.query.trim().toLowerCase();
  return entries.filter((item) => {
    const outcome = item.outcome ?? 'OPEN';
    if (opts.filter === 'symbol' && item.symbol !== opts.activeSymbol) return false;
    if (opts.filter === 'shots' && !item.screenshotDataUrl) return false;
    if ((opts.filter === 'WIN' || opts.filter === 'LOSS' || opts.filter === 'OPEN') && outcome !== opts.filter) {
      return false;
    }
    if (!q) return true;
    const hay = `${item.symbol} ${item.timeframe} ${item.title ?? ''} ${item.tag} ${item.grade} ${item.bias} ${outcome} ${item.note}`.toLowerCase();
    return hay.includes(q);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode screenshot image.'));
    img.src = src;
  });
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const result: string[] = [];
  for (const para of text.replace(/\r\n/g, '\n').split('\n')) {
    const trimmed = para.trim();
    if (!trimmed) {
      if (result.length > 0 && result[result.length - 1] !== '') result.push('');
      continue;
    }
    let line = '';
    for (const word of trimmed.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width > maxWidth && line) {
        result.push(line);
        line = word;
        if (result.length >= maxLines) break;
      } else {
        line = candidate;
      }
    }
    if (line && result.length < maxLines) result.push(line);
    if (result.length >= maxLines) break;
  }
  return result.length > 0 ? result : ['No written notes recorded.'];
}

export async function renderJournalCardPng(entry: JournalEntry): Promise<string> {
  const W = 1360;
  const PAD = 32;
  const HEADER_H = 66;
  const FOOTER_H = 38;
  const chartImg = entry.screenshotDataUrl ? await loadImage(entry.screenshotDataUrl).catch(() => null) : null;
  const imgAreaW = W - PAD * 2;
  const imgH = chartImg ? Math.min(720, Math.round((chartImg.height / Math.max(1, chartImg.width)) * imgAreaW)) : 0;

  const probe = document.createElement('canvas').getContext('2d');
  if (!probe) throw new Error('Canvas 2D unavailable.');
  probe.font = '400 16px Inter, system-ui, sans-serif';
  const noteLines = wrapLines(probe, entry.note, imgAreaW - 32, 16);
  const titleText = entry.title?.trim() || `${entry.symbol} · ${entry.tag}`;
  const notesBoxH = 66 + noteLines.length * 24 + 22;
  const H = HEADER_H + (imgH > 0 ? imgH + 20 : 0) + notesBoxH + FOOTER_H + PAD;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  ctx.fillStyle = '#090909';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, W, HEADER_H);
  ctx.strokeStyle = '#222222';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, HEADER_H - 0.5);
  ctx.lineTo(W, HEADER_H - 0.5);
  ctx.stroke();

  ctx.fillStyle = '#f0f0f0';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillText(`Vexel // JOURNAL   ·   ${entry.symbol}   ${entry.timeframe}`, PAD, 39);

  const outcome = entry.outcome ?? 'OPEN';
  const badges: Array<{ label: string; bg: string; fg: string }> = [
    { label: `GRADE ${entry.grade}`, bg: '#181818', fg: '#f0f0f0' },
    {
      label: entry.bias,
      bg: entry.bias === 'BULLISH' ? '#0b2621' : entry.bias === 'BEARISH' ? '#2d1115' : '#1c1c1c',
      fg: entry.bias === 'BULLISH' ? '#4ad9bf' : entry.bias === 'BEARISH' ? '#ff7b86' : '#c0c0c0',
    },
    {
      label: outcome,
      bg: outcome === 'WIN' ? '#089981' : outcome === 'LOSS' ? '#f23645' : '#222222',
      fg: outcome === 'WIN' || outcome === 'LOSS' ? '#ffffff' : '#d4d4d4',
    },
  ];
  ctx.font = '600 12px "JetBrains Mono", monospace';
  let bx = W - PAD;
  for (let i = badges.length - 1; i >= 0; i--) {
    const b = badges[i];
    const bw = Math.ceil(ctx.measureText(b.label).width) + 20;
    bx -= bw;
    ctx.fillStyle = b.bg;
    ctx.beginPath();
    ctx.roundRect(bx, 20, bw, 26, 4);
    ctx.fill();
    ctx.fillStyle = b.fg;
    ctx.fillText(b.label, bx + 10, 37);
    bx -= 8;
  }

  let cursorY = HEADER_H + 18;
  if (chartImg && imgH > 0) {
    ctx.drawImage(chartImg, PAD, cursorY, imgAreaW, imgH);
    ctx.strokeStyle = '#262626';
    ctx.strokeRect(PAD + 0.5, cursorY + 0.5, imgAreaW - 1, imgH - 1);
    cursorY += imgH + 20;
  }

  ctx.fillStyle = '#111111';
  ctx.beginPath();
  ctx.roundRect(PAD, cursorY, imgAreaW, notesBoxH, 6);
  ctx.fill();
  ctx.strokeStyle = '#242424';
  ctx.stroke();

  ctx.fillStyle = '#f0f0f0';
  ctx.font = '600 20px Inter, system-ui, sans-serif';
  ctx.fillText(titleText, PAD + 18, cursorY + 34);
  ctx.fillStyle = '#8a8a8a';
  ctx.font = '500 12px "JetBrains Mono", monospace';
  ctx.fillText(
    `${entry.tag.toUpperCase()}   ·   ${formatTradeTimestamp(entry.createdAtUtc)}   ·   ◆ ${entry.pinnedDrawings} PINNED`,
    PAD + 18,
    cursorY + 56,
  );

  ctx.fillStyle = '#d4d4d4';
  ctx.font = '400 16px Inter, system-ui, sans-serif';
  let ny = cursorY + 86;
  for (const line of noteLines) {
    if (line) ctx.fillText(line, PAD + 18, ny);
    ny += 24;
  }

  ctx.fillStyle = '#5c5c5c';
  ctx.font = '400 11px "JetBrains Mono", monospace';
  ctx.fillText('LOCAL-FIRST SNAPSHOT · Vexel MT5 TERMINAL', PAD, H - 16);
  return canvas.toDataURL('image/png');
}

export async function dataUrlToPngBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export async function downloadPngDataUrl(dataUrl: string, filename: string): Promise<void> {
  await exportDataUrlFile(dataUrl, filename);
}

export async function copyPngDataUrlToClipboard(dataUrl: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
    return false;
  }
  try {
    // Pass Promise<Blob> synchronously into ClipboardItem so WKWebView preserves transient user activation.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': dataUrlToPngBlob(dataUrl) })]);
    return true;
  } catch {
    try {
      const blob = await dataUrlToPngBlob(dataUrl);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    } catch {
      return false;
    }
  }
}

export async function readImageFileAsPngDataUrl(file: File, maxWidth = 1920): Promise<string | null> {
  if (!file.type.startsWith('image/')) return null;
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed reading image file.'));
    reader.readAsDataURL(file);
  });
  const img = await loadImage(rawUrl);
  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawUrl;
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/png');
}
