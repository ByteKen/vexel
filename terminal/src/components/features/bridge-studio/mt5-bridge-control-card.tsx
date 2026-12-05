import { useState } from 'react';
import { Activity, Download, ExternalLink, EyeOff, Power, RefreshCw } from 'lucide-react';
import { StatusDot } from '@/components/ui/status-dot';
import { clearMarketDatasets } from '@/hooks/use-market-stream';
import { extractErrorMessage, mt5Client } from '@/lib/bridge/mt5-client';
import { useWorkspaceStore } from '@/stores/workspace-state';

export function Mt5BridgeControlCard({ onOpenConnect }: { onOpenConnect: () => void }) {
  const bridge = useWorkspaceStore((s) => s.bridge);
  const profile = useWorkspaceStore((s) => s.mt5Profile);
  const appendLog = useWorkspaceStore((s) => s.appendBridgeLog);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const runAction = async (label: string, fn: () => Promise<string>) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const msg = await fn();
      setStatusMsg(msg);
      appendLog('INFO', `${label}: ${msg}`);
    } catch (err) {
      const msg = extractErrorMessage(err);
      setStatusMsg(msg);
      appendLog('WARN', `${label}: ${msg}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <section className="rounded-[6px] border border-line bg-surface p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-muted pb-2.5">
          <div>
            <div className="flex items-center gap-2 text-[12px] font-semibold text-ink">
              <StatusDot tone={bridge.connected ? 'bull' : 'bear'} pulse={bridge.connected} />
              <span>{bridge.accountLabel}</span>
              <span className="font-num text-[10px] font-normal text-ink-muted">· {bridge.serverName}</span>
            </div>
            <div className="mt-0.5 font-num text-[10px] text-ink-muted">
              Supervisor: {bridge.supervisorState} · Transport: {bridge.transport}
              {bridge.managedPid ? ` · PID ${bridge.managedPid}` : ''}
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-line bg-surface-deep px-2.5 py-1 font-num text-[10px] font-medium text-ink">
            {bridge.connected ? 'MT5 LIVE' : bridge.supervisorState}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={onOpenConnect} className="inline-flex h-[28px] items-center gap-1.5 rounded-[4px] bg-white px-3 text-[10.5px] font-semibold text-black hover:bg-neutral-200 cursor-pointer">
            <Activity className="h-3 w-3" /> Account Login / Boot
          </button>
          <CtrlBtn disabled={busy} onClick={() => runAction('Ping', async () => `Round-trip probe ${(await mt5Client.ping()).toFixed(2)} ms`)}>
            <RefreshCw className="h-3 w-3" /> Test Round-Trip
          </CtrlBtn>
          <CtrlBtn disabled={busy} onClick={() => runAction('Install EA', async () => (mt5Client.isNative() ? `Installed at ${await mt5Client.installEa(profile.terminalPath)}` : 'Run `npm run tauri dev` to auto-copy VexelBridge.ex5.'))}>
            <Download className="h-3 w-3" /> Install VexelBridge.ex5
          </CtrlBtn>
          <CtrlBtn disabled={busy} onClick={() => runAction('Show MT5', async () => ((await mt5Client.showMt5Window()) ? 'Restored MT5 window' : 'No managed MT5 process active'))}>
            <ExternalLink className="h-3 w-3" /> Show MT5
          </CtrlBtn>
          <CtrlBtn disabled={busy} onClick={() => runAction('Hide MT5', async () => ((await mt5Client.minimizeMt5Window()) ? 'Hidden from desktop & taskbar' : 'No MT5 window found'))}>
            <EyeOff className="h-3 w-3" /> Hide MT5
          </CtrlBtn>
          <button
            type="button"
            disabled={busy}
            onClick={() => runAction('Stop MT5', async () => { await mt5Client.disconnectAccount(true); clearMarketDatasets(); return 'Stopped managed MT5 worker & cleared cached chart bars'; })}
            className="inline-flex h-[28px] items-center gap-1.5 rounded-[4px] border border-line bg-elevated px-2.5 text-[10.5px] text-bear-bright hover:border-bear/60 cursor-pointer"
          >
            <Power className="h-3 w-3" /> Stop Worker
          </button>
        </div>

        {bridge.supervisorError && (
          <div className="mt-2.5 rounded-[4px] border border-bear/60 bg-bear/14 px-2.5 py-1.5 font-num text-[10px] text-bear-bright">
            {bridge.supervisorError}
          </div>
        )}
        {statusMsg && (
          <div className="mt-2.5 rounded-[4px] border border-line-focus bg-surface-deep px-2.5 py-1.5 font-num text-[10px] text-ink-secondary">
            {statusMsg}
          </div>
        )}
      </section>

      <section className="rounded-[6px] border border-line bg-surface p-3.5 text-[10.5px]">
        <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
          Dual Transport Listeners (Active in Tauri Core)
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 font-num text-[10px]">
          <div className="rounded-[4px] border border-line bg-surface-deep p-2.5">
            <div className="font-sans font-semibold text-ink">Primary · Windows Named Pipe</div>
            <div className="mt-0.5 text-ink-secondary">{'\\\\.\\pipe\\vexel-mt5-bridge'}</div>
            <div className="mt-1 font-sans text-[9.5px] text-ink-muted">kernel32.dll (AllowDllImport=1 via INI) · no URL whitelist · &lt;0.3ms</div>
          </div>
          <div className="rounded-[4px] border border-line bg-surface-deep p-2.5">
            <div className="font-sans font-semibold text-ink">Fallback · Local TCP Socket</div>
            <div className="mt-0.5 text-ink-secondary">127.0.0.1:7410</div>
            <div className="mt-1 font-sans text-[9.5px] text-ink-muted">Zero-DLL MQL5 SocketConnect · allow 127.0.0.1 in MT5 options</div>
          </div>
        </div>
      </section>
    </div>
  );
}

function CtrlBtn({ disabled, onClick, children }: { disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-[28px] items-center gap-1.5 rounded-[4px] border border-line bg-elevated px-2.5 text-[10.5px] text-ink-secondary hover:text-ink cursor-pointer"
    >
      {children}
    </button>
  );
}
