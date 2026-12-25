import { useMemo, useRef } from 'react';
import { highlightScriptLine } from '@/lib/script/script-templates';
import { cn } from '@/lib/utils';

interface ScriptCodeEditorProps {
  value: string;
  errorLine: number | null;
  onChange: (next: string) => void;
  onRunShortcut: () => void;
}

/** Lightweight monochrome syntax-highlighted code editor with Tab/Enter helpers and error line tint. */
export function ScriptCodeEditor({
  value,
  errorLine,
  onChange,
  onRunShortcut,
}: ScriptCodeEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const lines = useMemo(() => value.replace(/\r\n?/g, '\n').split('\n'), [value]);
  const highlighted = useMemo(() => lines.map((line) => highlightScriptLine(line)), [lines]);

  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  const applySelectionEdit = (nextVal: string, start: number, end = start) => {
    onChange(nextVal);
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(start, end);
      syncScroll();
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'Enter' || e.key.toLowerCase() === 's')) {
      e.preventDefault();
      onRunShortcut();
      return;
    }

    const ta = e.currentTarget;
    const { selectionStart: start, selectionEnd: end } = ta;

    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
        const slice = value.slice(lineStart, lineStart + 4);
        const remove = slice.startsWith('    ') ? 4 : slice.match(/^ +/)?.[0].length ?? (slice.startsWith('\t') ? 1 : 0);
        if (remove > 0) {
          applySelectionEdit(value.slice(0, lineStart) + value.slice(lineStart + remove), Math.max(lineStart, start - remove), Math.max(lineStart, end - remove));
        }
      } else {
        const indent = '    ';
        applySelectionEdit(value.slice(0, start) + indent + value.slice(end), start + indent.length);
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const curLine = value.slice(lineStart, start);
      const baseIndent = curLine.match(/^[ \t]*/)?.[0] ?? '';
      const trimmed = curLine.trim();
      const extra =
        trimmed.endsWith('=>') ||
        /^(if|else|for)\b/.test(trimmed)
          ? '    '
          : '';
      const insert = `\n${baseIndent}${extra}`;
      applySelectionEdit(value.slice(0, start) + insert + value.slice(end), start + insert.length);
    }
  };

  return (
    <div className="relative flex min-h-0 flex-1 overflow-hidden bg-surface-deep font-num text-[11.5px] leading-[19px]">
      {/* Line number gutter */}
      <div
        ref={gutterRef}
        aria-hidden="true"
        className="w-[38px] shrink-0 overflow-hidden border-r border-line bg-surface-deep py-2 text-right select-none"
      >
        {lines.map((_, i) => {
          const ln = i + 1;
          const isErr = errorLine === ln;
          return (
            <div
              key={ln}
              className={cn(
                'h-[19px] pr-2 text-[10px] leading-[19px]',
                isErr ? 'bg-bear/25 font-semibold text-bear-bright' : 'text-ink-muted',
              )}
            >
              {ln}
            </div>
          );
        })}
      </div>

      {/* Syntax-highlighted backdrop + editable transparent textarea */}
      <div className="relative min-w-0 flex-1 overflow-hidden">
        <pre
          ref={preRef}
          aria-hidden="true"
          style={{ tabSize: 4 }}
          className="pointer-events-none absolute inset-0 m-0 overflow-hidden whitespace-pre px-3 py-2 font-num text-[11.5px] leading-[19px]"
        >
          {highlighted.map((spans, i) => {
            const isErr = errorLine === i + 1;
            return (
              <div
                key={i}
                className={cn('min-h-[19px]', isErr && '-mx-3 bg-bear/18 px-3')}
              >
                {spans.map((sp, j) => (
                  <span key={j} className={sp.cls}>
                    {sp.text}
                  </span>
                ))}
                {lines[i].length === 0 ? ' ' : null}
              </div>
            );
          })}
        </pre>

        <textarea
          ref={textareaRef}
          value={value}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-label="Indicator script source code"
          onChange={(e) => onChange(e.target.value)}
          onScroll={syncScroll}
          onKeyDown={handleKeyDown}
          style={{ tabSize: 4 }}
          className="absolute inset-0 h-full w-full resize-none overflow-auto whitespace-pre border-0 bg-transparent px-3 py-2 font-num text-[11.5px] leading-[19px] text-transparent caret-white outline-none selection:bg-white/20"
        />
      </div>
    </div>
  );
}
