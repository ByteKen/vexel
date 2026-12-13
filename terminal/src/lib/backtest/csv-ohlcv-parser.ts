import type { Bar } from '@/lib/market/market.types';
import type { CsvOhlcvDataset } from './backtest.types';

const MAX_CSV_BYTES = 16 * 1024 * 1024;
const MAX_CSV_BARS = 50_000;

interface ColumnMap {
  dateCol: number;
  timeCol: number;
  openCol: number;
  highCol: number;
  lowCol: number;
  closeCol: number;
  volCol: number;
  hasHeader: boolean;
}

function detectDelimiter(sampleLine: string): string {
  const tabs = (sampleLine.match(/\t/g) ?? []).length;
  const semis = (sampleLine.match(/;/g) ?? []).length;
  const commas = (sampleLine.match(/,/g) ?? []).length;
  if (tabs >= commas && tabs >= semis && tabs > 0) return '\t';
  if (semis > commas) return ';';
  return ',';
}

function cleanHeader(cell: string): string {
  return cell.trim().replace(/^["'<]+|["'>]+$/g, '').toLowerCase();
}

function parseTimestamp(dateCell: string, timeCell?: string): number | null {
  const dRaw = dateCell.trim().replace(/^["']|["']$/g, '');
  const tRaw = (timeCell ?? '').trim().replace(/^["']|["']$/g, '');
  if (!dRaw) return null;

  // Pure numeric Unix seconds or milliseconds
  if (!tRaw && /^-?\d+(?:\.\d+)?$/.test(dRaw)) {
    const n = Number(dRaw);
    if (!Number.isFinite(n) || n <= 0) return null;
    return n > 1e11 ? Math.floor(n / 1000) : Math.floor(n);
  }

  // MT5 format: YYYY.MM.DD [HH:MM[:SS]] or YYYY-MM-DD [HH:MM[:SS]]
  const combined = tRaw ? `${dRaw} ${tRaw}` : dRaw;
  const mt5Match = /^(\d{4})[./-](\d{1,2})[./-](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(combined);
  if (mt5Match) {
    const year = Number(mt5Match[1]);
    const month = Number(mt5Match[2]) - 1;
    const day = Number(mt5Match[3]);
    const hour = mt5Match[4] ? Number(mt5Match[4]) : 0;
    const min = mt5Match[5] ? Number(mt5Match[5]) : 0;
    const sec = mt5Match[6] ? Number(mt5Match[6]) : 0;
    const ms = Date.UTC(year, month, day, hour, min, sec);
    return Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : null;
  }

  const parsed = Date.parse(combined);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed / 1000) : null;
}

function detectColumns(cells: string[]): ColumnMap {
  const headers = cells.map(cleanHeader);
  const find = (...keys: string[]) => headers.findIndex((h) => keys.includes(h));

  const openCol = find('open', 'o');
  const highCol = find('high', 'h');
  const lowCol = find('low', 'l');
  const closeCol = find('close', 'c');
  const hasHeader = openCol >= 0 && highCol >= 0 && lowCol >= 0 && closeCol >= 0;

  if (hasHeader) {
    const dateCol = find('date', 'datetime', 'timestamp', 'time', 't');
    const timeCol = dateCol >= 0 && headers[dateCol] === 'date' ? find('time') : -1;
    const volCol = find('tickvol', 'volume', 'vol', 'v', 'tick_volume');
    return {
      dateCol: dateCol >= 0 ? dateCol : 0,
      timeCol: timeCol >= 0 && timeCol !== dateCol ? timeCol : -1,
      openCol, highCol, lowCol, closeCol, volCol, hasHeader: true,
    };
  }

  // Headerless fallback: either [date, time, o, h, l, c, v?] or [time, o, h, l, c, v?]
  const secondIsTime = cells.length >= 6 && /^\d{1,2}:\d{2}(:\d{2})?$/.test(cells[1].trim());
  if (secondIsTime) {
    return { dateCol: 0, timeCol: 1, openCol: 2, highCol: 3, lowCol: 4, closeCol: 5, volCol: cells.length > 6 ? 6 : -1, hasHeader: false };
  }
  return { dateCol: 0, timeCol: -1, openCol: 1, highCol: 2, lowCol: 3, closeCol: 4, volCol: cells.length > 5 ? 5 : -1, hasHeader: false };
}

function parseFiniteNum(raw: string | undefined): number {
  if (!raw) return Number.NaN;
  return Number(raw.trim().replace(/^["']|["']$/g, ''));
}

/**
 * Pure parser for MT5 exported CSV/TSV and TradingView CSV historical candle files.
 * Deduplicates by timestamp and returns strictly ascending bars.
 */
export function parseCsvOhlcv(text: string, filename = 'imported.csv'): CsvOhlcvDataset {
  if (text.length > MAX_CSV_BYTES) {
    throw new Error('CSV file exceeds 16 MiB limit.');
  }
  const clean = text.replace(/^\uFEFF/, '');
  const rawLines = clean.split(/\r?\n/);
  const lines: string[] = [];
  for (const line of rawLines) {
    const trimmed = line.trim();
    if (trimmed.length > 0 && !trimmed.startsWith('#')) lines.push(trimmed);
  }
  if (lines.length < 2) {
    throw new Error('CSV file must contain at least 2 OHLCV rows.');
  }

  const delim = detectDelimiter(lines[0]);
  const firstCells = lines[0].split(delim);
  const cols = detectColumns(firstCells);
  const startRow = cols.hasHeader ? 1 : 0;

  const byTime = new Map<number, Bar>();
  let skippedRows = 0;

  for (let i = startRow; i < lines.length; i += 1) {
    const cells = lines[i].split(delim);
    const time = parseTimestamp(cells[cols.dateCol] ?? '', cols.timeCol >= 0 ? cells[cols.timeCol] : undefined);
    const open = parseFiniteNum(cells[cols.openCol]);
    const high = parseFiniteNum(cells[cols.highCol]);
    const low = parseFiniteNum(cells[cols.lowCol]);
    const close = parseFiniteNum(cells[cols.closeCol]);
    if (time === null || !Number.isFinite(open) || !Number.isFinite(high) || !Number.isFinite(low) || !Number.isFinite(close) || open <= 0 || close <= 0) {
      skippedRows += 1;
      continue;
    }
    const volRaw = cols.volCol >= 0 ? parseFiniteNum(cells[cols.volCol]) : 0;
    const volume = Number.isFinite(volRaw) && volRaw > 0 ? Math.round(volRaw) : 0;
    byTime.set(time, {
      time,
      open,
      high: Math.max(high, open, close),
      low: Math.min(low, open, close),
      close,
      volume,
    });
  }

  let bars = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
  if (bars.length > MAX_CSV_BARS) bars = bars.slice(bars.length - MAX_CSV_BARS);
  if (bars.length < 2) {
    throw new Error('Could not parse OHLCV columns. Expected Date/Time, Open, High, Low, Close.');
  }
  return { name: filename, bars, skippedRows };
}
