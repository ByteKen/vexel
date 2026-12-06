import { ArrowUpRight, Check } from 'lucide-react';
import { isTauriRuntime } from '@/lib/bridge/mt5-client';
import { compareSemver } from '@/lib/updates/update-check-utils';
import { openExternalReleaseUrl } from '@/lib/updates/updater-client';
import { cn } from '@/lib/utils';
import type { SharedUpdateOutcome } from '@/stores/update-state';
import type { BootPhysicsStage } from './boot-physics-engine';

interface BootStepsViewProps {
  stage: BootPhysicsStage;
  isUpdatingMt5: boolean;
  previewMode: boolean;
  appVersion: string;
  checkingUpdate: boolean;
  updateOutcome: SharedUpdateOutcome | null;
  skippedVersion: string | null;
}

interface UpdateRowState {
  label: string;
  title?: string;
  tone: 'done' | 'active' | 'available' | 'muted';
  releaseUrl?: string;
}

function resolveUpdateRow(props: BootStepsViewProps): UpdateRowState {
  const { previewMode, stage, appVersion, checkingUpdate, updateOutcome, skippedVersion } = props;
  if (previewMode) {
    if (stage === 'detecting' || stage === 'locate' || stage === 'launching') {
      return { label: 'Checking for updates…', tone: 'active' };
    }
    if (stage === 'error') {
      return { label: 'Updates · deferred', tone: 'muted' };
    }
    return { label: `Up to date · v${appVersion}`, tone: 'done' };
  }

  if (checkingUpdate || (!updateOutcome && isTauriRuntime())) {
    return { label: 'Checking for updates…', tone: 'active' };
  }
  if (!updateOutcome) {
    return { label: `Updates · v${appVersion}`, tone: 'muted' };
  }
  if (updateOutcome.status === 'update-available') {
    const isSkipped = Boolean(skippedVersion && compareSemver(updateOutcome.latest, skippedVersion) <= 0);
    if (isSkipped) {
      return { label: `Updates · v${updateOutcome.latest} skipped`, tone: 'muted' };
    }
    return {
      label: `Update v${updateOutcome.latest} ready`,
      title: 'Full changelog & installer modal opens after startup',
      tone: 'available',
      releaseUrl: updateOutcome.url,
    };
  }
  if (updateOutcome.status === 'up-to-date') {
    return { label: `Up to date · v${updateOutcome.current}`, tone: 'done' };
  }
  if (updateOutcome.status === 'no-releases') {
    return {
      label: `Updates · v${updateOutcome.current}`,
      title: 'No newer public release published yet',
      tone: 'done',
    };
  }
  return {
    label: 'Updates · offline',
    title: updateOutcome.message,
    tone: 'muted',
  };
}

export function BootStepsView(props: BootStepsViewProps) {
  const { stage, isUpdatingMt5 } = props;
  const preSteps = [
    { id: '01', label: 'Workspace & SQLite', done: true, active: false },
    { id: '02', label: 'MetaTrader 5 terminal', done: stage !== 'detecting' && stage !== 'locate', active: stage === 'detecting' || stage === 'locate' },
    {
      id: '03',
      label: isUpdatingMt5 ? 'MT5 LiveUpdate patch' : 'Hidden worker process',
      done: stage === 'handshake' || stage === 'ready',
      active: stage === 'launching' || isUpdatingMt5,
    },
  ];
  const bridgeStep = { id: '05', label: 'VexelBridge EA link', done: stage === 'ready', active: stage === 'handshake' && !isUpdatingMt5 };
  const upd = resolveUpdateRow(props);

  return (
    <div className="flex flex-col divide-y divide-line-muted/80 border-t border-line-muted/80">
      {preSteps.map((s) => (
        <StepRow key={s.id} id={s.id} label={s.label} done={s.done} active={s.active && stage !== 'error'} />
      ))}

      <div title={upd.title} className="flex items-center justify-between gap-3 py-[4.5px] text-[10px]">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="font-num text-[9px] text-[#454545]">04</span>
          <span
            className={cn(
              'truncate',
              upd.tone === 'available'
                ? 'font-medium text-bull-bright'
                : upd.tone === 'done'
                  ? 'text-ink-secondary'
                  : upd.tone === 'active'
                    ? 'font-medium text-ink'
                    : 'text-ink-muted',
            )}
          >
            {upd.label}
          </span>
        </div>
        {upd.tone === 'available' && upd.releaseUrl ? (
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => void openExternalReleaseUrl(upd.releaseUrl!)}
            className="inline-flex shrink-0 items-center gap-0.5 font-num text-[9px] uppercase tracking-[0.06em] text-bull-bright hover:text-white cursor-pointer"
          >
            Release <ArrowUpRight className="h-2.5 w-2.5" />
          </button>
        ) : upd.tone === 'done' ? (
          <Check className="h-3 w-3 shrink-0 text-bull-bright" />
        ) : upd.tone === 'active' ? (
          <span className="h-[1.5px] w-3 shrink-0 animate-pulse bg-white" />
        ) : (
          <span className="h-[1px] w-1.5 shrink-0 bg-line-focus" />
        )}
      </div>

      <StepRow id={bridgeStep.id} label={bridgeStep.label} done={bridgeStep.done} active={bridgeStep.active && stage !== 'error'} />
    </div>
  );
}

function StepRow({ id, label, done, active }: { id: string; label: string; done: boolean; active: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-[4.5px] text-[10px]">
      <div className="flex items-center gap-2.5">
        <span className="font-num text-[9px] text-[#454545]">{id}</span>
        <span className={cn(done ? 'text-ink-secondary' : active ? 'font-medium text-ink' : 'text-ink-muted')}>
          {label}
        </span>
      </div>
      {done ? (
        <Check className="h-3 w-3 shrink-0 text-bull-bright" />
      ) : active ? (
        <span className="h-[1.5px] w-3 shrink-0 animate-pulse bg-white" />
      ) : (
        <span className="h-[1px] w-1.5 shrink-0 bg-line-focus" />
      )}
    </div>
  );
}
