import { useState } from 'react';
import { Check, Code2, Copy } from 'lucide-react';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';

export function FormattedTextBlock({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (/^#{1,6}\s+/.test(trimmed)) {
          return (
            <div key={i} className="pt-1 text-[11px] font-semibold tracking-tight text-ink">
              {renderInlineText(trimmed.replace(/^#{1,6}\s+/, ''), `h-${i}`)}
            </div>
          );
        }
        if (/^\d+\.\s+/.test(trimmed)) {
          const numMatch = /^(\d+\.)\s+(.*)$/.exec(trimmed);
          return (
            <div key={i} className="flex items-start gap-1.5 pl-1">
              <span className="shrink-0 font-num text-[10px] text-ink-muted">{numMatch?.[1]}</span>
              <span className="min-w-0 flex-1">{renderInlineText(numMatch?.[2] ?? trimmed, `ol-${i}`)}</span>
            </div>
          );
        }
        if (/^[-*•]\s+/.test(trimmed)) {
          return (
            <div key={i} className="flex items-start gap-1.5 pl-1">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink-muted" />
              <span className="min-w-0 flex-1">{renderInlineText(trimmed.replace(/^[-*•]\s+/, ''), `li-${i}`)}</span>
            </div>
          );
        }
        return <p key={i} className="m-0">{renderInlineText(line, `p-${i}`)}</p>;
      })}
    </div>
  );
}

export function CodeBlockCard({ lang, code, isPine }: { lang: string; code: string; isPine: boolean }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch { /* clipboard unavailable */ }
  };

  const handleOpenInEditor = () => {
    const titleMatch = /(?:indicator|strategy|study)\s*\(\s*["']([^"']+)["']/.exec(code);
    const name = titleMatch?.[1]?.trim() || 'AI Script';
    useScriptStore.getState().importScript(name, code);
    const ws = useWorkspaceStore.getState();
    if (!ws.blotterOpen) ws.toggleBlotter();
    ws.setBlotterTab('script');
    if (ws.blotterHeight < 240) ws.setBlotterHeight(276);
  };

  return (
    <div className="my-1.5 overflow-hidden rounded-[4px] border border-line bg-[#080808]">
      <div className="flex items-center justify-between border-b border-line bg-[#111111] px-2 py-1">
        <span className="font-num text-[9px] uppercase tracking-[0.06em] text-ink-muted">{lang}</span>
        <div className="flex items-center gap-1">
          {isPine && (
            <button
              type="button"
              onClick={handleOpenInEditor}
              className="inline-flex items-center gap-1 rounded-[3px] border border-amber-500/45 bg-amber-500/12 px-1.5 py-0.5 text-[9px] font-medium text-amber-300 hover:bg-amber-500/20 cursor-pointer"
            >
              <Code2 className="h-2.5 w-2.5" />
              <span>Open in Script Editor</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 rounded-[3px] border border-line px-1.5 py-0.5 text-[9px] text-ink-secondary hover:text-ink cursor-pointer"
          >
            {copied ? <Check className="h-2.5 w-2.5 text-bull-bright" /> : <Copy className="h-2.5 w-2.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>
      <pre className="m-0 max-h-[220px] overflow-auto p-2 font-num text-[10px] leading-relaxed text-[#d8d8d8]">
        {code}
      </pre>
    </div>
  );
}

function renderInlineText(line: string, keyPrefix: string) {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-ink">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={`${keyPrefix}-c-${idx}`} className="rounded-[2px] border border-line bg-surface px-1 py-0.25 font-num text-[10px] text-amber-200">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2 && !part.startsWith('**')) {
      return <em key={`${keyPrefix}-i-${idx}`} className="italic text-ink">{part.slice(1, -1)}</em>;
    }
    return <span key={`${keyPrefix}-t-${idx}`}>{part}</span>;
  });
}
