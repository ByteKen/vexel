import fs from 'node:fs';

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
const tauri = JSON.parse(fs.readFileSync('engine/tauri.conf.json', 'utf8')).version;
const cargo = fs.readFileSync('engine/Cargo.toml', 'utf8').match(/^version\s*=\s*"([^"]+)"/m)?.[1];
if (!pkg || pkg !== tauri || pkg !== cargo) {
  throw new Error(`Version mismatch: package=${pkg} tauri=${tauri} cargo=${cargo}`);
}

const mq5 = fs.readFileSync('bridge/VexelBridge.mq5', 'utf8').match(/#property\s+version\s+"([^"]+)"/)?.[1];
const proto = fs.readFileSync('engine/src/domain/bridge_protocol.rs', 'utf8').match(/BUNDLED_EA_VERSION:\s*&str\s*=\s*"([^"]+)"/)?.[1];
if (!mq5 || mq5 !== proto) {
  throw new Error(`Bridge EA version mismatch: mq5=${mq5} bridge_protocol=${proto}`);
}

const refFull = process.env.REF_FULL || process.env.GITHUB_REF || '';
const refName = process.env.REF_NAME || process.env.GITHUB_REF_NAME || '';
if (refFull.startsWith('refs/tags/v')) {
  const tagVer = refName.replace(/^v/i, '');
  if (tagVer !== pkg) {
    throw new Error(`Git tag v${tagVer} does not match manifest version v${pkg}`);
  }
}

console.log(`Versions aligned: app v${pkg}, bridge EA v${mq5}`);
