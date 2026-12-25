import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  buildReleaseChangelog,
  extractCuratedSection,
  formatCommitBullet,
} from '../../.github/scripts/generate-changelog.mjs';

describe('release changelog and staging scripts', () => {
  it('formats conventional and plain commits into clean emoji area bullets', () => {
    assert.equal(
      formatCommitBullet('feat(chart): add rotated rectangle and arc drawings')?.line,
      '- ✨ Chart: Add rotated rectangle and arc drawings',
    );
    assert.equal(
      formatCommitBullet('fix(journal): capture drawings on chart PNG #42')?.line,
      '- 🚨 Journal: Capture drawings on chart PNG [#42](https://github.com/ByteKen/tavi/issues/42)',
    );
    assert.equal(
      formatCommitBullet('chore(deps): bump tauri to 2.12.7')?.line,
      '- ⬆️ Dependencies: Bump tauri to 2.12.7',
    );
    assert.equal(formatCommitBullet('Merge pull request #12 from ByteKen/main'), null);
    assert.equal(formatCommitBullet('chore(release): release v0.2.0'), null);
    assert.equal(formatCommitBullet('docs(readme): refresh feature highlights'), null);
    assert.equal(formatCommitBullet('docs: clarify macOS first-launch steps'), null);
  });

  it('orders bullets cleanly and prefers curated CHANGELOG.md sections when present', () => {
    const auto = buildReleaseChangelog({
      tag: 'v0.2.0',
      subjects: [
        'fix(journal): fixed missing drawings in snapshots',
        'feat(macos): added ad-hoc signed dmg bundles',
        'bump rust toolchain dependencies',
      ],
      mode: 'release',
    });
    assert.ok(auto.startsWith("## What's new?\n\n"));
    assert.ok(auto.indexOf('✨ macOS:') < auto.indexOf('🚨 Journal:'));
    assert.ok(auto.indexOf('🚨 Journal:') < auto.indexOf('⬆️ Engine:'));
    assert.ok(auto.includes('[Open an issue](https://github.com/ByteKen/tavi/issues/new)'));
    assert.ok(auto.includes('#downloads--unsigned-first-launch'));

    const md = '# Changelog\n\n## [v0.2.0]\n- ⚡ Bridge: Auto-install EA on boot\n\n## [v0.1.0]\n- ✨ Initial\n';
    assert.equal(extractCuratedSection(md, 'v0.2.0'), '- ⚡ Bridge: Auto-install EA on boot');
    const curated = buildReleaseChangelog({ tag: 'v0.2.0', curatedMarkdown: md, mode: 'updater' });
    assert.ok(curated.includes('- ⚡ Bridge: Auto-install EA on boot'));
    assert.ok(!curated.includes('Initial'));
  });

  it('stages clean platform filenames and assembles merged latest.json + SHA256SUMS.txt', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tavi-rel-test-'));
    try {
      const winBundle = path.join(tmp, 'win-bundle');
      const macBundle = path.join(tmp, 'mac-bundle');
      const macX64Bundle = path.join(tmp, 'mac-x64-bundle');
      const linBundle = path.join(tmp, 'lin-bundle');
      const linArmBundle = path.join(tmp, 'lin-arm-bundle');
      for (const sub of [
        [winBundle, 'nsis'], [winBundle, 'msi'],
        [macBundle, 'dmg'], [macBundle, 'macos'],
        [macX64Bundle, 'dmg'], [macX64Bundle, 'macos'],
        [linBundle, 'appimage'], [linBundle, 'deb'],
        [linArmBundle, 'appimage'], [linArmBundle, 'deb'],
      ]) {
        fs.mkdirSync(path.join(sub[0], sub[1]), { recursive: true });
      }

      fs.writeFileSync(path.join(winBundle, 'nsis', 'Tavi_0.2.0_x64-setup.exe'), 'win-exe');
      fs.writeFileSync(path.join(winBundle, 'nsis', 'Tavi_0.2.0_x64-setup.exe.sig'), 'SIG_WIN');
      fs.writeFileSync(path.join(winBundle, 'msi', 'Tavi_0.2.0_x64_en-US.msi'), 'win-msi');
      fs.writeFileSync(path.join(winBundle, 'msi', 'Tavi_0.2.0_x64_en-US.msi.sig'), 'SIG_MSI');
      fs.writeFileSync(path.join(winBundle, 'tavi.exe'), 'raw-win-bin');
      fs.writeFileSync(path.join(macBundle, 'dmg', 'Tavi_0.2.0_aarch64.dmg'), 'mac-dmg');
      fs.writeFileSync(path.join(macBundle, 'macos', 'Tavi.app.tar.gz'), 'mac-tar');
      fs.writeFileSync(path.join(macBundle, 'macos', 'Tavi.app.tar.gz.sig'), 'SIG_MAC_ARM');
      fs.writeFileSync(path.join(macX64Bundle, 'dmg', 'Tavi_0.2.0_x64.dmg'), 'mac-x64-dmg');
      fs.writeFileSync(path.join(macX64Bundle, 'macos', 'Tavi.app.tar.gz'), 'mac-x64-tar');
      fs.writeFileSync(path.join(macX64Bundle, 'macos', 'Tavi.app.tar.gz.sig'), 'SIG_MAC_X64');
      fs.writeFileSync(path.join(linBundle, 'appimage', 'Tavi_0.2.0_amd64.AppImage'), 'lin-app');
      fs.writeFileSync(path.join(linBundle, 'appimage', 'Tavi_0.2.0_amd64.AppImage.sig'), 'SIG_LIN_X64');
      fs.writeFileSync(path.join(linBundle, 'deb', 'Tavi_0.2.0_amd64.deb'), 'lin-deb');
      fs.writeFileSync(path.join(linBundle, 'tavi'), 'raw-lin-bin');
      fs.writeFileSync(path.join(linArmBundle, 'appimage', 'Tavi_0.2.0_aarch64.AppImage'), 'lin-arm');
      fs.writeFileSync(path.join(linArmBundle, 'appimage', 'Tavi_0.2.0_aarch64.AppImage.sig'), 'SIG_LIN_ARM');
      fs.writeFileSync(path.join(linArmBundle, 'deb', 'Tavi_0.2.0_arm64.deb'), 'lin-arm-deb');
      fs.writeFileSync(path.join(linArmBundle, 'tavi'), 'raw-lin-arm-bin');

      const dlDir = path.join(tmp, 'downloaded');
      for (const [id, dir] of [
        ['windows-x64', winBundle],
        ['macos-arm64', macBundle],
        ['macos-x64', macX64Bundle],
        ['linux-x64', linBundle],
        ['linux-arm64', linArmBundle],
      ]) {
        execFileSync(process.execPath, [
          '.github/scripts/stage-platform-assets.mjs',
          '--id', id, '--version', '0.2.0', '--bundle-dir', dir, '--release-dir', dir,
          '--out-dir', path.join(dlDir, `tavi-${id}`),
        ]);
      }

      const notesPath = path.join(tmp, 'notes.md');
      fs.writeFileSync(notesPath, "## What's new?\n\n- ✨ Platform: Added macOS and Linux\n");
      const outDir = path.join(tmp, 'release');
      execFileSync(process.execPath, [
        '.github/scripts/assemble-release.mjs',
        '--in-dir', dlDir, '--out-dir', outDir, '--version', '0.2.0',
        '--tag', 'v0.2.0', '--notes-file', notesPath, '--bridge-ea', 'bridge/TaviBridge.ex5',
      ]);

      const files = fs.readdirSync(outDir).sort();
      for (const expected of [
        'SHA256SUMS.txt', 'TaviBridge.ex5', 'latest.json',
        'tavi-0.2.0_Linux_arm64.AppImage', 'tavi-0.2.0_Linux_arm64.deb', 'tavi-0.2.0_Linux_arm64.tar.gz',
        'tavi-0.2.0_Linux_x86_64.AppImage', 'tavi-0.2.0_Linux_x86_64.deb', 'tavi-0.2.0_Linux_x86_64.tar.gz',
        'tavi-0.2.0_MacOS_arm64.app.tar.gz', 'tavi-0.2.0_MacOS_arm64.dmg',
        'tavi-0.2.0_MacOS_x64.app.tar.gz', 'tavi-0.2.0_MacOS_x64.dmg',
        'tavi-0.2.0_Windows_x64.exe', 'tavi-0.2.0_Windows_x64.msi', 'tavi-0.2.0_Windows_x64.zip',
      ]) {
        assert.ok(files.includes(expected), `missing ${expected}`);
      }
      assert.ok(!files.some((f) => f.startsWith('platform-meta-') || f.endsWith('.sig')));

      const latest = JSON.parse(fs.readFileSync(path.join(outDir, 'latest.json'), 'utf8'));
      assert.equal(latest.version, '0.2.0');
      assert.deepEqual(Object.keys(latest.platforms), [
        'darwin-aarch64', 'darwin-x86_64', 'linux-aarch64-appimage', 'linux-x86_64-appimage',
        'windows-x86_64', 'windows-x86_64-msi', 'windows-x86_64-nsis',
      ]);
      assert.equal(
        latest.platforms['windows-x86_64'].url,
        'https://github.com/ByteKen/tavi/releases/download/v0.2.0/tavi-0.2.0_Windows_x64.exe',
      );
      assert.equal(latest.platforms['darwin-aarch64'].signature, 'SIG_MAC_ARM');
      assert.equal(latest.platforms['linux-aarch64-appimage'].signature, 'SIG_LIN_ARM');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
