import { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Code2, Copy, Eye, EyeOff, FileCode2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useChatStore } from '@/stores/chat-state';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { ReactNode } from 'react';

export interface PineScriptMeta {
  title: string;
  kindLabel: string;
  versionLabel: string;
  lineCount: number;
  lines: string[];
}

export function extractPineScriptMeta(code: string): PineScriptMeta {
  const decl = /(indicator|strategy|study)\s*\(\s*["']([^"']+)["']/i.exec(code);
  const title = decl?.[2]?.trim() || 'Pine Script';
  const kindRaw = decl?.[1]?.toLowerCase();
  const kindLabel = kindRaw === 'strategy' ? 'Strategy' : kindRaw === 'indicator' || kindRaw === 'study' ? 'Indicator' : 'Script';
  const verMatch = /\/\/@version=(\d+)/.exec(code);
  const versionLabel = verMatch ? `Pine v${verMatch[1]}` : 'Pine Script';
  const lines = code.split(/\r?\n/);
  return { title, kindLabel, versionLabel, lineCount: lines.length, lines };
}

function loadPineIntoEditor(title: string, code: string, requestId?: string, blockIndex?: number): void {
  useScriptStore.getState().importScript(title, code);
  useWorkspaceStore.getState().setScriptModalOpen(true);
  if (requestId !== undefined && blockIndex !== undefined) {
    useChatStore.getState().updateScriptStatus(requestId, blockIndex, 'loaded');
  }
}

interface ChatScriptReceiptProps {
  requestId: string;
  blockIndex: number;
  code: string;
  status?: 'loaded' | 'dismissed';
  unclosed?: boolean;
}

export function ChatScriptReceipt({ requestId, blockIndex, code, status, unclosed = false }: ChatScriptReceiptProps) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const meta = useMemo(() => extractPineScriptMeta(code), [code]);
  const isLoaded = status === 'loaded';
  const isDismissed = status === 'dismissed';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch { /* clipboard unavailable */ }
  };

  return (
    <div className="my-1.5 w-full">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="inline-flex max-w-full items-center gap-1.5 rounded-[7px] border border-white/[0.08] bg-elevated px-2.5 py-1.5 text-[11.5px] text-ink-secondary transition-colors hover:border-white/15 hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/40 cursor-pointer"
      >
        {expanded ? <ChevronDown className="h-3 w-3 shrink-0" /> : <ChevronRight className="h-3 w-3 shrink-0" />}
        {isLoaded ? (
          <Check className="h-3 w-3 shrink-0 text-bull-bright" />
        ) : isDismissed ? (
          <X className="h-3 w-3 shrink-0 text-ink-muted" />
        ) : (
          <FileCode2 className="h-3 w-3 shrink-0 text-amber-300" />
        )}
        <span className="truncate font-num">
          {isLoaded ? 'Script loaded' : isDismissed ? 'Script dismissed' : meta.versionLabel} · {meta.title} ({meta.lineCount} lines)
        </span>
      </button>

      {expanded && (
        <div className="mt-1.5 overflow-hidden rounded-[9px] border border-white/[0.09] bg-surface-deep">
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] bg-elevated px-2.5 py-1.5">
            <span className="font-num text-[10.5px] text-ink-muted">
              {meta.versionLabel} · {meta.kindLabel} · {meta.lineCount} lines{unclosed ? ' · Incomplete' : ''}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex h-[24px] items-center gap-1 rounded-[5px] border border-white/12 bg-white/[0.03] px-2 text-[10.5px] text-ink-secondary hover:text-white cursor-pointer"
              >
                {copied ? <Check className="h-3 w-3 text-bull-bright" /> : <Copy className="h-3 w-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={() => loadPineIntoEditor(meta.title, code, requestId, blockIndex)}
                className="inline-flex h-[24px] items-center gap-1 rounded-[5px] bg-white px-2.5 text-[10.5px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
              >
                <Code2 className="h-3 w-3" />
                <span>{isLoaded ? 'Load Again' : 'Load into Editor'}</span>
              </button>
            </div>
          </div>
          <ScriptCodePreview lines={meta.lines} maxHeightClass="max-h-[240px]" />
        </div>
      )}
    </div>
  );
}

