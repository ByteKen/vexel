import { useState } from 'react';
import { ArrowLeft, ArrowRight, Lock, Scale, ShieldAlert } from 'lucide-react';
import { LEGAL_CONSENT_VERSION } from '@/lib/persistence/legal-consent-storage';

type LegalDocView = 'summary' | 'terms' | 'privacy';

interface BootConsentCardProps {
  onAccept: () => void;
}

/** First-launch Terms of Use, Risk Disclosure & Privacy Policy card aligned with Vexel legal docs. */
export function BootConsentCard({ onAccept }: BootConsentCardProps) {
  const [doc, setDoc] = useState<LegalDocView>('summary');

  return (
    <div
      data-no-drag="true"
      onMouseDown={(e) => e.stopPropagation()}
      className="mt-5 w-full max-w-[468px] rounded-[12px] border border-white/12 bg-black/55 p-4 text-left shadow-[0_24px_64px_rgba(0,0,0,0.65)] backdrop-blur-xl"
    >
      {doc === 'summary' ? (
        <>
          <div className="space-y-3 text-[11px] leading-relaxed text-ink-secondary">
            <NoticeRow
              icon={<Lock className="h-3.5 w-3.5 text-sky-400" />}
              title="Local-first & zero telemetry"
              body="Zero accounts, cloud sync, or trackers. Charts, journal, and credentials stay in local storage and your OS vault; AI calls go only to providers you configure."
            />
            <NoticeRow
              icon={<ShieldAlert className="h-3.5 w-3.5 text-amber-400" />}
              title="High risk & no financial advice"
              body="Local MT5 client only — not a broker or adviser. Validate on a demo account first; AI Chat & MCP (:7420) are strictly read-only Ghost Setups."
            />
            <NoticeRow
              icon={<Scale className="h-3.5 w-3.5 text-indigo-300" />}
              title="Open-source & as-is"
              body="Desktop app licensed GPL-3.0-only; VexelBridge EA licensed Apache-2.0. Provided “as is” without warranty; verify broker and prop-firm rules."
            />
          </div>

          <div className="mt-4 flex flex-col gap-3 border-t border-white/10 pt-3.5">
            <p className="text-center text-[10.5px] leading-snug text-ink-muted">
              By continuing, you confirm you are 18+ and agree to Vexel&apos;s{' '}
              <button
                type="button"
                onClick={() => setDoc('terms')}
                className="text-ink-secondary underline decoration-white/30 underline-offset-2 transition-colors hover:text-white cursor-pointer"
              >
                Terms of Use
              </button>{' '}
              and{' '}
              <button
                type="button"
                onClick={() => setDoc('privacy')}
                className="text-ink-secondary underline decoration-white/30 underline-offset-2 transition-colors hover:text-white cursor-pointer"
              >
                Privacy Policy
              </button>
              .
            </p>

            <button
              type="button"
              onClick={onAccept}
              className="inline-flex h-[34px] w-full items-center justify-center gap-1.5 rounded-[7px] bg-white px-4 text-[12px] font-semibold text-black shadow-[0_4px_20px_rgba(255,255,255,0.14)] transition-all hover:bg-neutral-100 active:scale-[0.99] cursor-pointer"
            >
              <span>Accept &amp; Continue</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-col">
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
            <button
              type="button"
              onClick={() => setDoc('summary')}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-secondary transition-colors hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-3 w-3" />
              <span>Back</span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDoc(doc === 'terms' ? 'privacy' : 'terms')}
                className="font-num text-[9.5px] text-sky-300/85 hover:text-white cursor-pointer"
              >
                {doc === 'terms' ? 'Privacy Policy →' : '← Terms of Use'}
              </button>
              <span className="font-num text-[9.5px] uppercase tracking-[0.06em] text-ink-muted">
                {LEGAL_CONSENT_VERSION}
              </span>
            </div>
          </div>

          <div className="mt-2.5 max-h-[188px] space-y-2 overflow-y-auto pr-1 text-[10.5px] leading-relaxed text-ink-secondary">
            {doc === 'terms' ? (
              <>
                <p>
                  <strong className="text-ink">1. Eligibility &amp; Scope:</strong> Covers the Vexel desktop app
                  (<code className="font-num text-[9.5px]">com.vexel.terminal</code>), <code className="font-num text-[9.5px]">VexelBridge</code> EA, and local MCP/WS servers. You confirm you are 18+ (or legal market age in your jurisdiction). Vexel is strictly client-side software — not a broker, custodian, or investment adviser.
                </p>
                <p>
                  <strong className="text-ink">2. Open-Source Licensing:</strong> Desktop app &amp; UI are licensed{' '}
                  <strong className="text-ink">GPL-3.0-only</strong> (Copyright © 2026 ByteKen); standalone{' '}
                  <code className="font-num text-[9.5px]">VexelBridge.mq5/.ex5</code> is licensed <strong className="text-ink">Apache-2.0</strong>. Vexel name and icons remain reserved under GPL-3.0 §7(e). MetaTrader 5 and Wine/CrossOver are not bundled.
                </p>
                <p>
                  <strong className="text-ink">3. Risk, Demo Validation &amp; Compliance:</strong> Leveraged trading carries high risk of capital loss; nothing in Vexel (charts, structure, Pine scripts, backtests, Bar Replay SIM, or AI Ghost Setups) is financial advice. Validate all execution and sizing on a demo account first and verify your broker / prop-firm rules.
                </p>
                <p>
                  <strong className="text-ink">4. MT5 Supervision &amp; AI/MCP:</strong> Connecting authorizes local terminal discovery, EA deployment, managed launch/shutdown, and direct broker orders controlled by MT5. Local risk guards are client-side only. AI Chat &amp; MCP (<code className="font-num text-[9.5px]">:7420</code>) are strictly read-only/Ghost-only and cannot place live orders.
                </p>
                <p>
                  <strong className="text-ink">5. As-Is Warranty &amp; Liability:</strong> Provided strictly &ldquo;as is&rdquo; without warranty under GPL-3.0 §§15–16 and Apache-2.0 §§7–8. Maintainers bear zero liability for trading losses, slippage, disconnects, or API charges.
                </p>
              </>
            ) : (
              <>
                <p>
                  <strong className="text-ink">1. Zero Telemetry &amp; Zero Accounts:</strong> Vexel operates no backend servers, cloud sync, user accounts, analytics, cookies, or crash trackers. You never submit identity, brokerage balances, positions, or prompts to Vexel.
                </p>
                <p>
                  <strong className="text-ink">2. Local Storage:</strong> Drawings, trade history, and journal entries reside locally in SQLite (<code className="font-num text-[9.5px]">vexel.db</code>), alongside <code className="font-num text-[9.5px]">alerts.json</code>, <code className="font-num text-[9.5px]">ai_chat_config.json</code>, <code className="font-num text-[9.5px]">snapshots/</code>, and non-secret WebView preferences.
                </p>
                <p>
                  <strong className="text-ink">3. OS Credential Vault &amp; .ini Shredding:</strong> MT5 passwords and BYOK AI keys are stored exclusively in Windows Credential Manager, macOS Keychain, or Linux Secret Service — never in SQLite or JSON. Temporary MT5 launch <code className="font-num text-[9.5px]">.ini</code> files are zero-overwritten and deleted after handshake or shutdown.
                </p>
                <p>
                  <strong className="text-ink">4. Outbound Network Inventory:</strong> Aside from MT5&apos;s direct broker feed, Vexel only connects externally for (1) Google Fonts, (2) jsDelivr symbol/provider icons, (3) GitHub Releases signed update checks, and (4) strictly opt-in BYOK AI providers, SSRF-guarded Web Research, or local speech model downloads.
                </p>
                <p>
                  <strong className="text-ink">5. Loopback &amp; Erasure:</strong> Bridge (<code className="font-num text-[9.5px]">:7410</code>) and read-only MCP/WS (<code className="font-num text-[9.5px]">:7420/:7421</code>) bind only to <code className="font-num text-[9.5px]">127.0.0.1</code> — never expose them publicly. You retain full local export and wipe control (<code className="font-num text-[9.5px]">github.com/ByteKen/vexel</code>).
                </p>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onAccept}
            className="mt-3.5 inline-flex h-[32px] w-full items-center justify-center gap-1.5 rounded-[7px] bg-white px-4 text-[11.5px] font-semibold text-black transition-colors hover:bg-neutral-100 cursor-pointer"
          >
            <span>Accept &amp; Continue</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

function NoticeRow({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="flex items-start gap-2.5 text-left">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <p className="min-w-0 flex-1 text-left">
        <span className="font-medium text-ink">{title}: </span>
        <span className="text-ink-secondary">{body}</span>
      </p>
    </div>
  );
}
