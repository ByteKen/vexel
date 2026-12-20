import type { ChatPlanStep } from './chat.types';

const CODE_STEP_RE = /\b(pine|script|code|indicator|strategy|draft|build|implement|write)\b/i;
const CLARIFY_STEP_RE = /\b(clarif|question|confirm|prefer|ask|gather|style|requirement)\b/i;
const FENCE_MARKER_RE = /```[ \t]*[a-zA-Z0-9_-]*(?:[ \t]+[^\r\n`]+)?(?:\r?\n|$)/g;

function countCodeFenceMarkers(content: string): number {
  if (!content.includes('```')) return 0;
  FENCE_MARKER_RE.lastIndex = 0;
  let count = 0;
  while (FENCE_MARKER_RE.exec(content) !== null) count += 1;
  return count;
}

function setActiveStepIndex(steps: readonly ChatPlanStep[], targetIdx: number): ChatPlanStep[] {
  const clamped = Math.max(0, Math.min(steps.length - 1, targetIdx));
  return steps.map((s, idx) => {
    if (s.status === 'skipped') return s;
    return {
      ...s,
      status: idx < clamped ? 'done' : idx === clamped ? 'in_progress' : 'pending',
    };
  });
}

function findNextOpenIndex(steps: readonly ChatPlanStep[], afterIdx: number): number {
  for (let i = afterIdx + 1; i < steps.length; i += 1) {
    if (steps[i].status !== 'skipped') return i;
  }
  return -1;
}

function findActiveStepIndex(steps: readonly ChatPlanStep[]): number {
  const running = steps.findIndex((s) => s.status === 'in_progress');
  if (running >= 0) return running;
  const firstPending = steps.findIndex((s) => s.status === 'pending');
  return firstPending >= 0 ? firstPending : steps.length - 1;
}

/**
 * Safety-net transition: advances past the clarifying step the moment the user answers
 * or skips `ask_user_questions` so the UI doesn't lag while the model reasons next.
 */
export function advancePlanOnQuestionResolved(
  steps: readonly ChatPlanStep[] | undefined,
): ChatPlanStep[] | undefined {
  if (!steps || steps.length < 2) return steps ? [...steps] : steps;
  const activeIdx = steps.findIndex((s) => s.status === 'in_progress');
  if (activeIdx >= 0) {
    const nextIdx = findNextOpenIndex(steps, activeIdx);
    if (nextIdx >= 0) return setActiveStepIndex(steps, nextIdx);
  }
  const clarifyIdx = steps.findIndex((s) => s.status === 'pending' && CLARIFY_STEP_RE.test(s.title));
  if (clarifyIdx >= 0) {
    const nextIdx = findNextOpenIndex(steps, clarifyIdx);
    if (nextIdx >= 0) return setActiveStepIndex(steps, nextIdx);
  }
  return [...steps];
}

/**
 * Safety-net transition: keeps the agent's checklist in sync when a fenced code block
 * opens (entering the coding step) or closes (moving into the wrap-up step).
 */
export function advancePlanOnCodeFence(
  steps: readonly ChatPlanStep[] | undefined,
  prevContent: string,
  nextContent: string,
): ChatPlanStep[] | undefined {
  if (!steps || steps.length < 2) return steps ? [...steps] : steps;
  const prevCount = countCodeFenceMarkers(prevContent);
  const nextCount = countCodeFenceMarkers(nextContent);
  if (nextCount <= prevCount) return steps as ChatPlanStep[];

  const activeIdx = findActiveStepIndex(steps);
  if (prevCount % 2 === 0 && nextCount % 2 === 1) {
    const codeIdx = steps.findIndex((s, idx) => idx >= activeIdx && s.status !== 'skipped' && CODE_STEP_RE.test(s.title));
    if (codeIdx > activeIdx) return setActiveStepIndex(steps, codeIdx);
    return steps as ChatPlanStep[];
  }
  if (prevCount % 2 === 1 && nextCount % 2 === 0) {
    const nextIdx = findNextOpenIndex(steps, activeIdx);
    if (nextIdx >= 0) return setActiveStepIndex(steps, nextIdx);
  }
  return steps as ChatPlanStep[];
}
