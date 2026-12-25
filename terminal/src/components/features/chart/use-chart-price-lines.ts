import { useEffect } from 'react';
import { LineStyle } from 'lightweight-charts';
import { CHART_THEME } from '@/constants/chart-theme';
import { conditionShortLabel } from '@/lib/alerts/alert-utils';
import { useAlertStore } from '@/stores/alert-state';
import { usePositionBarStore } from './position-bar-state';
import type { IPriceLine, ISeriesApi } from 'lightweight-charts';
import type { GhostSetupProposal } from '@/lib/bridge/agent-client';
import type { Position, SymbolCode } from '@/lib/market/market.types';

interface UseChartPriceLinesParams {
  series: ISeriesApi<'Candlestick'> | null;
  symbol: SymbolCode;
  positions: Position[];
  showGhostSetup: boolean;
  proposedGhost: GhostSetupProposal | null;
}

export function useChartPriceLines({
  series,
  symbol,
  positions,
  showGhostSetup,
  proposedGhost,
}: UseChartPriceLinesParams): void {
  const selectedPosId = usePositionBarStore((s) => s.selectedId);
  const hoveredPosId = usePositionBarStore((s) => s.hoveredId);
  const draftSl = usePositionBarStore((s) => s.draftSl);
  const draftTp = usePositionBarStore((s) => s.draftTp);
  const alerts = useAlertStore((s) => s.alerts);

  useEffect(() => {
    if (!series) return;

    const lines: IPriceLine[] = [];
    const activePositions = positions.filter((p) => p.symbol === symbol);
    const anySelected = Boolean(selectedPosId && activePositions.some((p) => p.id === selectedPosId));

    for (const pos of activePositions) {
      const isSelected = pos.id === selectedPosId;
      const isHovered = pos.id === hoveredPosId;
      const dimmed = anySelected && !isSelected && !isHovered;
      const effSl = isSelected && draftSl !== null ? draftSl : pos.sl;
      const effTp = isSelected && draftTp !== null ? draftTp : pos.tp;
      const slStaged = isSelected && draftSl !== null && draftSl !== pos.sl;
      const tpStaged = isSelected && draftTp !== null && draftTp !== pos.tp;
      const isLong = pos.side === 'LONG';
      const entryLineColor = isSelected
        ? (isLong ? CHART_THEME.entryLong : CHART_THEME.entryShort)
        : isHovered
          ? (isLong ? 'rgba(8, 153, 129, 0.85)' : 'rgba(242, 54, 69, 0.85)')
          : dimmed
            ? (isLong ? 'rgba(8, 153, 129, 0.28)' : 'rgba(242, 54, 69, 0.28)')
            : (isLong ? 'rgba(8, 153, 129, 0.58)' : 'rgba(242, 54, 69, 0.58)');
      lines.push(
        series.createPriceLine({
          price: pos.entry,
          color: entryLineColor,
          axisLabelColor: isSelected ? (isLong ? '#0d3d34' : '#4a151b') : (isLong ? '#0b2621' : '#2d1115'),
          axisLabelTextColor: isLong ? '#4ad9bf' : '#ff7b86',
          lineWidth: isSelected ? 2 : 1,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: '',
        }),
      );
      if (effTp > 0) {
        lines.push(
          series.createPriceLine({
            price: effTp,
            color: tpStaged ? CHART_THEME.takeProfit : dimmed ? 'rgba(8, 153, 129, 0.25)' : 'rgba(8, 153, 129, 0.62)',
            axisLabelColor: tpStaged ? CHART_THEME.takeProfit : '#0b2621',
            axisLabelTextColor: tpStaged ? '#ffffff' : '#4ad9bf',
            lineWidth: tpStaged ? 2 : 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: '',
          }),
        );
      }
      if (effSl > 0) {
        lines.push(
          series.createPriceLine({
            price: effSl,
            color: slStaged ? CHART_THEME.stopLoss : dimmed ? 'rgba(242, 54, 69, 0.25)' : 'rgba(242, 54, 69, 0.62)',
            axisLabelColor: slStaged ? CHART_THEME.stopLoss : '#2d1115',
            axisLabelTextColor: slStaged ? '#ffffff' : '#ff7b86',
            lineWidth: slStaged ? 2 : 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: '',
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
  }, [series, symbol, positions, alerts, selectedPosId, hoveredPosId, draftSl, draftTp, showGhostSetup, proposedGhost]);
}
