import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, CornerDownLeft, ListChecks } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';
import type { ChatQuestionAnswer, ChatQuestionRecord, ChatQuestionSubmission } from '@/lib/chat/chat.types';

interface ChatQuestionCardProps {
  requestId: string;
  record: ChatQuestionRecord;
  onSubmit: (submission: ChatQuestionSubmission) => void;
}

const LETTERS = 'ABCDEFGH';
const OTHER_VALUE = '__other__';
const STEP_SPRING = { type: 'spring' as const, stiffness: 440, damping: 36, mass: 0.8 };

function buildAnswerPayload(questionId: string, selected: string[], otherText: string, skipped: boolean): ChatQuestionAnswer {
  if (skipped) return { questionId, selected: [], skipped: true };
  const cleanSel = selected.filter((v) => v !== OTHER_VALUE);
  const trimmedOther = selected.includes(OTHER_VALUE) ? otherText.trim() : '';
  return { questionId, selected: cleanSel, ...(trimmedOther ? { otherText: trimmedOther } : {}), skipped: cleanSel.length === 0 && !trimmedOther };
}

export function ChatQuestionCard({ requestId, record, onSubmit }: ChatQuestionCardProps) {
  const reducedMotion = useReducedMotion();
  const { questions, title } = record.prompt;
  const total = questions.length;
  const isPending = record.status === 'pending';

  const [step, setStep] = useState(0);
  const [selections, setSelections] = useState<Record<string, string[]>>({});
  const [others, setOthers] = useState<Record<string, string>>({});
  const [answersMap, setAnswersMap] = useState<Record<string, ChatQuestionAnswer>>({});
  const [receiptOpen, setReceiptOpen] = useState(false);
  const otherRef = useRef<HTMLInputElement>(null);

  const q = questions[Math.min(step, Math.max(0, total - 1))];
  const curSelected = q ? (selections[q.id] ?? []) : [];
  const curOther = q ? (others[q.id] ?? '') : '';
  const hasOther = q?.allowOther !== false;
  const otherPicked = curSelected.includes(OTHER_VALUE);
  const canContinue = Boolean(q && (curSelected.some((v) => v !== OTHER_VALUE) || (otherPicked && curOther.trim().length > 0)));

  useEffect(() => {
    if (isPending && otherPicked) otherRef.current?.focus();
  }, [isPending, otherPicked, step]);

  const finishAll = useCallback((nextMap: Record<string, ChatQuestionAnswer>, skippedAll = false) => {
    const answers = skippedAll ? [] : questions.map((item) => nextMap[item.id] ?? { questionId: item.id, selected: [], skipped: true });
    onSubmit({ requestId, callId: record.callId, skippedAll, answers });
  }, [onSubmit, questions, record.callId, requestId]);

  const commitCurrent = useCallback((skipped: boolean) => {
    if (!q) return;
    const nextMap = { ...answersMap, [q.id]: buildAnswerPayload(q.id, curSelected, curOther, skipped) };
    setAnswersMap(nextMap);
    if (step + 1 >= total) finishAll(nextMap, false);
    else setStep((s) => s + 1);
  }, [answersMap, curOther, curSelected, finishAll, q, step, total]);

  const toggleChoice = useCallback((val: string) => {
    if (!q || !isPending) return;
    setSelections((prev) => {
      const list = prev[q.id] ?? [];
      return { ...prev, [q.id]: q.multiSelect ? (list.includes(val) ? list.filter((x) => x !== val) : [...list, val]) : [val] };
    });
  }, [isPending, q]);

  const choiceList = useMemo(() => {
    if (!q) return [];
    const base = q.options.map((o) => ({ value: o.label, label: o.label, desc: o.description, recommended: o.recommended, isOther: false }));
    if (hasOther) base.push({ value: OTHER_VALUE, label: 'Other…', desc: null, recommended: false, isOther: true });
    return base;
  }, [hasOther, q]);

  useEffect(() => {
    if (!isPending || !q) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inField = tag === 'INPUT' || tag === 'TEXTAREA';
      if (e.key === 'Escape') { e.preventDefault(); commitCurrent(true); return; }
      if (e.key === 'Enter' && !inField && canContinue) { e.preventDefault(); commitCurrent(false); return; }
      if (inField) return;
      const idx = LETTERS.indexOf(e.key.toUpperCase());
      if (idx >= 0 && idx < choiceList.length) { e.preventDefault(); toggleChoice(choiceList[idx].value); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canContinue, choiceList, commitCurrent, isPending, q, toggleChoice]);

  if (!isPending) {
    const sub = record.submission;
    const answered = (sub?.answers ?? []).filter((a) => !a.skipped && (a.selected.length > 0 || a.otherText?.trim()));
    const summaryLabel = record.status === 'skipped' || sub?.skippedAll
      ? 'Skipped questions'
      : `Answered ${answered.length} of ${total} ${total === 1 ? 'question' : 'questions'}`;
    return (
      <div className="my-1.5 w-full">
        <button type="button" onClick={() => setReceiptOpen((v) => !v)} aria-expanded={receiptOpen}
          className="inline-flex items-center gap-1.5 rounded-[7px] border border-white/[0.08] bg-elevated px-2.5 py-1 text-[11.5px] text-ink-secondary transition-colors hover:border-white/18 hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer">
          <ChevronRight className={cn('h-3 w-3 transition-transform', receiptOpen && 'rotate-90')} />
          <Check className={cn('h-3 w-3', record.status === 'answered' ? 'text-bull-bright' : 'text-ink-muted')} />
          <span>{summaryLabel}</span>
        </button>
        {receiptOpen && (
          <div className="mt-1.5 space-y-1.5 rounded-[10px] border border-white/[0.08] bg-surface-deep px-3 py-2.5 text-[12px]">
            {questions.map((item) => {
              const a = sub?.answers.find((x) => x.questionId === item.id);
              const vals = [...(a?.selected ?? []), ...(a?.otherText?.trim() ? [a.otherText.trim()] : [])];
              return (
                <div key={item.id} className="flex flex-col gap-0.5">
                  <span className="text-[11px] text-ink-muted">{item.prompt}</span>
                  <span className="text-ink">{vals.length > 0 ? vals.join(', ') : 'Skipped'}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (!q) return null;
  const isLast = step + 1 >= total;

  return (
    <motion.div
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={reducedMotion ? { duration: 0.1 } : STEP_SPRING}
      className="my-2 w-full overflow-hidden rounded-[13px] border border-white/[0.12] bg-elevated shadow-[0_14px_38px_rgba(0,0,0,0.6)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] bg-elevated px-3.5 py-2.5">
        <span className="inline-flex min-w-0 items-center gap-2 text-[12px] font-medium text-ink-secondary">
          <ListChecks className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
          <span className="truncate">{title}</span>
        </span>
        <div className="flex shrink-0 items-center gap-2">
          <div className="flex items-center gap-1" aria-hidden="true">
            {questions.map((item, i) => (
              <span key={item.id} className={cn('h-1.5 w-1.5 rounded-full transition-colors', i === step ? 'bg-white' : i < step ? 'bg-white/50' : 'bg-white/18')} />
            ))}
          </div>
          <span className="font-num text-[11px] text-ink-muted">{step + 1} of {total}</span>
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={q.id}
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 10 }}
          animate={{ opacity: 1, x: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -10 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          className="px-3.5 py-3"
        >
          <p className="m-0 text-[13.5px] font-semibold tracking-[-0.01em] text-white">{q.prompt}</p>
          {q.multiSelect && <p className="mt-0.5 mb-0 text-[11px] text-ink-muted">Select one or more</p>}
          <div className="mt-2.5 space-y-1.5">
            {choiceList.map((opt, idx) => {
              const active = curSelected.includes(opt.value);
              return (
                <div key={opt.value} className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => toggleChoice(opt.value)}
                    className={cn(
                      'flex w-full items-center justify-between gap-2.5 rounded-[9px] border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer',
                      active ? 'border-white/30 bg-white/[0.09] text-white' : 'border-white/[0.07] bg-white/[0.02] text-ink-secondary hover:border-white/18 hover:bg-white/[0.05]',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] font-num text-[10.5px] font-semibold', active ? 'bg-white text-black' : 'border border-white/16 bg-white/[0.04] text-ink-secondary')}>
                        {LETTERS[idx] ?? idx + 1}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[12.5px] font-medium leading-tight">{opt.label}</span>
                        {opt.desc && <span className="mt-0.5 block text-[11px] text-ink-muted">{opt.desc}</span>}
                      </span>
                    </span>
                    {opt.recommended && (
                      <span className="shrink-0 rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-ink">
                        Recommended
                      </span>
                    )}
                  </button>
                  {opt.isOther && active && (
                    <input
                      ref={otherRef} type="text" value={curOther}
                      onChange={(e) => setOthers((p) => ({ ...p, [q.id]: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === 'Enter' && canContinue) { e.preventDefault(); commitCurrent(false); } }}
                      placeholder="Type your answer…"
                      className="w-full rounded-[8px] border border-white/22 bg-surface-deep px-3 py-1.5 text-[12.5px] text-white placeholder:text-ink-muted outline-none focus:border-white/45"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </motion.div>
      </AnimatePresence>

      <div className="flex items-center justify-between gap-2 border-t border-white/[0.07] bg-elevated px-3.5 py-2">
        <div className="flex items-center gap-2">
          {step > 0 && (
            <button type="button" onClick={() => setStep((s) => Math.max(0, s - 1))} className="inline-flex items-center gap-1 rounded-[6px] px-1.5 py-1 text-[11.5px] text-ink-secondary hover:text-white cursor-pointer">
              <ArrowLeft className="h-3 w-3" /><span>Back</span>
            </button>
          )}
          <button type="button" onClick={() => finishAll(answersMap, true)} className="rounded-[6px] px-1.5 py-1 text-[11.5px] text-ink-muted hover:text-white cursor-pointer">
            Skip all
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => commitCurrent(true)} className="inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[11.5px] text-ink-muted hover:text-white cursor-pointer">
            <span>Skip</span><span className="rounded-[3px] border border-white/12 px-1 font-num text-[9.5px] text-ink-muted">Esc</span>
          </button>
          <button
            type="button" disabled={!canContinue} onClick={() => commitCurrent(false)}
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[12px] font-semibold text-black transition-colors hover:bg-neutral-200 disabled:bg-white/15 disabled:text-ink-muted cursor-pointer"
          >
            <span>{isLast ? 'Submit' : 'Continue'}</span><CornerDownLeft className="h-3 w-3" />
          </button>
        </div>
      </div>
    </motion.div>
  );
}
