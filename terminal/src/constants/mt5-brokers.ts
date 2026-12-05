export interface BrokerServerOption {
  server: string;
  broker: string;
  detected: boolean;
}

interface BrokerGroup {
  broker: string;
  servers: readonly string[];
}

export const MT5_BROKER_DIRECTORY: readonly BrokerGroup[] = [
  { broker: 'MetaQuotes', servers: ['MetaQuotes-Demo'] },
  {
    broker: 'XM Global',
    servers: [
      'XMGlobal-MT5',
      'XMGlobal-MT5 2',
      'XMGlobal-MT5 3',
      'XMGlobal-MT5 4',
      'XMGlobal-MT5 5',
      'XMGlobal-MT5 6',
      'XMGlobal-MT5 7',
      'XMGlobal-MT5 8',
    ],
  },
  {
    broker: 'IC Markets',
    servers: [
      'ICMarketsSC-Demo',
      'ICMarketsSC-MT5',
      'ICMarketsSC-MT5-2',
      'ICMarketsSC-MT5-4',
      'ICMarketsEU-MT5',
      'ICMarketsEU-MT5-2',
    ],
  },
  {
    broker: 'Exness',
    servers: [
      'Exness-MT5Trial',
      'Exness-MT5Trial2',
      'Exness-MT5Trial6',
      'Exness-MT5Real',
      'Exness-MT5Real2',
      'Exness-MT5Real6',
      'Exness-MT5Real11',
    ],
  },
  {
    broker: 'FTMO',
    servers: ['FTMO-Demo', 'FTMO-Demo2', 'FTMO-Server', 'FTMO-Server2', 'FTMO-Server3', 'FTMO-Server4'],
  },
  {
    broker: 'Pepperstone',
    servers: ['Pepperstone-Demo', 'Pepperstone-MT5-Live01', 'PepperstoneUK-Demo', 'PepperstoneUK-Live'],
  },
  { broker: 'FundedNext', servers: ['FundedNext-Server', 'FundedNext-Server 2'] },
  { broker: 'Funding Pips', servers: ['FundingPips-Trade'] },
  { broker: 'The5ers', servers: ['FivePercentOnline-Real'] },
  { broker: 'Alpha Capital', servers: ['AlphaCapitalGroup-Live'] },
  { broker: 'Vantage', servers: ['VantageInternational-Demo', 'VantageInternational-Live'] },
  { broker: 'FP Markets', servers: ['FPMarkets-Demo', 'FPMarkets-Live'] },
  { broker: 'Tickmill', servers: ['Tickmill-Demo', 'Tickmill-Live'] },
  { broker: 'Eightcap', servers: ['Eightcap-Demo', 'Eightcap-Live'] },
  { broker: 'HFM', servers: ['HFM-Demo', 'HFM-Live'] },
  { broker: 'RoboForex', servers: ['RoboForex-ECN', 'RoboForex-Pro'] },
  { broker: 'FBS', servers: ['FBS-Demo', 'FBS-Real'] },
  { broker: 'OctaFX', servers: ['OctaFX-Demo', 'OctaFX-Real'] },
  { broker: 'OANDA', servers: ['OANDA-Demo-1', 'OANDA-Live-1'] },
  { broker: 'Blueberry Markets', servers: ['BlueberryMarkets-Demo', 'BlueberryMarkets-Live'] },
  { broker: 'PU Prime', servers: ['PUPrime-Demo', 'PUPrime-Live'] },
  { broker: 'Deriv', servers: ['Deriv-Demo', 'Deriv-Server'] },
];

const SERVER_TO_BROKER = new Map<string, string>(
  MT5_BROKER_DIRECTORY.flatMap((g) => g.servers.map((s) => [s.toLowerCase(), g.broker] as const)),
);

function inferBrokerLabel(server: string): string {
  const exact = SERVER_TO_BROKER.get(server.toLowerCase());
  if (exact) return exact;
  const prefix = server.split('-')[0]?.trim();
  return prefix && prefix.length >= 2 ? prefix : 'MT5 Server';
}

export function buildServerSuggestions(
  detectedServers: readonly string[],
  rawQuery: string,
): { detected: BrokerServerOption[]; directory: BrokerServerOption[] } {
  const q = rawQuery.trim().toLowerCase();
  const seen = new Set<string>();
  const detected: BrokerServerOption[] = [];
  const directory: BrokerServerOption[] = [];

  const matches = (server: string, broker: string) =>
    q.length === 0 || server.toLowerCase().includes(q) || broker.toLowerCase().includes(q);

  for (const srv of detectedServers) {
    const clean = srv.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const broker = inferBrokerLabel(clean);
    if (matches(clean, broker)) {
      detected.push({ server: clean, broker, detected: true });
    }
  }

  for (const group of MT5_BROKER_DIRECTORY) {
    for (const srv of group.servers) {
      const key = srv.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      if (matches(srv, group.broker)) {
        directory.push({ server: srv, broker: group.broker, detected: false });
      }
    }
  }

  if (q.length > 0) {
    const rank = (opt: BrokerServerOption) => {
      const s = opt.server.toLowerCase();
      const b = opt.broker.toLowerCase();
      if (s === q) return 0;
      if (s.startsWith(q)) return 1;
      if (b.startsWith(q)) return 2;
      return 3;
    };
    detected.sort((a, b) => rank(a) - rank(b));
    directory.sort((a, b) => rank(a) - rank(b));
  }

  return { detected, directory };
}
