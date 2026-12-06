import { useEffect } from 'react';
import { LineStyle } from 'lightweight-charts';
import { CHART_THEME } from '@/constants/chart-theme';
import { conditionShortLabel } from '@/lib/alerts/alert-utils';
import { useAlertStore } from '@/stores/alert-state';
import { usePositionBarStore } from './position-bar-state';
import type { IPriceLine, ISeriesApi } from 'lightweight-charts';
import type { DerivedStructureDto, GhostSetupProposal } from '@/lib/bridge/agent-client';
import type { Position, SymbolCode } from '@/lib/market/market.types';

interface UseChartPriceLinesParams {
  series: ISeriesApi<'Candlestick'> | null;
  symbol: SymbolCode;
  positions: Position[];
  showAgentOverlay: boolean;
  showGhostSetup: boolean;
  structure: DerivedStructureDto | null;
  proposedGhost: GhostSetupProposal | null;
}

export function useChartPriceLines({
  series,
  symbol,
  positions,
  showAgentOverlay,
  showGhostSetup,
  structure,
  proposedGhost,
}: UseChartPriceLinesParams): void {
  const selectedPosId = usePositionBarStore((s) => s.selectedId);
  const draftSl = usePositionBarStore((s) => s.draftSl);
  const draftTp = usePositionBarStore((s) => s.draftTp);
  const alerts = useAlertStore((s) => s.alerts);

  useEffect(() => {
    if (!series) return;

    const lines: IPriceLine[] = [];
    const activePositions = positions.filter((p) => p.symbol === symbol);

    for (const pos of activePositions) {
      const isSelected = pos.id === selectedPosId;
      const effSl = isSelected && draftSl !== null ? draftSl : pos.sl;
      const effTp = isSelected && draftTp !== null ? draftTp : pos.tp;
      const slStaged = isSelected && draftSl !== null && draftSl !== pos.sl;
      const tpStaged = isSelected && draftTp !== null && draftTp !== pos.tp;
      const sideLabel = pos.side === 'LONG' ? 'BUY' : 'SELL';
      const isLong = pos.side === 'LONG';
      const entryLineColor = isSelected
        ? (isLong ? CHART_THEME.entryLong : CHART_THEME.entryShort)
        : (isLong ? 'rgba(8, 153, 129, 0.55)' : 'rgba(242, 54, 69, 0.55)');
      lines.push(
        series.createPriceLine({
          price: pos.entry,
          color: entryLineColor,
          axisLabelColor: isSelected ? (isLong ? '#0d3d34' : '#4a151b') : (isLong ? '#0b2621' : '#2d1115'),
          axisLabelTextColor: isLong ? '#4ad9bf' : '#ff7b86',
          lineWidth: isSelected ? 2 : 1,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: `${sideLabel} ${pos.lots.toFixed(2)}`,
        }),
      );
      if (effTp > 0) {
        lines.push(
          series.createPriceLine({
            price: effTp,
            color: tpStaged ? CHART_THEME.takeProfit : 'rgba(8, 153, 129, 0.65)',
            axisLabelColor: tpStaged ? CHART_THEME.takeProfit : '#0b2621',
            axisLabelTextColor: tpStaged ? '#ffffff' : '#4ad9bf',
            lineWidth: tpStaged ? 2 : 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: tpStaged ? 'TP · DRAG' : 'TP',
          }),
        );
      }
      if (effSl > 0) {
        lines.push(
          series.createPriceLine({
            price: effSl,
            color: slStaged ? CHART_THEME.stopLoss : 'rgba(242, 54, 69, 0.65)',
            axisLabelColor: slStaged ? CHART_THEME.stopLoss : '#2d1115',
            axisLabelTextColor: slStaged ? '#ffffff' : '#ff7b86',
            lineWidth: slStaged ? 2 : 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: slStaged ? 'SL · DRAG' : 'SL',
          }),
        );
      }
    }

    if (showAgentOverlay && structure) {
      if (structure.pdh && structure.pdh > 0) {
        lines.push(
          series.createPriceLine({
            price: structure.pdh,
            color: CHART_THEME.pdhLine,
            lineWidth: 1,
            lineStyle: LineStyle.LargeDashed,
            axisLabelVisible: true,
            title: 'PDH · BSL',
          }),
        );
      }
      if (structure.pdl && structure.pdl > 0) {
        lines.push(
          series.createPriceLine({
            price: structure.pdl,
            color: CHART_THEME.pdhLine,
            lineWidth: 1,
            lineStyle: LineStyle.LargeDashed,
            axisLabelVisible: true,
            title: 'PDL · SSL',
          }),
        );
      }
      const brk = structure.lastChoch ?? structure.lastBos;
      if (brk && brk.level > 0) {
        lines.push(
          series.createPriceLine({
            price: brk.level,
            color: brk.direction === 'UP' ? CHART_THEME.takeProfit : CHART_THEME.stopLoss,
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: `${brk.kind} ${brk.direction}`,
          }),
        );
      }
    }

    if (showGhostSetup && proposedGhost && proposedGhost.symbol === symbol) {
      lines.push(
        series.createPriceLine({
          price: proposedGhost.entry,
          color: CHART_THEME.ghostBorder,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `GHOST ${proposedGhost.side} ${proposedGhost.orderType}`,
        }),
        series.createPriceLine({
          price: proposedGhost.sl,
          color: 'rgba(242, 54, 69, 0.72)',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: 'GHOST SL',
        }),
        series.createPriceLine({
          price: proposedGhost.tp,
          color: 'rgba(8, 153, 129, 0.78)',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: 'GHOST TP',
        }),
      );
    }

    for (const al of alerts) {
      if (!al.enabled || al.symbol.toUpperCase() !== symbol.toUpperCase() || al.targetPrice <= 0) continue;
      lines.push(
        series.createPriceLine({
          price: al.targetPrice,
          color: 'rgba(229, 184, 75, 0.72)',
          axisLabelColor: '#3a2d0d',
          axisLabelTextColor: '#f4cf6a',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: al.name ? `ALERT · ${al.name}` : `ALERT ${conditionShortLabel(al.condition)}`,
        }),
      );
    }

    return () => {
      for (const line of lines) {
        try {
          series.removePriceLine(line);
        } catch {
          // Chart already disposed during symbol switch
        }
      }
    };
  }, [series, symbol, positions, alerts, selectedPosId, draftSl, draftTp, showAgentOverlay, showGhostSetup, structure, proposedGhost]);
}
