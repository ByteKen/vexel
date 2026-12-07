import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCOPE_LABELS = {
  agent: 'Agent',
  alert: 'Alerts',
  alerts: 'Alerts',
  blotter: 'Blotter',
  bridge: 'Bridge',
  build: 'Build',
  calendar: 'Calendar',
  chart: 'Chart',
  ci: 'Release',
  deps: 'Dependencies',
  dock: 'Dock',
  docs: 'Docs',
  drawing: 'Drawings',
  drawings: 'Drawings',
  ea: 'Bridge',
  engine: 'Engine',
  fib: 'Drawings',
  journal: 'Journal',
  linux: 'Linux',
  macos: 'macOS',
  mcp: 'MCP',
  mt5: 'MT5',
  news: 'Calendar',
  order: 'Execution',
  orders: 'Execution',
  platform: 'Platform',
  release: 'Release',
  risk: 'Risk',
  settings: 'Settings',
  splash: 'Startup',
  tray: 'Tray',
  ui: 'UI',
  updater: 'Updater',
  watchlist: 'Watchlist',
  windows: 'Windows',
  wine: 'Wine',
};

const PRIORITY_ORDER = ['✨', '⚡', '🚨', '🗑️', '⬆️', '📝'];
const NOISE_RE = /^(merge\b|revert\s+"merge|wip\b|docs(\([^)]*\))?:|chore\(release\):|chore:\s*(release|bump|cut)\s+v?\d|release\s+v?\d)/i;
const CONV_RE = /^([a-z]+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/i;

function titleCase(raw) {
  const clean = raw.trim().toLowerCase();
  if (SCOPE_LABELS[clean]) return SCOPE_LABELS[clean];
  return clean
    .split(/[-_\s/]+/)
    .filter(Boolean)
    .map((part) => SCOPE_LABELS[part] ?? part[0].toUpperCase() + part.slice(1))
    .join(' ');
}

function classifyEmoji(type, summary) {
  const t = (type || '').toLowerCase();
  const s = summary.trim().toLowerCase();
  if (t === 'fix' || t === 'bug' || t === 'hotfix' || t === 'revert' || /^(fix|fixed|resolve|resolved|repair|prevent)\b/.test(s)) {
    return '🚨';
  }
  if (t === 'feat' || /^(add|added|implement|implemented|introduce|support|create|created)\b/.test(s)) {
    return '✨';
  }
  if (/^(remove|removed|drop|dropped|delete|deleted|strip|scrub)\b/.test(s)) {
    return '🗑️';
  }
  if (t === 'deps' || t === 'build' || t === 'ci' || /^(update|updated|upgrade|upgraded|bump|bumped|pin|pinned)\b/.test(s)) {
    return '⬆️';
  }
  if (t === 'docs') return '📝';
  return '⚡';
}

function inferArea(summary) {
  const s = summary.toLowerCase();
  if (/\b(macos|linux|wine|appimage|dmg)\b/.test(s)) return 'Platform';
  if (/\b(mt5|vexelbridge|bridge|pipe|ea)\b/.test(s)) return 'Bridge';
  if (/\b(journal|snapshot)\b/.test(s)) return 'Journal';
  if (/\b(alert|notification|toast)\b/.test(s)) return 'Alerts';
  if (/\b(calendar|news|forexfactory)\b/.test(s)) return 'Calendar';
  if (/\b(fib|gann|drawing|brush|vwap|volume profile|cursor)\b/.test(s)) return 'Drawings';
  if (/\b(chart|candle|price axis|viewport)\b/.test(s)) return 'Chart';
  if (/\b(mcp|agent|ghost setup)\b/.test(s)) return 'Agent';
  if (/\b(updater|update|changelog|release)\b/.test(s)) return 'Updater';
  if (/\b(splash|boot)\b/.test(s)) return 'Startup';
  if (/\b(tauri|rust|cargo|dependency|dependencies)\b/.test(s)) return 'Engine';
  return null;
}

function linkIssueRefs(text, repo) {
  if (!repo) return text;
  return text.replace(/(^|[\s(])#(\d+)\b/g, `$1[#$2](https://github.com/${repo}/issues/$2)`);
}

export function formatCommitBullet(subject, repo = 'ByteKen/vexel') {
  const clean = String(subject ?? '').trim().replace(/\s+/g, ' ');
  if (!clean || NOISE_RE.test(clean)) return null;

  let type = '';
  let area = null;
  let body = clean;

  const conv = CONV_RE.exec(clean);
  if (conv) {
    type = conv[1];
    area = conv[2] ? titleCase(conv[2]) : null;
    body = conv[4].trim();
  } else {
    const colon = /^([A-Za-z0-9 _/-]{2,24}):\s+(.+)$/.exec(clean);
    if (colon) {
      area = titleCase(colon[1]);
      body = colon[2].trim();
    }
  }

  body = body.replace(/\.+$/, '');
  if (!body) return null;
  body = body[0].toUpperCase() + body.slice(1);
  const emoji = classifyEmoji(type, body);
  const resolvedArea = area ?? inferArea(body);
  const linked = linkIssueRefs(body, repo);
  const line = resolvedArea ? `- ${emoji} ${resolvedArea}: ${linked}` : `- ${emoji} ${linked}`;
  return { emoji, line, dedupeKey: `${resolvedArea ?? ''}:${body.toLowerCase()}` };
}

export function extractCuratedSection(changelogMd, tag) {
  if (!changelogMd || !tag) return null;
  const ver = tag.replace(/^v/i, '');
  const escaped = ver.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const headingRe = new RegExp(`^##\\s+\\[?v?${escaped}\\]?(?:\\s|$|\\()`);
  const lines = changelogMd.replace(/\r\n/g, '\n').split('\n');
  let start = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (headingRe.test(lines[i].trim())) {
      start = i + 1;
      break;
    }
  }
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start; i < lines.length; i += 1) {
    if (/^##\s+/.test(lines[i].trim())) {
      end = i;
      break;
    }
  }
  const body = lines.slice(start, end).join('\n').trim();
  return body.length > 0 ? body : null;
}

export function buildReleaseChangelog({
  tag,
  subjects = [],
  repo = 'ByteKen/vexel',
  curatedMarkdown = null,
  mode = 'release',
  maxItems = 30,
}) {
  const footer =
    mode === 'release'
      ? `[Open an issue](https://github.com/${repo}/issues/new) · [First-launch guide](https://github.com/${repo}#downloads--unsigned-first-launch)`
      : `[Open an issue](https://github.com/${repo}/issues/new)`;

  const curated = extractCuratedSection(curatedMarkdown, tag);
  if (curated) {
    const hasHeading = /^#{1,3}\s+/m.test(curated);
    const section = hasHeading ? curated : `## What's new?\n\n${curated}`;
    return `${section}\n\n${footer}\n`;
  }

  const seen = new Set();
  const parsed = [];
  for (const subj of subjects) {
    const item = formatCommitBullet(subj, repo);
    if (!item || seen.has(item.dedupeKey)) continue;
    seen.add(item.dedupeKey);
    parsed.push(item);
    if (parsed.length >= maxItems) break;
  }

  parsed.sort((a, b) => PRIORITY_ORDER.indexOf(a.emoji) - PRIORITY_ORDER.indexOf(b.emoji));
  const bullets = parsed.length > 0
    ? parsed.map((p) => p.line).join('\n')
    : `- ✨ Release: ${tag || 'Latest build'}`;

  return `## What's new?\n\n${bullets}\n\n${footer}\n`;
}

function runGit(args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

function readGitSubjects(tag, explicitPrevTag) {
  try {
    const prevTag = explicitPrevTag || runGit(['tag', '--sort=-v:refname'])
      .split(/\r?\n/)
      .map((t) => t.trim())
      .find((t) => t && t !== tag);
    const range = prevTag ? `${prevTag}..HEAD` : 'HEAD';
    const raw = runGit(['log', range, '--no-merges', '--pretty=format:%s', '-n', '60']);
    return raw ? raw.split(/\r?\n/) : [];
  } catch {
    return [];
  }
}

function parseCliArgs(argv) {
  const opts = { tag: '', prevTag: '', repo: 'ByteKen/vexel', mode: 'release', out: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const next = argv[i + 1] ?? '';
    if (flag === '--tag') { opts.tag = next; i += 1; }
    else if (flag === '--prev-tag') { opts.prevTag = next; i += 1; }
    else if (flag === '--repo') { opts.repo = next; i += 1; }
    else if (flag === '--mode') { opts.mode = next; i += 1; }
    else if (flag === '--out') { opts.out = next; i += 1; }
  }
  return opts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = parseCliArgs(process.argv.slice(2));
  const curatedPath = path.resolve(process.cwd(), 'CHANGELOG.md');
  const curatedMarkdown = fs.existsSync(curatedPath) ? fs.readFileSync(curatedPath, 'utf8') : null;
  const subjects = readGitSubjects(opts.tag, opts.prevTag);
  const md = buildReleaseChangelog({
    tag: opts.tag,
    subjects,
    repo: opts.repo,
    curatedMarkdown,
    mode: opts.mode === 'updater' ? 'updater' : 'release',
  });
  if (opts.out) {
    fs.mkdirSync(path.dirname(path.resolve(opts.out)), { recursive: true });
    fs.writeFileSync(opts.out, md, 'utf8');
  } else {
    process.stdout.write(md);
  }
}
