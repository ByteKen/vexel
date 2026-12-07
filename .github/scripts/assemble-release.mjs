import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const out = {
    inDir: 'downloaded-artifacts',
    outDir: 'release-assets',
    version: '',
    tag: '',
    repo: 'ByteKen/vexel',
    notesFile: '',
    bridgeEa: 'bridge/VexelBridge.ex5',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const k = argv[i];
    const v = argv[i + 1] ?? '';
    if (k === '--in-dir') { out.inDir = v; i += 1; }
    else if (k === '--out-dir') { out.outDir = v; i += 1; }
    else if (k === '--version') { out.version = v.replace(/^v/i, ''); i += 1; }
    else if (k === '--tag') { out.tag = v; i += 1; }
    else if (k === '--repo') { out.repo = v; i += 1; }
    else if (k === '--notes-file') { out.notesFile = v; i += 1; }
    else if (k === '--bridge-ea') { out.bridgeEa = v; i += 1; }
  }
  if (!out.version || !out.tag) {
    throw new Error('Usage: node .github/scripts/assemble-release.mjs --version <ver> --tag <tag> [options]');
  }
  return out;
}

function walkFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkFiles(full));
    else if (entry.isFile()) results.push(full);
  }
  return results;
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

const opts = parseArgs(process.argv.slice(2));
fs.mkdirSync(opts.outDir, { recursive: true });

const baseUrl = `https://github.com/${opts.repo}/releases/download/${encodeURIComponent(opts.tag)}`;
const platforms = {};

for (const filePath of walkFiles(opts.inDir).sort()) {
  const name = path.basename(filePath);
  if (name.startsWith('platform-meta-') && name.endsWith('.json')) {
    const meta = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    for (const [key, entry] of Object.entries(meta.updater ?? {})) {
      if (entry?.file && entry?.signature) {
        platforms[key] = {
          signature: String(entry.signature).trim(),
          url: `${baseUrl}/${encodeURIComponent(entry.file)}`,
        };
      }
    }
    continue;
  }
  // Signatures are already embedded inside latest.json; keep standalone .sig files off the release page.
  if (name.endsWith('.sig')) continue;
  fs.copyFileSync(filePath, path.join(opts.outDir, name));
}

if (opts.bridgeEa && fs.existsSync(opts.bridgeEa)) {
  fs.copyFileSync(opts.bridgeEa, path.join(opts.outDir, path.basename(opts.bridgeEa)));
}

const orderedPlatforms = Object.fromEntries(
  Object.keys(platforms).sort().map((k) => [k, platforms[k]]),
);

if (Object.keys(orderedPlatforms).length > 0) {
  const notes = opts.notesFile && fs.existsSync(opts.notesFile)
    ? fs.readFileSync(opts.notesFile, 'utf8').trim()
    : `## What's new?\n\n- ✨ Release: ${opts.tag}`;
  const manifest = {
    version: opts.version,
    notes,
    pub_date: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    platforms: orderedPlatforms,
  };
  const json = `${JSON.stringify(manifest, null, 2)}\n`;
  fs.writeFileSync(path.join(opts.outDir, 'latest.json'), json, 'utf8');
  console.log('Generated latest.json for platforms:', Object.keys(orderedPlatforms).join(', '));
} else {
  console.log('No .sig updater signatures found — skipped latest.json generation.');
}

const finalFiles = fs.readdirSync(opts.outDir)
  .filter((n) => n !== 'SHA256SUMS.txt' && fs.statSync(path.join(opts.outDir, n)).isFile())
  .sort();

if (finalFiles.length === 0) {
  throw new Error('No release assets were assembled.');
}

const sums = finalFiles.map((name) => `${sha256File(path.join(opts.outDir, name))}  ${name}`).join('\n');
fs.writeFileSync(path.join(opts.outDir, 'SHA256SUMS.txt'), `${sums}\n`, 'utf8');
console.log(`Assembled ${finalFiles.length} release files + SHA256SUMS.txt`);
