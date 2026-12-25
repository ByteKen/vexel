import type { SessionOverlayConfig } from '@/lib/market/session-overlay-utils';

interface SessionOverlaySettingsTabProps {
  cfg: SessionOverlayConfig;
  onChange: (patch: Partial<SessionOverlayConfig>) => void;
}

const FIELD_CLS = 'h-[28px] w-[76px] rounded-[4px] border border-line bg-surface-deep px-2 font-num text-[11.5px] text-ink outline-none focus:border-line-focus';

/** Settings controls for native Session Killzones (Asia/London/NY) & Key Levels (PDH/PDL/PWH/PWL/DO/WO). */
export function SessionOverlaySettingsTab({ cfg, onChange }: SessionOverlaySettingsTabProps) {
  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
          Session Killzones (UTC)
        </h3>
        <CheckRow
          label="Asia Session"
          hint="00:00 – 07:00 UTC"
          dotColor="#38bdf8"
          checked={cfg.showAsia}
          onChange={(showAsia) => onChange({ showAsia })}
        />
        <CheckRow
          label="London Session"
          hint="07:00 – 12:00 UTC"
          dotColor="#a78bfa"
          checked={cfg.showLondon}
          onChange={(showLondon) => onChange({ showLondon })}
        />
        <CheckRow
          label="New York Session"
          hint="12:00 – 21:00 UTC"
          dotColor="#f59e0b"
          checked={cfg.showNewYork}
          onChange={(showNewYork) => onChange({ showNewYork })}
        />
        <CheckRow
          label="Session High / Low Rails"
          hint="Dotted range bounds"
          checked={cfg.showSessionRangeLines}
          onChange={(showSessionRangeLines) => onChange({ showSessionRangeLines })}
        />
        <div className="flex items-center justify-between pt-1">
          <div>
            <span className="block text-[11.5px] text-ink-secondary">Lookback Days</span>
            <span className="block text-[10px] text-ink-muted">Shaded sessions on intraday TFs</span>
          </div>
          <input
            type="number"
            min={1}
            max={15}
            value={cfg.lookbackDays}
            onChange={(e) => {
              const n = Math.round(Number(e.target.value));
              if (Number.isFinite(n) && n >= 1 && n <= 15) onChange({ lookbackDays: n });
            }}
            className={FIELD_CLS}
          />
        </div>
      </section>

      <div className="border-t border-line" />

      <section className="space-y-2">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
          Key Institutional Levels
        </h3>
        <CheckRow
          label="Previous Day High / Low"
          hint="PDH & PDL"
          dotColor="#f59e0b"
          checked={cfg.showPdhPdl}
          onChange={(showPdhPdl) => onChange({ showPdhPdl })}
        />
        <CheckRow
          label="Previous Week High / Low"
          hint="PWH & PWL"
          dotColor="#a78bfa"
          checked={cfg.showPwhPwl}
          onChange={(showPwhPwl) => onChange({ showPwhPwl })}
        />
        <CheckRow
          label="Daily & Weekly Open"
          hint="DO & WO"
          dotColor="#38bdf8"
          checked={cfg.showDailyWeeklyOpen}
          onChange={(showDailyWeeklyOpen) => onChange({ showDailyWeeklyOpen })}
        />
      </section>
    </div>
  );
}

function CheckRow({
  label, hint, dotColor, checked, onChange,
}: {
  label: string; hint: string; dotColor?: string; checked: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-[4px] py-0.5 cursor-pointer">
      <span className="flex min-w-0 items-center gap-2">
        {dotColor && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: dotColor }} />}
        <span className="min-w-0">
          <span className="block truncate text-[11.5px] text-ink">{label}</span>
          <span className="block truncate text-[10px] text-ink-muted">{hint}</span>
        </span>
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-3.5 w-3.5 shrink-0 accent-white cursor-pointer"
      />
    </label>
  );
}
