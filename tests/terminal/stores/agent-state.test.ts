import { beforeEach, describe, expect, it } from 'vitest';
import { useAgentStore } from '@/stores/agent-state';
import type { GhostSetupProposal } from '@/lib/bridge/agent-client';

function makeGhost(overrides: Partial<GhostSetupProposal> = {}): GhostSetupProposal {
  return {
    id: 'ghost-1',
    symbol: 'GOLD',
    side: 'LONG',
    orderType: 'LIMIT',
    entry: 3625.0,
    sl: 3618.0,
    tp: 3646.0,
    lots: 0.25,
    riskReward: 3.0,
    rationale: 'OB retest after sweep',
    source: 'mcp',
    createdAtUtc: '2026-12-25T02:00:00Z',
    ...overrides,
  };
}

describe('useAgentStore ghost proposal modal lifecycle', () => {
  beforeEach(() => {
    useAgentStore.setState({
      proposedGhost: null,
      ghostModalOpen: false,
      lastModalGhostId: null,
    });
  });

  it('auto-opens modal for new MCP proposals and avoids re-opening after close on telemetry polls', () => {
    const ghost = makeGhost({ id: 'ghost-mcp-1', source: 'mcp' });
    useAgentStore.getState().receiveGhostProposal(ghost);
    expect(useAgentStore.getState().ghostModalOpen).toBe(true);
    expect(useAgentStore.getState().proposedGhost?.id).toBe('ghost-mcp-1');

    useAgentStore.getState().closeGhostModal();
    expect(useAgentStore.getState().ghostModalOpen).toBe(false);
    expect(useAgentStore.getState().proposedGhost?.id).toBe('ghost-mcp-1');

    const baseTelemetry = useAgentStore.getState().telemetry;
    useAgentStore.getState().setTelemetry({ ...baseTelemetry, activeGhost: ghost });
    expect(useAgentStore.getState().ghostModalOpen).toBe(false);

    const newer = makeGhost({ id: 'ghost-mcp-2', source: 'mcp' });
    useAgentStore.getState().setTelemetry({ ...baseTelemetry, activeGhost: newer });
    expect(useAgentStore.getState().ghostModalOpen).toBe(true);
    expect(useAgentStore.getState().proposedGhost?.id).toBe('ghost-mcp-2');
  });

  it('does not pop up the center modal for embedded AI Chat proposals that already use the chat dock card', () => {
    const chatGhost = makeGhost({ id: 'ghost-chat-1', source: 'ai-chat' });
    useAgentStore.getState().receiveGhostProposal(chatGhost);
    expect(useAgentStore.getState().proposedGhost?.id).toBe('ghost-chat-1');
    expect(useAgentStore.getState().ghostModalOpen).toBe(false);
  });

  it('closes the modal when dismissed or cleared', () => {
    useAgentStore.getState().receiveGhostProposal(makeGhost({ id: 'ghost-mcp-3', source: 'mcp' }));
    expect(useAgentStore.getState().ghostModalOpen).toBe(true);

    useAgentStore.getState().setProposedGhost(null);
    expect(useAgentStore.getState().proposedGhost).toBeNull();
    expect(useAgentStore.getState().ghostModalOpen).toBe(false);
  });
});
