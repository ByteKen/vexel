import { agentClient } from '@/lib/bridge/agent-client';
import { mt5Client } from '@/lib/bridge/mt5-client';
import {
  loadAutoBootMt5,
  loadCloseToTray,
  saveAutoBootMt5,
  saveCloseToTray,
} from '@/lib/persistence/mt5-accounts-storage';
import { applyUiScale, loadUiScale } from '@/lib/persistence/ui-scale-storage';
import { useAgentStore } from '@/stores/agent-state';
import { useChartAppearanceStore } from '@/stores/chart-appearance-state';
import { useChatStore } from '@/stores/chat-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { AgentStreamConfig } from '@/lib/bridge/agent-client';
import type { AiChatConfig, AiProviderId } from '@/lib/chat/chat.types';
import type { ChartPanMode } from '@/lib/market/market.types';
import type { ChartAppearanceConfig } from '@/stores/chart-appearance-state';

export type SettingsChangeSection = 'Appearance' | 'Workspace' | 'AI & Agent';

export interface EditableChatConfig {
  provider: AiProviderId;
  model: string;
  customBaseUrl: string;
  customInstructions: string;
}

export interface EditableMcpTriggers {
  onBarClose: boolean;
  onLevelTouch: boolean;
  onFill: boolean;
  onSpreadSpike: boolean;
  onBos: boolean;
}

export interface SettingsSnapshot {
  appearance: ChartAppearanceConfig;
  chartPanMode: ChartPanMode;
  uiScale: number;
  autoBootMt5: boolean;
  closeToTray: boolean;
  autostart: boolean | null;
  chatConfig: EditableChatConfig;
  mcpTriggers: EditableMcpTriggers;
}

export function pickEditableChatConfig(cfg: AiChatConfig): EditableChatConfig {
  return {
    provider: cfg.provider,
    model: cfg.model,
    customBaseUrl: cfg.customBaseUrl,
    customInstructions: cfg.customInstructions,
  };
}

export function pickEditableMcpTriggers(cfg: AgentStreamConfig): EditableMcpTriggers {
  return {
    onBarClose: cfg.onBarClose,
    onLevelTouch: cfg.onLevelTouch,
    onFill: cfg.onFill,
    onSpreadSpike: cfg.onSpreadSpike,
    onBos: cfg.onBos,
  };
}

export function captureSettingsSnapshot(autostart: boolean | null): SettingsSnapshot {
  return {
    appearance: { ...useChartAppearanceStore.getState().appearance },
    chartPanMode: useWorkspaceStore.getState().chartPanMode,
    uiScale: loadUiScale(),
    autoBootMt5: loadAutoBootMt5(),
    closeToTray: loadCloseToTray(),
    autostart,
    chatConfig: pickEditableChatConfig(useChatStore.getState().config),
    mcpTriggers: pickEditableMcpTriggers(useAgentStore.getState().telemetry.config),
  };
}

function shallowEqualRecord<T extends object>(a: T, b: T): boolean {
  const keys = Object.keys(a) as (keyof T)[];
  for (const key of keys) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

export function diffSettingsSnapshot(
  baseline: SettingsSnapshot,
  current: SettingsSnapshot,
): SettingsChangeSection[] {
  const changed: SettingsChangeSection[] = [];

  if (!shallowEqualRecord(baseline.appearance, current.appearance)) {
    changed.push('Appearance');
  }

  const autostartChanged =
    baseline.autostart !== null &&
    current.autostart !== null &&
    baseline.autostart !== current.autostart;
  const workspaceChanged =
    baseline.chartPanMode !== current.chartPanMode ||
    Math.round(baseline.uiScale * 100) !== Math.round(current.uiScale * 100) ||
    baseline.autoBootMt5 !== current.autoBootMt5 ||
    baseline.closeToTray !== current.closeToTray ||
    autostartChanged;

  if (workspaceChanged) {
    changed.push('Workspace');
  }

  const aiChanged =
    !shallowEqualRecord(baseline.chatConfig, current.chatConfig) ||
    !shallowEqualRecord(baseline.mcpTriggers, current.mcpTriggers);

  if (aiChanged) {
    changed.push('AI & Agent');
  }

  return changed;
}

export function formatChangedSections(sections: readonly SettingsChangeSection[]): string {
  if (sections.length === 0) return '';
  if (sections.length === 1) return sections[0];
  if (sections.length === 2) return `${sections[0]} and ${sections[1]}`;
  return `${sections.slice(0, -1).join(', ')}, and ${sections[sections.length - 1]}`;
}

export async function restoreSettingsSnapshot(
  baseline: SettingsSnapshot,
  current: SettingsSnapshot,
): Promise<void> {
  if (!shallowEqualRecord(baseline.appearance, current.appearance)) {
    useChartAppearanceStore.getState().updateAppearance(baseline.appearance);
  }

  if (baseline.chartPanMode !== current.chartPanMode) {
    useWorkspaceStore.getState().setChartPanMode(baseline.chartPanMode);
  }

  if (Math.round(baseline.uiScale * 100) !== Math.round(current.uiScale * 100)) {
    applyUiScale(baseline.uiScale, 'user');
  }

  if (baseline.autoBootMt5 !== current.autoBootMt5) {
    saveAutoBootMt5(baseline.autoBootMt5);
  }

  if (baseline.closeToTray !== current.closeToTray) {
    saveCloseToTray(baseline.closeToTray);
    void mt5Client.setCloseToTray(baseline.closeToTray).catch(() => {});
  }

  if (
    baseline.autostart !== null &&
    current.autostart !== null &&
    baseline.autostart !== current.autostart
  ) {
    try {
      await mt5Client.setAutostart(baseline.autostart);
      const cur = useWorkspaceStore.getState().mt5Profile;
      useWorkspaceStore.getState().saveMt5Profile({ ...cur, autoStartOnBoot: baseline.autostart });
    } catch {
      // Ignore native autostart rollback failures outside release builds
    }
  }

  if (!shallowEqualRecord(baseline.chatConfig, current.chatConfig)) {
    await useChatStore.getState().updateConfig(baseline.chatConfig);
  }

  if (!shallowEqualRecord(baseline.mcpTriggers, current.mcpTriggers)) {
    const nextMcp: AgentStreamConfig = {
      ...useAgentStore.getState().telemetry.config,
      ...baseline.mcpTriggers,
    };
    useAgentStore.getState().setConfig(nextMcp);
    void agentClient.updateConfig(nextMcp);
  }
}
