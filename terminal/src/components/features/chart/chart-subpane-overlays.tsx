import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createDefaultScriptUiPrefs,
  isVisibleOnTimeframe,
  subscribeVolumeReadout,
} from '@/lib/market/indicator-settings-utils';
import { useIndicatorSettingsStore } from '@/stores/indicator-settings-state';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { fmtSubpaneValue, SubpaneHeaderBar, summarizeSubpaneInputs } from './chart-subpane-bar';
import type { RefObject } from 'react';
import type { IChartApi } from 'lightweight-charts';
import type { SavedScript } from '@/lib/script/script.types';
import type { SubpaneRect } from './chart-subpane-bar';

interface ChartSubpaneOverlaysProps {
  wrapperRef: RefObject<HTMLDivElement | null>;
  containerRef: RefObject<HTMLDivElement | null>;
  chart: IChartApi | null;
}

type SubpaneEntry =
  | { key: 'volume'; paneIndex: number; kind: 'volume' }
  | { key: string; paneIndex: number; kind: 'script'; script: SavedScript };

/** Positions interactive legend pills and right-side pane controls over every active chart sub-pane. */
export function ChartSubpaneOverlays({ wrapperRef, containerRef, chart }: ChartSubpaneOverlaysProps) {
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const showVolume = useWorkspaceStore((s) => s.showVolume);
  const toggleVolume = useWorkspaceStore((s) => s.toggleVolume);
  const setBlotterTab = useWorkspaceStore((s) => s.setBlotterTab);
  const setBlotterHeight = useWorkspaceStore((s) => s.setBlotterHeight);

  const volCfg = useIndicatorSettingsStore((s) => s.volume);
  const scriptPrefs = useIndicatorSettingsStore((s) => s.scriptPrefs);
  const openSettings = useIndicatorSettingsStore((s) => s.openSettings);
  const updateVolume = useIndicatorSettingsStore((s) => s.updateVolume);
  const updateScriptPrefs = useIndicatorSettingsStore((s) => s.updateScriptPrefs);

  const scripts = useScriptStore((s) => s.scripts);
  const diagnostics = useScriptStore((s) => s.diagnostics);
  const toggleScriptEnabled = useScriptStore((s) => s.toggleScriptEnabled);
  const selectScript = useScriptStore((s) => s.selectScript);

  const [rects, setRects] = useState<Record<string, SubpaneRect>>({});
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const volValueRef = useRef<HTMLSpanElement>(null);

  const entries = useMemo<SubpaneEntry[]>(() => {
    const list: SubpaneEntry[] = [];
    const volMounted = showVolume && isVisibleOnTimeframe(volCfg.visibility, timeframe);
    if (volMounted) list.push({ key: 'volume', paneIndex: 1, kind: 'volume' });
    const basePane = volMounted ? 2 : 1;
    const paneScripts = scripts.filter(
      (s) => s.enabled && !s.overlay && diagnostics[s.id]?.ok === true && isVisibleOnTimeframe(scriptPrefs[s.id]?.visibility, timeframe),
    );
    paneScripts.forEach((script, idx) => list.push({ key: script.id, paneIndex: basePane + idx, kind: 'script', script }));
    return list;
  }, [showVolume, volCfg.visibility, timeframe, scripts, diagnostics, scriptPrefs]);

  const entrySig = entries.map((e) => `${e.key}@${e.paneIndex}`).join('|');

  const measurePanes = useCallback(() => {
    if (!chart || entries.length === 0) { setRects({}); return; }
    const wrap = wrapperRef.current;
    if (!wrap) return;
    const wrapTop = wrap.getBoundingClientRect().top;
    let panes;
    try { panes = chart.panes(); } catch { return; }
    const next: Record<string, SubpaneRect> = {};
    for (const e of entries) {
      const p = panes[e.paneIndex];
      if (!p) continue;
      const height = p.getHeight();
      const el = p.getHTMLElement();
      let top = 0;
      if (el) top = Math.round(el.getBoundingClientRect().top - wrapTop);
      else for (let i = 0; i < e.paneIndex; i += 1) top += (panes[i]?.getHeight() ?? 0) + 1;
      let rightInset = 64;
      try { rightInset = Math.max(54, Math.round(chart.priceScale('right', e.paneIndex).width())); } catch { /* fallback */ }
      next[e.key] = { top, height, rightInset };
    }
    setRects((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, [chart, entries, wrapperRef]);

  useEffect(() => {
    if (!chart || entries.length === 0) { setRects({}); return; }
    let rafId: number | null = null;
    const schedule = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => { rafId = null; measurePanes(); });
    };

    measurePanes();
    const t1 = window.setTimeout(measurePanes, 60);
    const t2 = window.setTimeout(measurePanes, 180);
    const ro = new ResizeObserver(schedule);
    if (containerRef.current) ro.observe(containerRef.current);
    const mo = new MutationObserver(schedule);
    if (containerRef.current) mo.observe(containerRef.current, { attributes: true, attributeFilter: ['style', 'height'], childList: true, subtree: true });
    window.addEventListener('pointerup', schedule);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener('pointerup', schedule);
    };
  }, [chart, containerRef, entrySig, measurePanes, entries.length]);

  const volRectReady = Boolean(rects.volume);
  useEffect(() => {
    if (!volRectReady) return;
    return subscribeVolumeReadout((r) => {
      const el = volValueRef.current;
      if (!el) return;
      el.textContent = r.volume !== null ? Math.round(r.volume).toString() : '—';
      el.style.color = r.rising ? volCfg.upColor : volCfg.downColor;
    });
  }, [volRectReady, volCfg.upColor, volCfg.downColor, volCfg.statusLineValue, entrySig]);

  if (!chart || entries.length === 0) return null;

  const openScriptCode = (scriptId: string) => {
    selectScript(scriptId);
    setBlotterTab('script');
    if (useWorkspaceStore.getState().blotterHeight < 268) setBlotterHeight(268);
  };

  const toggleExpand = (entry: SubpaneEntry) => {
    try {
      const pane = chart.panes()[entry.paneIndex];
      if (!pane) return;
      const nextExpanded = expandedKey === entry.key ? null : entry.key;
      pane.setStretchFactor(nextExpanded ? 0.52 : entry.kind === 'volume' ? 0.22 : 0.24);
      setExpandedKey(nextExpanded);
      window.requestAnimationFrame(measurePanes);
    } catch { /* disposed */ }
  };

  return (
    <>
      {entries.map((entry) => {
        const rect = rects[entry.key];
        if (!rect || rect.height < 22) return null;
        const isExpanded = expandedKey === entry.key;

        if (entry.kind === 'volume') {
          return (
            <SubpaneHeaderBar
              key={entry.key}
              rect={rect}
              title="Volumes"
              inputsText=""
              hidden={volCfg.hidden}
              isExpanded={isExpanded}
              valueNode={volCfg.statusLineValue ? <span ref={volValueRef} /> : null}
              onToggleHide={() => updateVolume({ hidden: !volCfg.hidden })}
              onOpenSettings={() => openSettings({ kind: 'volume' })}
              onToggleExpand={() => toggleExpand(entry)}
              onRemove={toggleVolume}
            />
          );
        }

        const scr = entry.script;
        const diag = diagnostics[scr.id];
        const prefs = scriptPrefs[scr.id] ?? createDefaultScriptUiPrefs();
        const label = diag?.ok && diag.shortTitle ? diag.shortTitle : scr.name;
        const visiblePlots = (diag?.plotMeta ?? []).filter((p) => (prefs.plotStyles[p.id]?.visible ?? p.visible)).slice(0, 4);
        return (
          <SubpaneHeaderBar
            key={entry.key}
            rect={rect}
            title={label}
            inputsText={prefs.statusLineInputs ? summarizeSubpaneInputs(diag?.inputs) : ''}
            badge={diag?.isStrategy ? 'SIM' : undefined}
            hidden={prefs.hidden}
            isExpanded={isExpanded}
            valueNode={
              prefs.statusLineValue && visiblePlots.length > 0 ? (
                <span className="inline-flex items-center gap-1.5">
                  {visiblePlots.map((p) => (
                    <span key={p.id} style={{ color: prefs.plotStyles[p.id]?.color ?? p.color }}>
                      {p.lastValue !== null ? fmtSubpaneValue(p.lastValue) : '—'}
                    </span>
                  ))}
                </span>
              ) : null
            }
            onToggleHide={() => updateScriptPrefs(scr.id, { hidden: !prefs.hidden })}
            onOpenSettings={() => openSettings({ kind: 'script', scriptId: scr.id })}
            onOpenCode={() => openScriptCode(scr.id)}
            onToggleExpand={() => toggleExpand(entry)}
            onRemove={() => toggleScriptEnabled(scr.id)}
          />
        );
      })}
    </>
  );
}
