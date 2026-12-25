import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { chatClient } from '@/lib/chat/chat-client';
import { splitMarkdownBlocks, tokenizeInlineMarkdown } from '@/lib/chat/chat-markdown-utils';
import { cn } from '@/lib/utils';
import type { TableAlign } from '@/lib/chat/chat-markdown-utils';

const ALIGN_CLS: Record<TableAlign, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

export function FormattedTextBlock({ text, animateBlocks = false }: { text: string; animateBlocks?: boolean }) {
  const segments = splitMarkdownBlocks(text);
  const animCls = animateBlocks ? 'chat-reveal-block' : undefined;
  return (
    <div className="space-y-2.5">
      {segments.map((seg, sIdx) => {
        if (seg.kind === 'table') {
          return (
            <div key={`t-${sIdx}`} className={cn('my-2 overflow-x-auto rounded-[10px] border border-white/[0.1] bg-surface-deep', animCls)}>
              <table className="w-full min-w-[260px] border-collapse font-num text-[12px]">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-elevated">
                    {seg.headers.map((h, ci) => (
                      <th key={ci} className={cn('px-3 py-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-ink-secondary', ALIGN_CLS[seg.alignments[ci] ?? 'left'])}>
                        {renderInlineText(h, `th-${sIdx}-${ci}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {seg.rows.map((row, ri) => (
                    <tr key={ri} className={cn('transition-colors hover:bg-white/[0.03]', ri > 0 && 'border-t border-white/[0.05]', animCls)}>
                      {row.map((cell, ci) => (
                        <td key={ci} className={cn('px-3 py-1.5 text-ink', ALIGN_CLS[seg.alignments[ci] ?? 'left'])}>
                          {renderInlineText(cell, `td-${sIdx}-${ri}-${ci}`)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        return (
          <div key={`l-${sIdx}`} className="space-y-2.5">
            {seg.lines.map((line, i) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={i} className="h-1" />;
              if (/^---+$/.test(trimmed)) return <hr key={i} className={cn('my-2 border-0 border-t border-white/10', animCls)} />;
              if (/^>\s?/.test(trimmed)) {
                return (
                  <blockquote key={i} className={cn('m-0 rounded-[8px] border border-white/[0.09] bg-white/[0.03] px-3 py-2 text-[12.5px] italic text-ink-secondary', animCls)}>
                    {renderInlineText(trimmed.replace(/^>\s?/, ''), `bq-${sIdx}-${i}`)}
                  </blockquote>
                );
              }
              if (/^#{1,6}\s+/.test(trimmed)) {
                return (
                  <div key={i} className={cn('pt-2.5 pb-0.5 text-[14.5px] font-semibold tracking-[-0.015em] text-accent-bright', animCls)}>
                    {renderInlineText(trimmed.replace(/^#{1,6}\s+/, ''), `h-${sIdx}-${i}`)}
                  </div>
                );
              }
              if (/^\d+\.\s+/.test(trimmed)) {
                const numMatch = /^(\d+\.)\s+(.*)$/.exec(trimmed);
                return (
                  <div key={i} className={cn('flex items-start gap-2 pl-0.5', animCls)}>
                    <span className="mt-0.5 shrink-0 font-num text-[11.5px] text-ink-muted">{numMatch?.[1]}</span>
                    <span className="min-w-0 flex-1">{renderInlineText(numMatch?.[2] ?? trimmed, `ol-${sIdx}-${i}`)}</span>
                  </div>
                );
              }
              if (/^[-*•]\s+/.test(trimmed)) {
                return (
                  <div key={i} className={cn('flex items-start gap-2 pl-0.5', animCls)}>
                    <span className="mt-[8px] h-1.5 w-1.5 shrink-0 rounded-full bg-white/35" />
                    <span className="min-w-0 flex-1">{renderInlineText(trimmed.replace(/^[-*•]\s+/, ''), `li-${sIdx}-${i}`)}</span>
                  </div>
                );
              }
              return <p key={i} className={cn('m-0', animCls)}>{renderInlineText(line, `p-${sIdx}-${i}`)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}

export function CodeBlockCard({
  lang,
  code,
  animateBlocks = false,
}: {
  lang: string;
  code: string;
  animateBlocks?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch { /* clipboard unavailable */ }
  };

  return (
    <div className={cn('my-2 overflow-hidden rounded-[10px] border border-white/[0.1] bg-surface-deep', animateBlocks && 'chat-reveal-block')}>
      <div className="flex items-center justify-between border-b border-white/[0.08] bg-elevated px-3 py-1.5">
        <span className="font-num text-[10.5px] uppercase tracking-[0.06em] text-ink-muted">{lang}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 rounded-[5px] border border-white/[0.12] px-2 py-0.5 text-[10.5px] text-ink-secondary hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
        >
          {copied ? <Check className="h-3 w-3 text-bull-bright" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="m-0 max-h-[260px] overflow-auto p-3 font-num text-[12px] leading-[1.55] text-ink">{code}</pre>
    </div>
  );
}

function renderInlineText(line: string, keyPrefix: string) {
  return tokenizeInlineMarkdown(line).map((tok, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (tok.kind === 'bold') return <strong key={key} className="font-semibold text-accent-bright">{tok.value}</strong>;
    if (tok.kind === 'italic') return <em key={key} className="italic text-ink">{tok.value}</em>;
    if (tok.kind === 'code') {
      return (
        <code key={key} className="rounded-[4px] border border-line bg-elevated px-1.5 py-0.25 font-num text-[12px] text-[#e2c48c]">
          {tok.value}
        </code>
      );
    }
    if (tok.kind === 'link') {
      return (
        <button
          key={key}
          type="button"
          title={tok.url}
          onClick={() => void chatClient.openExternalUrl(tok.url)}
          className="inline cursor-pointer rounded-[3px] text-left text-sky-300 underline decoration-sky-300/40 underline-offset-2 transition-colors hover:text-sky-200 hover:decoration-sky-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45"
        >
          {tok.label}
        </button>
      );
    }
    return <span key={key}>{tok.value}</span>;
  });
}
