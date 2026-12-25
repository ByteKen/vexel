import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

interface ChatScriptStreamStageProps {
  fenceIndex?: number;
  rawBody: string;
  lang: string;
  isStreaming: boolean;
  reducedMotion: boolean;
  onLineCountChange?: (lines: number) => void;
  onComplete?: () => void;
}

const MAX_VISIBLE_LINES = 48;
const SETTLE_DELAY_MS = 380;
const CODE_KEYWORDS = new Set([
  'if', 'else', 'for', 'to', 'by', 'while', 'var', 'varip', 'const', 'let', 'function',
  'return', 'import', 'export', 'type', 'int', 'float', 'bool', 'string', 'color',
  'true', 'false', 'na', 'and', 'or', 'not', 'strategy', 'indicator', 'plot', 'input',
]);
const TOKEN_RE = /(\/\/.*$|"[^"]*"|'[^']*'|\b\d+(?:\.\d+)?\b|\b[a-zA-Z_]\w*\b)/;

function highlightCodeLine(line: string, lineKey: string) {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('//') || trimmed.startsWith('#')) {
    return <span className="text-ink-muted">{line}</span>;
  }
  return line.split(TOKEN_RE).map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('//')) return <span key={`${lineKey}-${idx}`} className="text-ink-muted">{part}</span>;
    if ((part.startsWith('"') && part.endsWith('"')) || (part.startsWith("'") && part.endsWith("'"))) {
      return <span key={`${lineKey}-${idx}`} className="text-amber-200">{part}</span>;
    }
    if (/^\d+(?:\.\d+)?$/.test(part)) return <span key={`${lineKey}-${idx}`} className="text-emerald-300">{part}</span>;
    if (CODE_KEYWORDS.has(part)) return <span key={`${lineKey}-${idx}`} className="font-medium text-white">{part}</span>;
    return <span key={`${lineKey}-${idx}`}>{part}</span>;
  });
}

export function ChatScriptStreamStage({
  fenceIndex = 0,
  rawBody,
  isStreaming,
  reducedMotion,
  onLineCountChange,
  onComplete,
}: ChatScriptStreamStageProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const fenceIndexRef = useRef(fenceIndex);
  const targetLenRef = useRef(rawBody.length);
  const shownLenRef = useRef(reducedMotion ? rawBody.length : 0);
  const isStreamingRef = useRef(isStreaming);
  const completedRef = useRef(false);
  const settleTimerRef = useRef<number | null>(null);
  const lastReportedLinesRef = useRef(0);
  const onLineCountRef = useRef(onLineCountChange);
  const onCompleteRef = useRef(onComplete);
  const [shownLen, setShownLen] = useState(reducedMotion ? rawBody.length : 0);

  onLineCountRef.current = onLineCountChange;
  onCompleteRef.current = onComplete;
  if (rawBody.length > targetLenRef.current || isStreaming) {
    completedRef.current = false;
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  }
  targetLenRef.current = rawBody.length;
  isStreamingRef.current = isStreaming;

  useEffect(() => {
    if (fenceIndex !== fenceIndexRef.current) {
      fenceIndexRef.current = fenceIndex;
      shownLenRef.current = reducedMotion ? rawBody.length : 0;
      setShownLen(reducedMotion ? rawBody.length : 0);
      completedRef.current = false;
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    }
    if (reducedMotion) {
      shownLenRef.current = rawBody.length;
      setShownLen(rawBody.length);
      if (!isStreaming && !completedRef.current) {
        completedRef.current = true;
        onCompleteRef.current?.();
      }
    }
  }, [fenceIndex, rawBody.length, isStreaming, reducedMotion]);

  useEffect(() => {
    if (reducedMotion) return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (ts: number) => {
      const dt = Math.min(50, Math.max(8, ts - lastTs));
      lastTs = ts;
      const target = targetLenRef.current;
      const cur = shownLenRef.current;

      if (cur < target) {
        const lag = target - cur;
        const charsPerSec = isStreamingRef.current
          ? Math.min(1200, Math.max(85, Math.round(75 + lag * 2.2)))
          : Math.min(1050, Math.max(380, Math.round(280 + lag * 1.45)));
        const next = Math.min(target, cur + Math.max(1, Math.round(charsPerSec * (dt / 1000))));
        shownLenRef.current = next;
        setShownLen(next);
      } else if (cur > target) {
        shownLenRef.current = target;
        setShownLen(target);
      } else if (!isStreamingRef.current && target > 0 && !completedRef.current && settleTimerRef.current === null) {
        settleTimerRef.current = window.setTimeout(() => {
          settleTimerRef.current = null;
          if (!isStreamingRef.current && shownLenRef.current >= targetLenRef.current && !completedRef.current) {
            completedRef.current = true;
            onCompleteRef.current?.();
          }
        }, SETTLE_DELAY_MS);
      }

      const el = scrollRef.current;
      if (el) {
        const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
        if (maxScroll > el.scrollTop + 0.5) el.scrollTop += (maxScroll - el.scrollTop) * 0.22;
        else if (el.scrollTop > maxScroll) el.scrollTop = maxScroll;
      }
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    };
  }, [reducedMotion]);

  useEffect(() => {
    if (!reducedMotion || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [rawBody, reducedMotion]);

  const { lines, startOffset, totalTypedLines } = useMemo(() => {
    const all = rawBody.slice(0, shownLen).split(/\r?\n/);
    const offset = Math.max(0, all.length - MAX_VISIBLE_LINES);
    return { lines: all.slice(offset), startOffset: offset, totalTypedLines: all.length };
  }, [rawBody, shownLen]);

  useEffect(() => {
    if (totalTypedLines !== lastReportedLinesRef.current) {
      lastReportedLinesRef.current = totalTypedLines;
      onLineCountRef.current?.(totalTypedLines);
    }
  }, [totalTypedLines]);

  return (
    <div ref={scrollRef} className="chat-mask-top h-[172px] overflow-hidden px-3">
      <div className="flex min-h-full flex-col justify-start gap-0.5 pt-2.5 pb-3.5 font-num text-[11px] leading-[1.54]">
        {lines.map((line, idx) => {
          const lineNum = startOffset + idx + 1;
          const isLast = idx === lines.length - 1;
          return (
            <div
              key={lineNum}
              className={cn(
                'flex items-center gap-2.5 rounded-[4px] px-1.5 py-0.5',
                isLast ? 'bg-white/[0.055] text-ink' : 'text-ink-secondary',
              )}
            >
              <span className={cn('w-[24px] shrink-0 select-none text-right text-[10px]', isLast ? 'text-ink' : 'text-ink-muted')}>
                {lineNum}
              </span>
              <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-pre">
                {highlightCodeLine(line || ' ', `l-${lineNum}`)}
                {isLast && (
                  <span className="chat-caret-blink ml-0.5 inline-block h-[11px] w-[1.5px] translate-y-[1.5px] bg-white/85 align-baseline" />
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
