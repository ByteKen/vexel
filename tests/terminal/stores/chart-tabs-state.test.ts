import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_CHART_TABS, useChartTabsStore } from '@/stores/chart-tabs-state';
import { useWorkspaceStore } from '@/stores/workspace-state';

describe('useChartTabsStore', () => {
  beforeEach(() => {
    useWorkspaceStore.setState({ symbol: 'GOLD', timeframe: '15m' });
    useChartTabsStore.setState({
      tabs: [{ id: 'tab-1', symbol: 'GOLD', timeframe: '15m' }],
      activeTabId: 'tab-1',
    });
  });

  it('adds tabs preserving per-tab symbol and timeframe and switches workspace on activate', () => {
    useChartTabsStore.getState().addTab('EURUSD', '1H');
    const st1 = useChartTabsStore.getState();
    expect(st1.tabs).toHaveLength(2);
    expect(useWorkspaceStore.getState().symbol).toBe('EURUSD');
    expect(useWorkspaceStore.getState().timeframe).toBe('1H');

    useChartTabsStore.getState().activateTab('tab-1');
    expect(useWorkspaceStore.getState().symbol).toBe('GOLD');
    expect(useWorkspaceStore.getState().timeframe).toBe('15m');
  });

  it('syncs external workspace symbol/timeframe changes onto the active tab only', () => {
    useChartTabsStore.getState().addTab('EURUSD', '1H');
    useChartTabsStore.getState().syncActiveTab('NAS100', '5m');
    const tabs = useChartTabsStore.getState().tabs;
    expect(tabs[0]).toMatchObject({ symbol: 'GOLD', timeframe: '15m' });
    expect(tabs[1]).toMatchObject({ symbol: 'NAS100', timeframe: '5m' });
  });

  it('keeps at least one tab open and activates neighbor when closing the active tab', () => {
    useChartTabsStore.getState().closeTab('tab-1');
    expect(useChartTabsStore.getState().tabs).toHaveLength(1);

    useChartTabsStore.getState().addTab('EURUSD', '1H');
    const secondId = useChartTabsStore.getState().activeTabId;
    useChartTabsStore.getState().closeTab(secondId);
    expect(useChartTabsStore.getState().tabs).toHaveLength(1);
    expect(useChartTabsStore.getState().activeTabId).toBe('tab-1');
    expect(useWorkspaceStore.getState().symbol).toBe('GOLD');
  });

  it('cycles tabs cleanly and respects MAX_CHART_TABS cap', () => {
    useChartTabsStore.getState().addTab('EURUSD', '1H');
    useChartTabsStore.getState().addTab('USDJPY', '4H');
    useChartTabsStore.getState().cycleTab(1);
    expect(useWorkspaceStore.getState().symbol).toBe('GOLD');
    useChartTabsStore.getState().cycleTab(-1);
    expect(useWorkspaceStore.getState().symbol).toBe('USDJPY');

    for (let i = 0; i < MAX_CHART_TABS + 4; i++) {
      useChartTabsStore.getState().addTab(`SYM${i}`, '15m');
    }
    expect(useChartTabsStore.getState().tabs.length).toBeLessThanOrEqual(MAX_CHART_TABS);
  });
});
