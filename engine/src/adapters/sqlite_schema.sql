PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;

CREATE TABLE IF NOT EXISTS drawings (
    id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    kind TEXT NOT NULL,
    pinned INTEGER NOT NULL DEFAULT 0,
    payload_json TEXT NOT NULL,
    updated_at_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_drawings_symbol ON drawings(symbol);
CREATE INDEX IF NOT EXISTS idx_drawings_pinned ON drawings(pinned);

CREATE TABLE IF NOT EXISTS trade_history (
    id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    side TEXT NOT NULL,
    lots REAL NOT NULL,
    entry REAL NOT NULL,
    exit REAL NOT NULL,
    realized_pnl REAL NOT NULL,
    r_multiple REAL NOT NULL,
    closed_at_utc TEXT NOT NULL,
    note TEXT
);

CREATE TABLE IF NOT EXISTS journal_entries (
    id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    tag TEXT NOT NULL,
    grade TEXT NOT NULL,
    bias TEXT NOT NULL,
    note TEXT NOT NULL,
    pinned_drawings INTEGER NOT NULL DEFAULT 0,
    created_at_utc TEXT NOT NULL,
    title TEXT,
    outcome TEXT,
    screenshot_data_url TEXT,
    updated_at_utc TEXT
);
