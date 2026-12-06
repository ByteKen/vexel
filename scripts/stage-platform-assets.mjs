import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const out = { id: '', version: '', bundleDir: '', outDir: 'staged-assets' };
  for (let i = 0; i < argv.length; i += 1) {
    const k = argv[i];
    const v = argv[i + 1] ?? '';
    if (k === '--id') { out.id = v; i += 1; }
    else if (k === '--version') { out.version = v.replace(/^v/i, ''); i += 1; }
    else if (k === '--bundle-dir') { out.bundleDir = v; i += 1; }
    else if (k === '--out-dir') { out.outDir = v; i += 1; }
  }
  if (!out.id || !out.version || !out.bundleDir) {
    throw new Error('Usage: node scripts/stage-platform-assets.mjs --id <id> --version <ver> --bundle-dir <dir> [--out-dir <dir>]');
  }
  return out;
}

function findFirst(dir, predicate) {
  if (!fs.existsSync(dir)) return null;
  const entries = fs.readdirSync(dir).sort();
  for (const name of entries) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isFile() && predicate(name)) return full;
  }
  return null;
}

function stageFile(src, outDir, targetName) {
  const dst = path.join(outDir, targetName);
  fs.copyFileSync(src, dst);
  console.log(`staged: ${targetName} (${fs.statSync(dst).size} bytes)`);
  return targetName;
}

function stageWithOptionalSig(src, outDir, targetName, updaterKeys, updaterEntries) {
  if (!src) return;
  stageFile(src, outDir, targetName);
  const sigSrc = `${src}.sig`;
  if (fs.existsSync(sigSrc)) {
    stageFile(sigSrc, outDir, `${targetName}.sig`);
    const signature = fs.readFileSync(sigSrc, 'utf8').trim();
    for (const key of updaterKeys) {
      updaterEntries[key] = { file: targetName, signature };
    }
  }
}

const { id, version, bundleDir, outDir } = parseArgs(process.argv.slice(2));
fs.mkdirSync(outDir, { recursive: true });
const updater = {};

if (id === 'windows-x64') {
  const exe = findFirst(path.join(bundleDir, 'nsis'), (n) => n.endsWith('.exe'));
  const msi = findFirst(path.join(bundleDir, 'msi'), (n) => n.endsWith('.msi'));
  if (!exe && !msi) throw new Error(`No Windows installers found under ${bundleDir}`);
  stageWithOptionalSig(exe, outDir, `vexel-${version}_Windows_x64.exe`, ['windows-x86_64', 'windows-x86_64-nsis'], updater);
  stageWithOptionalSig(msi, outDir, `vexel-${version}_Windows_x64.msi`, ['windows-x86_64-msi'], updater);
} else if (id === 'macos-arm64' || id === 'macos-x64') {
  const arch = id === 'macos-arm64' ? 'arm64' : 'x64';
  const tauriKey = id === 'macos-arm64' ? 'darwin-aarch64' : 'darwin-x86_64';
  const dmg = findFirst(path.join(bundleDir, 'dmg'), (n) => n.endsWith('.dmg'));
  const appTar = findFirst(path.join(bundleDir, 'macos'), (n) => n.endsWith('.app.tar.gz'));
  if (!dmg && !appTar) throw new Error(`No macOS bundles found under ${bundleDir}`);
  if (dmg) stageFile(dmg, outDir, `vexel-${version}_MacOS_${arch}.dmg`);
  stageWithOptionalSig(appTar, outDir, `vexel-${version}_MacOS_${arch}.app.tar.gz`, [tauriKey], updater);
} else if (id === 'linux-x64' || id === 'linux-arm64') {
  const arch = id === 'linux-x64' ? 'x86_64' : 'arm64';
  const tauriKey = id === 'linux-x64' ? 'linux-x86_64' : 'linux-aarch64';
  const appImg = findFirst(path.join(bundleDir, 'appimage'), (n) => n.endsWith('.AppImage'));
  const deb = findFirst(path.join(bundleDir, 'deb'), (n) => n.endsWith('.deb'));
  if (!appImg && !deb) throw new Error(`No Linux bundles found under ${bundleDir}`);
  stageWithOptionalSig(appImg, outDir, `vexel-${version}_Linux_${arch}.AppImage`, [tauriKey], updater);
  if (deb) stageFile(deb, outDir, `vexel-${version}_Linux_${arch}.deb`);
} else {
  throw new Error(`Unknown platform id: ${id}`);
}

const metaPath = path.join(outDir, `platform-meta-${id}.json`);
fs.writeFileSync(metaPath, `${JSON.stringify({ id, updater }, null, 2)}\n`, 'utf8');
