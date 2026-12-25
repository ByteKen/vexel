import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, FileJson, FolderOpen } from 'lucide-react';
import { captureActiveChartPng } from '@/lib/bridge/chart-snapshot-utils';
import { exportDataUrlFile, exportTextFile } from '@/lib/desktop-export';
import {
  buildDrawingsBundle,
  copyPngDataUrlToClipboard,
} from '@/lib/share/share-drawings-codec';
import {
  encodeCompressedShareCode,
  parseDrawingsBundleAsync,
} from '@/lib/share/share-drawings-compact';
import { useDrawingStore } from '@/stores/drawing-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { ShareDrawingsQr } from './share-drawings-qr';

export function ShareChartTab() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const drawings = useDrawingStore((s) => s.drawings);
  const replaceDrawingsBatch = useDrawingStore((s) => s.replaceDrawingsBatch);

  const [snapshotUrl, setSnapshotUrl] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(true);
  const [compactCode, setCompactCode] = useState<string | null>(null);
  const [importCode, setImportCode] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<'img' | 'code' | 'png' | 'json' | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCapturing(true);
    const raf = window.requestAnimationFrame(() => {
      setSnapshotUrl(captureActiveChartPng()?.dataUrl ?? null);
      setCapturing(false);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [symbol, timeframe]);

  const bundle = useMemo(
    () => buildDrawingsBundle(symbol, timeframe, drawings),
    [symbol, timeframe, drawings],
  );
  const count = bundle.drawings.length;

  useEffect(() => {
    if (count === 0) { setCompactCode(null); return; }
    let active = true;
    void encodeCompressedShareCode(bundle).then((encoded) => {
      if (active) setCompactCode(encoded);
    });
    return () => { active = false; };
  }, [bundle, count]);

  const flashCopied = (key: 'img' | 'code' | 'png' | 'json') => {
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1500);
  };

  const handleCopyImage = async () => {
    if (!snapshotUrl) return;
    if (await copyPngDataUrlToClipboard(snapshotUrl)) flashCopied('img');
    else setStatusMsg({ tone: 'err', text: 'Clipboard copy unavailable — use Save PNG.' });
  };

  const handleSavePng = async () => {
    if (!snapshotUrl) return;
    const stamp = new Date().toISOString().slice(0, 10);
    const res = await exportDataUrlFile(snapshotUrl, `tavi_${symbol}_${timeframe}_${stamp}.png`);
    if (res.status === 'saved') flashCopied('png');
    else if (res.status === 'error') setStatusMsg({ tone: 'err', text: res.error ?? 'Could not save PNG.' });
  };

  const handleCopySetupCode = async () => {
    if (!compactCode) return;
    try {
      await navigator.clipboard.writeText(compactCode);
      flashCopied('code');
      setStatusMsg({ tone: 'ok', text: `Copied ${count} drawing${count === 1 ? '' : 's'} (${compactCode.length} chars).` });
    } catch {
      setStatusMsg({ tone: 'err', text: 'Clipboard unavailable — use Save .json instead.' });
    }
  };

  const handleExportJson = async () => {
    if (count === 0) return;
    const stamp = new Date().toISOString().slice(0, 10);
    const res = await exportTextFile(
      JSON.stringify(bundle, null, 2),
      `tavi_setup_${symbol}_${timeframe}_${stamp}.tavi.json`,
      'application/json;charset=utf-8',
    );
    if (res.status === 'saved') flashCopied('json');
    else if (res.status === 'error') setStatusMsg({ tone: 'err', text: res.error ?? 'Could not save setup file.' });
  };

  const runImport = async (raw: string) => {
    try {
      const parsed = await parseDrawingsBundleAsync(raw, symbol);
      replaceDrawingsBatch([], parsed.drawings);
      setImportCode('');
      setStatusMsg({
        tone: 'ok',
        text: `Imported ${parsed.drawings.length} drawing${parsed.drawings.length === 1 ? '' : 's'} onto ${symbol}.`,
      });
      window.setTimeout(() => setSnapshotUrl(captureActiveChartPng()?.dataUrl ?? null), 80);
    } catch (err) {
      setStatusMsg({ tone: 'err', text: err instanceof Error ? err.message : 'Invalid setup file or code.' });
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await runImport(await file.text());
  };

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
      <input
        ref={fileRef}
        type="file"
        accept=".json,.tavi.json,application/json,text/plain"
        className="hidden"
        onChange={(e) => void handleImportFile(e)}
      />

      <div className="flex flex-col gap-2.5 rounded-[8px] border border-line bg-surface p-3 lg:col-span-7">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-semibold text-ink">Chart Snapshot</span>
          <span className="font-num text-[10px] text-ink-muted">{symbol} · {timeframe}</span>
        </div>

        <div className="flex aspect-video w-full items-center justify-center overflow-hidden rounded-[6px] border border-line-muted bg-surface-deep">
          {capturing ? (
            <div className="h-full w-full animate-pulse bg-elevated/60" />
          ) : snapshotUrl ? (
            <img src={snapshotUrl} alt={`${symbol} chart snapshot`} className="h-full w-full object-contain" />
          ) : (
            <span className="text-[11px] text-ink-muted">Chart unavailable</span>
          )}
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={!snapshotUrl}
            onClick={() => void handleCopyImage()}
            className="inline-flex h-[30px] items-center gap-1.5 rounded-[5px] bg-white px-3 text-[11px] font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
          >
            {copiedKey === 'img' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedKey === 'img' ? 'Copied' : 'Copy Image'}</span>
          </button>
          <button
            type="button"
            disabled={!snapshotUrl}
            onClick={() => void handleSavePng()}
            className="inline-flex h-[30px] items-center gap-1.5 rounded-[5px] border border-line bg-elevated px-3 text-[11px] font-medium text-ink hover:border-line-focus disabled:opacity-40 cursor-pointer"
          >
            {copiedKey === 'png' ? <Check className="h-3.5 w-3.5 text-bull-bright" /> : <Download className="h-3.5 w-3.5" />}
            <span>{copiedKey === 'png' ? 'Saved' : 'Save PNG'}</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 rounded-[8px] border border-line bg-surface p-3 lg:col-span-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-semibold text-ink">Drawings</span>
          <span className="font-num text-[10px] text-ink-muted">{count} visible</span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!compactCode}
            onClick={() => void handleCopySetupCode()}
            className="inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[5px] border border-line bg-elevated px-2.5 text-[10.5px] font-medium text-ink hover:border-line-focus disabled:opacity-40 cursor-pointer"
          >
            {copiedKey === 'code' ? <Check className="h-3 w-3 text-bull-bright" /> : <Copy className="h-3 w-3" />}
            <span>{copiedKey === 'code' ? 'Copied' : 'Copy Code'}</span>
          </button>
          <button
            type="button"
            disabled={count === 0}
            onClick={() => void handleExportJson()}
            className="inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[5px] border border-line bg-elevated px-2.5 text-[10.5px] font-medium text-ink hover:border-line-focus disabled:opacity-40 cursor-pointer"
          >
            {copiedKey === 'json' ? <Check className="h-3 w-3 text-bull-bright" /> : <FileJson className="h-3 w-3" />}
            <span>{copiedKey === 'json' ? 'Saved' : 'Save .json'}</span>
          </button>
        </div>

        <ShareDrawingsQr code={compactCode} drawingCount={count} />

        <div className="flex flex-col gap-2 border-t border-line-muted pt-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-ink">Import onto {symbol}</span>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1 text-[10px] text-ink-secondary transition-colors hover:text-ink cursor-pointer"
            >
              <FolderOpen className="h-3 w-3" />
              <span>Open file</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={importCode}
              onChange={(e) => setImportCode(e.target.value)}
              placeholder="Paste TAVI2: / TAVI1: code…"
              className="h-[30px] min-w-0 flex-1 rounded-[5px] border border-line bg-surface-deep px-2.5 font-num text-[10.5px] text-ink outline-none focus:border-line-focus"
            />
            <button
              type="button"
              disabled={!importCode.trim()}
              onClick={() => void runImport(importCode)}
              className="h-[30px] rounded-[5px] bg-white px-3 text-[10.5px] font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
            >
              Import
            </button>
          </div>

          {statusMsg && (
            <div className={statusMsg.tone === 'ok' ? 'text-[10px] text-bull-bright' : 'text-[10px] text-bear-bright'}>
              {statusMsg.text}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
