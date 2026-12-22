import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptsDir, '..', '..');
const args = process.argv.slice(2);

if (process.platform === 'win32') {
  const cmdPath = path.join(scriptsDir, 'tauri-run.cmd');
  const res = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', cmdPath, ...args], {
    cwd: rootDir,
    stdio: 'inherit',
  });
  process.exit(res.status ?? 1);
}

const tauriBin = path.join(rootDir, 'node_modules', '.bin', 'tauri');
const env = { ...process.env };
if (process.platform === 'linux' && !env.APPIMAGE_EXTRACT_AND_RUN) {
  env.APPIMAGE_EXTRACT_AND_RUN = '1';
}
const res = spawnSync(tauriBin, args, {
  cwd: path.join(rootDir, 'engine'),
  env,
  stdio: 'inherit',
});
if (res.error) {
  console.error(`Failed to launch Tauri CLI at ${tauriBin}: ${res.error.message}`);
  process.exit(1);
}
process.exit(res.status ?? 1);