interface ChatScriptFloatingCardProps {
  requestId: string;
  blockIndex: number;
  code: string;
  symbol?: string;
  timeframe?: string;
  unclosed?: boolean;
  pager?: ReactNode;
}

export function ChatScriptFloatingCard({
  requestId, blockIndex, code, symbol, timeframe, unclosed = false, pager,
}: ChatScriptFloatingCardProps) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const meta = useMemo(() => extractPineScriptMeta(code), [code]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch { /* clipboard unavailable */ }
  };

  const handleDismiss = () => {
    useChatStore.getState().updateScriptStatus(requestId, blockIndex, 'dismissed');
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.06em] text-ink-muted">
          <FileCode2 className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span className="truncate">Pine Script Ready</span>
          {unclosed && (
            <span className="rounded-[4px] border border-amber-400/35 bg-amber-400/12 px-1.5 py-0.25 font-num text-[9.5px] normal-case tracking-normal text-amber-300">
              Incomplete
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="font-num text-[10.5px] text-ink-muted">
            {meta.versionLabel} · {meta.lineCount} lines
          </span>
          {pager}
        </div>
      </div>

      <div className="space-y-1">
        <p className="m-0 text-[13.5px] font-semibold leading-snug tracking-[-0.01em] text-white">
          {symbol ? <span className="font-num text-ink-secondary">{symbol}{timeframe ? ` ${timeframe}` : ''}: </span> : null}
          {meta.title}
        </p>
        <p className="m-0 text-[11.5px] leading-[1.45] text-ink-muted">
          {meta.kindLabel} ready to import into Tavi&apos;s Script Editor and enable on your chart.
        </p>
      </div>

      {previewOpen && (
        <div className="overflow-hidden rounded-[8px] border border-white/[0.08] bg-surface-deep">
          <ScriptCodePreview lines={meta.lines} maxHeightClass="max-h-[160px]" />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={() => loadPineIntoEditor(meta.title, code, requestId, blockIndex)}
          className="inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[7px] bg-white px-3.5 text-[12px] font-semibold text-black transition-colors hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 cursor-pointer"
        >
          <Code2 className="h-3.5 w-3.5" />
          <span>Load into Editor</span>
        </button>

        <button
          type="button"
          onClick={() => setPreviewOpen((v) => !v)}
          className={cn(
            'inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[7px] border px-3 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer',
            previewOpen
              ? 'border-white/28 bg-white/[0.10] text-white'
              : 'border-white/[0.10] bg-white/[0.03] text-ink-secondary hover:border-white/20 hover:text-white',
          )}
        >
          {previewOpen ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          <span>{previewOpen ? 'Hide' : 'Preview'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[7px] border border-white/[0.10] bg-white/[0.03] px-2.5 text-[12px] font-medium text-ink-secondary transition-colors hover:border-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-bull-bright" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>

        <button
          type="button"
          onClick={handleDismiss}
          className="inline-flex h-[32px] items-center justify-center rounded-[7px] px-3 text-[12px] font-medium text-ink-secondary transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}

function ScriptCodePreview({ lines, maxHeightClass }: { lines: readonly string[]; maxHeightClass: string }) {
  return (
    <div className={cn('overflow-auto px-2.5 py-2 font-num text-[11px] leading-[1.52] text-ink', maxHeightClass)}>
      {lines.map((line, i) => (
        <div key={i} className="flex gap-2.5 whitespace-pre">
          <span className="w-[24px] shrink-0 select-none text-right text-[10px] text-ink-muted">{i + 1}</span>
          <span>{line || ' '}</span>
        </div>
      ))}
    </div>
  );
}
