import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function parseArgs(argv) {
  const out = { id: '', version: '', bundleDir: '', releaseDir: '', outDir: 'staged-assets', requireSigned: false };
  for (let i = 0; i < argv.length; i += 1) {
    const k = argv[i];
    const v = argv[i + 1] ?? '';
    if (k === '--id') { out.id = v; i += 1; }
    else if (k === '--version') { out.version = v.replace(/^v/i, ''); i += 1; }
    else if (k === '--bundle-dir') { out.bundleDir = v; i += 1; }
    else if (k === '--release-dir') { out.releaseDir = v; i += 1; }
    else if (k === '--out-dir') { out.outDir = v; i += 1; }
    else if (k === '--require-signed') { out.requireSigned = true; }
  }
  if (!out.id || !out.version || !out.bundleDir) {
    throw new Error('Usage: node .github/scripts/stage-platform-assets.mjs --id <id> --version <ver> --bundle-dir <dir> [--release-dir <dir>] [--out-dir <dir>] [--require-signed]');
  }
  return out;
}

function findFirst(dir, predicate) {
  if (!fs.existsSync(dir)) return null;
  for (const name of fs.readdirSync(dir).sort()) {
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

/** Stages the update payload and records its minisign .sig for latest.json without uploading standalone .sig clutter. */
function stageUpdaterPayload(src, outDir, targetName, updaterKeys, updaterEntries, requireSigned = false) {
  if (!src) return;
  stageFile(src, outDir, targetName);
  const sigSrc = `${src}.sig`;
  if (fs.existsSync(sigSrc)) {
    const signature = fs.readFileSync(sigSrc, 'utf8').trim();
    if (!signature && requireSigned) throw new Error(`Empty updater signature file: ${sigSrc}`);
    for (const key of updaterKeys) {
      updaterEntries[key] = { file: targetName, signature };
    }
    console.log(`captured signature for ${targetName} -> latest.json (${updaterKeys.join(', ')})`);
  } else if (requireSigned) {
    throw new Error(`Missing required minisign signature for ${targetName} (${sigSrc})`);
  }
}

function populatePortableDir(stageDir, binSrc, binName) {
  fs.mkdirSync(path.join(stageDir, 'bridge'), { recursive: true });
  const dstBin = path.join(stageDir, binName);
  fs.copyFileSync(binSrc, dstBin);
  if (process.platform !== 'win32') fs.chmodSync(dstBin, 0o755);
  for (const ea of ['LICENSE', 'VexelBridge.ex5', 'VexelBridge.mq5']) {
    const src = path.resolve('bridge', ea);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(stageDir, 'bridge', ea));
  }
  for (const doc of ['LICENSE', 'NOTICE']) {
    const src = path.resolve(doc);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(stageDir, doc));
  }
}

function buildPortableArchive(releaseDir, binName, outDir, archiveName, format) {
  if (!releaseDir) return;
  const binSrc = path.join(releaseDir, binName);
  if (!fs.existsSync(binSrc)) {
    console.warn(`skip portable ${archiveName}: binary not found at ${binSrc}`);
    return;
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vexel-portable-'));
  try {
    const rootName = archiveName.replace(/\.(zip|tar\.gz)$/, '');
    const stageDir = path.join(tmp, rootName);
    populatePortableDir(stageDir, binSrc, binName);
    const dst = path.resolve(outDir, archiveName);
    const tarBin = process.platform === 'win32'
      ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
      : 'tar';
    if (format === 'zip') {
      if (process.platform === 'win32') {
        execFileSync(tarBin, ['-a', '-cf', dst, '-C', tmp, rootName], { stdio: 'inherit' });
      } else {
        execFileSync('zip', ['-qr', dst, rootName], { cwd: tmp, stdio: 'inherit' });
      }
    } else {
      execFileSync(tarBin, ['-czf', dst, '-C', tmp, rootName], { stdio: 'inherit' });
    }
    console.log(`staged portable: ${archiveName} (${fs.statSync(dst).size} bytes)`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const { id, version, bundleDir, releaseDir, outDir, requireSigned } = parseArgs(process.argv.slice(2));
fs.mkdirSync(outDir, { recursive: true });
const updater = {};

if (id === 'windows-x64') {
  const exe = findFirst(path.join(bundleDir, 'nsis'), (n) => n.endsWith('.exe'));
  const msi = findFirst(path.join(bundleDir, 'msi'), (n) => n.endsWith('.msi'));
  if (!exe && !msi) throw new Error(`No Windows installers found under ${bundleDir}`);
  stageUpdaterPayload(exe, outDir, `vexel-${version}_Windows_x64.exe`, ['windows-x86_64', 'windows-x86_64-nsis'], updater, requireSigned);
  stageUpdaterPayload(msi, outDir, `vexel-${version}_Windows_x64.msi`, ['windows-x86_64-msi'], updater, requireSigned);
  buildPortableArchive(releaseDir, 'vexel.exe', outDir, `vexel-${version}_Windows_x64.zip`, 'zip');
} else if (id === 'macos-arm64' || id === 'macos-x64') {
  const arch = id === 'macos-arm64' ? 'arm64' : 'x64';
  const tauriKey = id === 'macos-arm64' ? 'darwin-aarch64' : 'darwin-x86_64';
  const dmg = findFirst(path.join(bundleDir, 'dmg'), (n) => n.endsWith('.dmg'));
  const appTar = findFirst(path.join(bundleDir, 'macos'), (n) => n.endsWith('.app.tar.gz'));
  if (!dmg && !appTar) throw new Error(`No macOS bundles found under ${bundleDir}`);
  if (dmg) stageFile(dmg, outDir, `vexel-${version}_MacOS_${arch}.dmg`);
  stageUpdaterPayload(appTar, outDir, `vexel-${version}_MacOS_${arch}.app.tar.gz`, [tauriKey], updater, requireSigned);
} else if (id === 'linux-x64' || id === 'linux-arm64') {
  const arch = id === 'linux-x64' ? 'x86_64' : 'arm64';
  const tauriKey = id === 'linux-x64' ? 'linux-x86_64-appimage' : 'linux-aarch64-appimage';
  const appImg = findFirst(path.join(bundleDir, 'appimage'), (n) => n.endsWith('.AppImage'));
  const deb = findFirst(path.join(bundleDir, 'deb'), (n) => n.endsWith('.deb'));
  if (!appImg && !deb) throw new Error(`No Linux bundles found under ${bundleDir}`);
  stageUpdaterPayload(appImg, outDir, `vexel-${version}_Linux_${arch}.AppImage`, [tauriKey], updater, requireSigned);
  if (deb) stageFile(deb, outDir, `vexel-${version}_Linux_${arch}.deb`);
  buildPortableArchive(releaseDir, 'vexel', outDir, `vexel-${version}_Linux_${arch}.tar.gz`, 'tar.gz');
} else {
  throw new Error(`Unknown platform id: ${id}`);
}
if (requireSigned && Object.keys(updater).length === 0) {
  throw new Error(`--require-signed was set for ${id}, but no signed updater payload was captured.`);
}

const metaPath = path.join(outDir, `platform-meta-${id}.json`);
fs.writeFileSync(metaPath, `${JSON.stringify({ id, updater }, null, 2)}\n`, 'utf8');
