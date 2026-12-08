const NVSTLY_BASE = 'https://cdn.jsdelivr.net/gh/nvstly/icons@main';
const TICKER_FALLBACK_BASE = 'https://cdn.jsdelivr.net/gh/davidepalazzo/ticker-logos@master/ticker_icons';
const CRYPTO_SVG_BASE = 'https://cdn.jsdelivr.net/npm/cryptocurrency-icons@0.18.1/svg/color';

const BROKER_SUFFIX_RE = /(\.US|\.NAS|\.NASDAQ|\.NYSE|\.OQ|\.ARCX|\.CFD|_CFD|_TURBO|_MINI|_US|\.EQ|\.RAW|\.PRO|\.CASH|\.ECN|\.R|_I|MICRO|CASH|[#+]+)$/i;
const EXCHANGE_PREFIX_RE = /^(US|NAS|NASDAQ|NYSE)\./i;
const DESC_EXCHANGE_SUFFIX_RE = /\.(OQ|O|N|P|K|L|F|S|T|V|PA|DE|HE|AS|BR|MI|MC|SW|ST|CO|OL|TO|AX|HK|SI|US|UK|EU|NAS|NASDAQ|NYSE|CFD)$/i;
const CRYPTO_PAIR_RE = /^(?:1000)?([A-Z]{2,6})(USDT|USDC|USD|EUR|GBP|JPY|BTC|ETH)$/;
const VALID_TICKER_RE = /^[A-Z0-9]{1,6}(?:[.-][A-Z])?$/;

const resolvedCache = new Map<string, string | null>();
const failedUrls = new Set<string>();

/** Strips MT5 broker prefixes/suffixes (preserving real tickers like IBM/CRM/BRK.B). */
export function normalizeIconTicker(raw: string): string {
  const trimmed = raw.trim().replace(/^#+/, '').replace(EXCHANGE_PREFIX_RE, '');
  // Strip lowercase broker account suffix (`AAPLm`, `TSLAc`, `DOGEUSDm`) without touching `IBM`/`CRM`/`ARM`.
  const noLowerTag = trimmed.replace(/^([A-Z0-9]{2,10})[mcr]$/, '$1');
  let cur = noLowerTag.toUpperCase();
  for (let i = 0; i < 3; i += 1) {
    const next = cur.replace(BROKER_SUFFIX_RE, '');
    if (next === cur) break;
    cur = next;
  }
  return cur.replace(/\.+$/, '');
}

/**
 * Extracts the exchange ticker from an MT5 symbol description such as
 * `"NVIDIA Corp (NVDA.OQ)"`, `"Tesla Inc (TSLA.OQ)"`, `"Invitation Homes Inc (INVH.N)"`,
 * or `"Berkshire Hathaway (BRKb.N)"`.
 */
export function extractTickerFromDescription(description?: string): string {
  if (!description) return '';
  let lastToken = '';
  const re = /\(([A-Za-z0-9._-]{1,16})\)/g;
  for (let m = re.exec(description); m !== null; m = re.exec(description)) {
    lastToken = m[1];
  }
  if (!lastToken) return '';
  const withoutExch = lastToken.replace(DESC_EXCHANGE_SUFFIX_RE, '');
  // Convert Reuters class-share syntax `BRKb` -> `BRK.B`, `BFb` -> `BF.B`
  const classNorm = /^([A-Z]{2,4})([ab])$/.test(withoutExch)
    ? withoutExch.replace(/^([A-Z]{2,4})([ab])$/, (_, r: string, c: string) => `${r}.${c.toUpperCase()}`)
    : withoutExch.toUpperCase();
  const clean = normalizeIconTicker(classNorm);
  return VALID_TICKER_RE.test(clean) ? clean : '';
}

/** Resolves the best ticker key for icon lookup, preferring the description's exchange ticker when present. */
export function resolveIconTicker(rawSymbol: string, description?: string): string {
  return extractTickerFromDescription(description) || normalizeIconTicker(rawSymbol);
}

function appendTickerUrls(ticker: string, push: (url: string) => void): void {
  if (!ticker) return;
  const cryptoMatch = CRYPTO_PAIR_RE.exec(ticker);
  if (cryptoMatch) {
    const coin = cryptoMatch[1];
    push(`${NVSTLY_BASE}/crypto_icons/${coin}.png`);
    push(`${CRYPTO_SVG_BASE}/${coin.toLowerCase()}.svg`);
    push(`${NVSTLY_BASE}/ticker_icons/${coin}.png`);
    return;
  }
  if (!VALID_TICKER_RE.test(ticker)) return;
  const dashVariant = ticker.replace('.', '-');
  const dotVariant = ticker.replace('-', '.');
  push(`${NVSTLY_BASE}/ticker_icons/${dotVariant}.png`);
  if (dashVariant !== dotVariant) push(`${NVSTLY_BASE}/ticker_icons/${dashVariant}.png`);
  push(`${TICKER_FALLBACK_BASE}/${dotVariant}.png`);
  if (/^[A-Z]{2,6}$/.test(ticker)) {
    push(`${NVSTLY_BASE}/crypto_icons/${ticker}.png`);
    push(`${CRYPTO_SVG_BASE}/${ticker.toLowerCase()}.svg`);
  }
}

/** Builds ordered zero-key jsDelivr CDN icon URLs using description ticker first, then symbol code. */
export function getRemoteIconCandidates(rawSymbol: string, description?: string): string[] {
  const urls: string[] = [];
  const push = (url: string) => { if (!urls.includes(url)) urls.push(url); };
  const fromDesc = extractTickerFromDescription(description);
  const fromSym = normalizeIconTicker(rawSymbol);
  if (fromDesc) appendTickerUrls(fromDesc, push);
  if (fromSym && fromSym !== fromDesc) appendTickerUrls(fromSym, push);
  return urls;
}

export function getCachedIconUrl(key: string): string | null | undefined {
  return resolvedCache.get(key);
}

export function markIconResolved(key: string, url: string): void {
  resolvedCache.set(key, url);
}

export function markIconUrlFailed(url: string): void {
  failedUrls.add(url);
}

export function markIconExhausted(key: string): void {
  resolvedCache.set(key, null);
}

export function isIconUrlFailed(url: string): boolean {
  return failedUrls.has(url);
}

export function clearIconCache(): void {
  resolvedCache.clear();
  failedUrls.clear();
}
