import { useEffect } from 'react';
import { ArrowUpRight, CheckCircle2, Download, Info, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { VexelMark } from '@/components/ui/vexel-mark';
import { platformLabel } from '@/lib/platform';
import { VEXEL_GITHUB_REPO } from '@/lib/updates/update-check-utils';
import { openExternalReleaseUrl } from '@/lib/updates/updater-client';
import { cn } from '@/lib/utils';
import { useUpdateStore } from '@/stores/update-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { SETTINGS_FOCUS_RING, SettingsSection } from './settings-primitives';

export function AboutTabView() {
  const eaVersion = useWorkspaceStore((s) => s.bridge.eaVersion);
  const bundledEaVersion = useWorkspaceStore((s) => s.bridge.bundledEaVersion);
  const closeSettingsModal = useWorkspaceStore((s) => s.closeSettingsModal);
  const appVersion = useUpdateStore((s) => s.appVersion);
  const tauriVersion = useUpdateStore((s) => s.tauriVersion);
  const checking = useUpdateStore((s) => s.checking);
  const outcome = useUpdateStore((s) => s.outcome);
  const skippedVersion = useUpdateStore((s) => s.skippedVersion);
  const initRuntimeVersions = useUpdateStore((s) => s.initRuntimeVersions);
  const checkForUpdates = useUpdateStore((s) => s.checkForUpdates);
  const openModal = useUpdateStore((s) => s.openModal);
  const clearSkipped = useUpdateStore((s) => s.clearSkipped);

  useEffect(() => {
    void initRuntimeVersions();
  }, [initRuntimeVersions]);

  const handleViewChangelog = () => {
    clearSkipped();
    closeSettingsModal();
    openModal();
  };

  return (
    <div className="flex flex-col gap-3.5">
      <SettingsSection className="p-4" padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[7px] border border-line-focus bg-surface">
              <VexelMark className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[14px] font-semibold tracking-[0.02em] text-ink">Vexel</span>
                <span className="rounded-[3px] border border-line bg-surface px-1.5 py-0.5 font-num text-[10px] font-medium text-ink-secondary">
                  v{appVersion}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Local-first MetaTrader 5 charting, risk execution &amp; AI/MCP trading workstation.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={checking}
            onClick={() => void checkForUpdates('manual')}
            className={cn(
              'inline-flex h-[30px] items-center gap-1.5 rounded-[4px] bg-white px-3 text-[11px] font-semibold text-black transition-colors hover:bg-neutral-200 disabled:opacity-60 cursor-pointer',
              SETTINGS_FOCUS_RING,
            )}
          >
            {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            <span>{checking ? 'Checking…' : 'Check for Updates'}</span>
          </button>
        </div>

        {outcome && (
          <div role="status" aria-live="polite" className="mt-3 rounded-[5px] border border-line bg-surface px-3 py-2.5 text-[11px]">
            {outcome.status === 'update-available' && (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-bull-bright">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Update available: v{outcome.latest}
                    {skippedVersion === outcome.latest && (
                      <span className="rounded-[3px] border border-line px-1.5 py-0.5 font-num text-[9.5px] font-normal text-ink-muted">
                        SKIPPED
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleViewChangelog}
                      className={cn(
                        'inline-flex h-[26px] items-center gap-1 rounded-[4px] border border-bull/50 bg-bull/14 px-2.5 font-num text-[10px] font-semibold text-bull-bright transition-colors hover:bg-bull/22 cursor-pointer',
                        SETTINGS_FOCUS_RING,
                      )}
                    >
                      {outcome.canInstallInApp && <Download className="h-3 w-3" />}
                      {outcome.canInstallInApp ? 'Notes & Install' : 'View Changelog'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void openExternalReleaseUrl(outcome.url)}
                      className={cn(
                        'inline-flex h-[26px] items-center gap-0.5 rounded-[4px] border border-line px-2 font-num text-[10px] text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer',
                        SETTINGS_FOCUS_RING,
                      )}
                    >
                      GitHub <ArrowUpRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                {outcome.updaterNote && (
                  <p className="text-[10.5px] text-ink-muted">{outcome.updaterNote}</p>
                )}
              </div>
            )}

            {outcome.status === 'up-to-date' && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-ink-secondary">
                <span className="inline-flex items-center gap-1.5 text-bull-bright">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  You&apos;re up to date (v{outcome.current})
                </span>
                <span className="font-num text-[10px] text-ink-muted">Checked {outcome.checkedAt}</span>
              </div>
            )}

            {outcome.status === 'no-releases' && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-ink-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-bull-bright" />
                  Running v{outcome.current} · No newer public release published yet.
                </span>
                <span className="font-num text-[10px] text-ink-muted">Checked {outcome.checkedAt}</span>
              </div>
            )}

            {outcome.status === 'error' && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-warn">
                <span className="inline-flex items-center gap-1.5">
                  <Info className="h-3.5 w-3.5 shrink-0" />
                  {outcome.message}
                </span>
                <span className="font-num text-[10px] text-ink-muted">{outcome.checkedAt}</span>
              </div>
            )}
          </div>
        )}
      </SettingsSection>

      <SettingsSection title="Build & Runtime" padded={false}>
        <div className="divide-y divide-line-muted text-[11px]">
          <InfoRow label="Application Version" value={`v${appVersion}`} mono />
          <InfoRow label="Desktop Runtime" value={tauriVersion ? `Tauri v${tauriVersion} · Rust Core` : 'Web Preview'} mono />
          <InfoRow label="Platform" value={`${platformLabel()} · Windows / macOS / Linux`} mono />
          <InfoRow label="MT5 Bridge EA" value={`VexelBridge v${eaVersion ?? bundledEaVersion ?? '1.47'}`} mono />
          <InfoRow label="Context Engine" value="vexel.market_context.v2 (deterministic)" mono />
          <InfoRow label="License" value="GPL-3.0-only (see LICENSE & NOTICE)" mono />
          <div className="flex items-center justify-between gap-3 px-3.5 py-2">
            <span className="text-ink-muted">Charting Engine</span>
            <button
              type="button"
              onClick={() => void openExternalReleaseUrl('https://www.tradingview.com/')}
              className={cn(
                'inline-flex min-h-[26px] items-center gap-1 rounded-[4px] px-1 font-num text-[10.5px] text-ink-secondary transition-colors hover:text-ink cursor-pointer',
                SETTINGS_FOCUS_RING,
              )}
            >
              TradingView Lightweight Charts™
              <ArrowUpRight className="h-3 w-3" />
            </button>
          </div>
          <div className="flex items-center justify-between gap-3 px-3.5 py-2">
            <span className="text-ink-muted">Source Repository</span>
            <button
              type="button"
              onClick={() => void openExternalReleaseUrl(`https://github.com/${VEXEL_GITHUB_REPO}`)}
              className={cn(
                'inline-flex min-h-[26px] items-center gap-1 rounded-[4px] px-1 font-num text-[10.5px] text-ink-secondary transition-colors hover:text-ink cursor-pointer',
                SETTINGS_FOCUS_RING,
              )}
            >
              github.com/{VEXEL_GITHUB_REPO}
              <ArrowUpRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      </SettingsSection>

      <div className="flex items-start gap-2 rounded-[6px] border border-line bg-surface-deep px-3.5 py-2.5 text-[10.5px] leading-relaxed text-ink-muted">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink" />
        <span>
          Local-first architecture: zero Vexel accounts, zero telemetry, OS keychain credential vault, and strictly read-only MCP/AI isolation. Outbound network calls are limited to Google Fonts, optional jsDelivr ticker/model icons, GitHub Releases update checks, your configured BYOK AI provider (and optional web research), and one-time Hugging Face download if you enable offline Moonshine voice dictation.
        </span>
      </div>

      <p className="px-1 text-[10px] leading-relaxed text-ink-muted">
        Charting powered by TradingView Lightweight Charts™ (Copyright © 2023 TradingView, Inc., Apache-2.0). Vexel is an independent open-source project and is not affiliated with or endorsed by MetaQuotes Ltd., TradingView, Inc., or any broker. Trading involves substantial risk of loss; software is provided &ldquo;AS IS&rdquo; without warranty.
      </p>
    </div>
  );
}

function InfoRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2">
      <span className="text-ink-muted">{label}</span>
      <span className={mono ? 'font-num text-[10.5px] text-ink' : 'text-ink'}>{value}</span>
    </div>
  );
}
