export interface BrokerServerOption {
  server: string;
  broker: string;
}

function inferBrokerLabel(server: string): string {
  const prefix = server.split('-')[0]?.trim();
  return prefix && prefix.length >= 2 && prefix.toLowerCase() !== server.toLowerCase() ? prefix : 'MT5 Server';
}

/** Deduplicates, filters, and ranks server names detected from the user's local MT5 terminal. */
export function buildServerSuggestions(
  detectedServers: readonly string[],
  rawQuery: string,
): BrokerServerOption[] {
  const q = rawQuery.trim().toLowerCase();
  const seen = new Set<string>();
  const results: BrokerServerOption[] = [];

  for (const srv of detectedServers) {
    const clean = srv.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const broker = inferBrokerLabel(clean);
    if (q.length === 0 || key.includes(q) || broker.toLowerCase().includes(q)) {
      results.push({ server: clean, broker });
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
    results.sort((a, b) => rank(a) - rank(b));
  }

  return results;
}
