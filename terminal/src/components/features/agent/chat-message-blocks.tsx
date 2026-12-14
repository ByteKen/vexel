import { useState } from 'react';
import { Check, Code2, Copy } from 'lucide-react';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';

export function FormattedTextBlock({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  return (
    <div className="space-y-1.5">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1.5" />;
        if (/^---+$/.test(trimmed)) {
          return <hr key={i} className="my-2 border-0 border-t border-white/10" />;
        }
        if (/^>\s?/.test(trimmed)) {
          return (
            <blockquote
              key={i}
              className="m-0 border-l-2 border-white/25 pl-3 text-[12.5px] italic text-ink-secondary"
            >
              {renderInlineText(trimmed.replace(/^>\s?/, ''), `bq-${i}`)}
            </blockquote>
          );
        }
        if (/^#{1,6}\s+/.test(trimmed)) {
          return (
            <div key={i} className="pt-2 pb-0.5 text-[14px] font-semibold tracking-[-0.015em] text-white">
              {renderInlineText(trimmed.replace(/^#{1,6}\s+/, ''), `h-${i}`)}
            </div>
          );
        }
        if (/^\d+\.\s+/.test(trimmed)) {
          const numMatch = /^(\d+\.)\s+(.*)$/.exec(trimmed);
          return (
            <div key={i} className="flex items-start gap-2 pl-0.5">
              <span className="mt-0.5 shrink-0 font-num text-[11.5px] text-ink-muted">{numMatch?.[1]}</span>
              <span className="min-w-0 flex-1">{renderInlineText(numMatch?.[2] ?? trimmed, `ol-${i}`)}</span>
            </div>
          );
        }
        if (/^[-*•]\s+/.test(trimmed)) {
          return (
            <div key={i} className="flex items-start gap-2 pl-0.5">
              <span className="mt-[8px] h-1.5 w-1.5 shrink-0 rounded-full bg-white/35" />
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
    <div className="my-2 overflow-hidden rounded-[8px] border border-white/10 bg-[#08080a]">
      <div className="flex items-center justify-between border-b border-white/10 bg-[#111115] px-3 py-1.5">
        <span className="font-num text-[10.5px] uppercase tracking-[0.06em] text-ink-muted">{lang}</span>
        <div className="flex items-center gap-1.5">
          {isPine && (
            <button
              type="button"
              onClick={handleOpenInEditor}
              className="inline-flex items-center gap-1 rounded-[4px] border border-amber-500/45 bg-amber-500/12 px-2 py-0.5 text-[10.5px] font-medium text-amber-300 hover:bg-amber-500/20 cursor-pointer"
            >
              <Code2 className="h-3 w-3" />
              <span>Open in Script Editor</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 rounded-[4px] border border-line px-2 py-0.5 text-[10.5px] text-ink-secondary hover:text-ink cursor-pointer"
          >
            {copied ? <Check className="h-3 w-3 text-bull-bright" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>
      <pre className="m-0 max-h-[260px] overflow-auto p-3 font-num text-[12px] leading-[1.55] text-[#e0e0e5]">
        {code}
      </pre>
    </div>
  );
}

function renderInlineText(line: string, keyPrefix: string) {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-white">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="rounded-[4px] border border-white/10 bg-white/[0.06] px-1.5 py-0.25 font-num text-[12px] text-amber-200"
        >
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
