use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use crate::adapters::mt5_discovery::expand_user_path;

const FLATPAK_BOTTLES_ID: &str = "com.usebottles.bottles";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WineLauncher {
    pub program: PathBuf,
    pub pre_args: Vec<String>,
    pub envs: Vec<(String, String)>,
    pub wineserver_cmd: Option<(PathBuf, Vec<String>)>,
    pub wineboot_cmd: Option<(PathBuf, Vec<String>)>,
}

fn norm_lower(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/").to_ascii_lowercase()
}

fn prepend_path_env(bin_dir: &Path, existing: Option<&OsStr>) -> String {
    let mut dirs = vec![bin_dir.to_path_buf()];
    if let Some(raw) = existing { dirs.extend(std::env::split_paths(raw)); }
    std::env::join_paths(dirs).map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|_| bin_dir.to_string_lossy().into_owned())
}

fn find_in_path(names: &[&str], path_env: Option<&OsStr>) -> Option<PathBuf> {
    std::env::split_paths(path_env?).flat_map(|dir| names.iter().map(move |n| dir.join(n))).find(|p| p.is_file())
}

fn resolve_app_bundle_wine(path: &Path) -> Option<PathBuf> {
    if path.is_file() { return Some(path.to_path_buf()); }
    if !path.is_dir() { return None; }
    [
        "Contents/SharedSupport/CrossOver/bin/wine", "Contents/SharedSupport/wine/bin/wine64",
        "Contents/SharedSupport/wine/bin/wine", "Contents/Resources/Libraries/Wine/bin/wine64",
        "Contents/Resources/Libraries/Wine/bin/wine", "bin/wine64", "bin/wine",
    ].into_iter().map(|rel| path.join(rel)).find(|p| p.is_file())
}

fn build_direct_launcher(
    bin: PathBuf,
    prefix: Option<&Path>,
    crossover_bottle: Option<&str>,
    path_env: Option<&OsStr>,
) -> WineLauncher {
    let mut pre_args = Vec::new();
    let mut envs = vec![("WINEDEBUG".into(), "-all".into())];
    if let Some(bottle) = crossover_bottle {
        pre_args.push("--bottle".into());
        pre_args.push(bottle.into());
        envs.push(("CX_BOTTLE".into(), bottle.into()));
    }
    if let Some(pref) = prefix {
        envs.push(("WINEPREFIX".into(), pref.to_string_lossy().into_owned()));
    }
    let bin_dir = bin.parent();
    if let Some(dir) = bin_dir {
        envs.push(("PATH".into(), prepend_path_env(dir, path_env)));
    }
    let wineserver = bin_dir.map(|d| d.join("wineserver")).filter(|p| p.is_file());
    if let Some(ref ws) = wineserver {
        envs.push(("WINESERVER".into(), ws.to_string_lossy().into_owned()));
    }
    let wineboot = bin_dir.map(|d| d.join("wineboot")).filter(|p| p.is_file());
    WineLauncher {
        program: bin,
        pre_args,
        envs,
        wineserver_cmd: wineserver.map(|p| (p, Vec::new())),
        wineboot_cmd: wineboot.map(|p| (p, Vec::new())),
    }
}

fn parse_bottles_runner_name(prefix: &Path) -> Option<String> {
    let yml = std::fs::read_to_string(prefix.join("bottle.yml")).ok()?;
    for line in yml.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("Runner:") {
            let val = rest.trim().trim_matches(|c| c == '\'' || c == '"').trim();
            if !val.is_empty() { return Some(val.to_string()); }
        }
    }
    None
}

fn find_bottles_runner_bin(bottles_data_root: &Path, preferred: Option<&str>) -> Option<PathBuf> {
    let runners_dir = bottles_data_root.join("runners");
    if let Some(name) = preferred {
        for exe in ["wine64", "wine"] {
            let cand = runners_dir.join(name).join("bin").join(exe);
            if cand.is_file() { return Some(cand); }
        }
    }
    let mut dirs: Vec<PathBuf> = std::fs::read_dir(&runners_dir)
        .ok()?.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect();
    dirs.sort();
    dirs.reverse();
    dirs.into_iter()
        .flat_map(|d| [d.join("bin/wine64"), d.join("bin/wine")])
        .find(|p| p.is_file())
}

fn resolve_flatpak_bottles_launcher(prefix: &Path, path_env: Option<&OsStr>) -> Option<WineLauncher> {
    let data_root = prefix.parent()?.parent()?;
    let preferred = parse_bottles_runner_name(prefix);
    let runner_bin = find_bottles_runner_bin(data_root, preferred.as_deref());
    let flatpak = [PathBuf::from("/usr/bin/flatpak"), PathBuf::from("/usr/local/bin/flatpak")]
        .into_iter().find(|p| p.is_file())
        .or_else(|| find_in_path(&["flatpak"], path_env));

    if let Some(fp) = flatpak {
        let cmd_str = runner_bin.as_ref().map(|p| p.to_string_lossy().into_owned()).unwrap_or_else(|| "wine64".into());
        let pref_str = prefix.to_string_lossy().into_owned();
        let make_fp_args = |cmd: String| vec![
            "run".into(), format!("--env=WINEPREFIX={pref_str}"), "--env=WINEDEBUG=-all".into(),
            format!("--command={cmd}"), FLATPAK_BOTTLES_ID.into(),
        ];
        let ws_cmd = runner_bin.as_ref().and_then(|b| b.parent().map(|d| d.join("wineserver")))
            .filter(|p| p.is_file()).map(|p| p.to_string_lossy().into_owned()).unwrap_or_else(|| "wineserver".into());
        let wb_cmd = runner_bin.as_ref().and_then(|b| b.parent().map(|d| d.join("wineboot")))
            .filter(|p| p.is_file()).map(|p| p.to_string_lossy().into_owned());
        return Some(WineLauncher {
            program: fp.clone(), pre_args: make_fp_args(cmd_str), envs: Vec::new(),
            wineserver_cmd: Some((fp.clone(), make_fp_args(ws_cmd))),
            wineboot_cmd: wb_cmd.map(|c| (fp, make_fp_args(c))),
        });
    }
    runner_bin.map(|b| build_direct_launcher(b, Some(prefix), None, path_env))
}

fn crossover_bottle_name(prefix: &Path) -> Option<String> {
    let lower = norm_lower(prefix);
    if lower.contains("crossover/bottles/") || lower.contains("/.cxoffice/") {
        prefix.file_name().and_then(|n| n.to_str()).map(|s| s.to_string())
    } else {
        None
    }
}

fn match_prefix_launcher(prefix: &Path, home: Option<&Path>, path_env: Option<&OsStr>) -> Option<WineLauncher> {
    let lower = norm_lower(prefix);
    if let Some(bottle) = crossover_bottle_name(prefix) {
        let mut cands = vec![
            PathBuf::from("/Applications/CrossOver.app/Contents/SharedSupport/CrossOver/bin/wine"),
            PathBuf::from("/opt/cxoffice/bin/wine"),
        ];
        if let Some(h) = home {
            cands.push(h.join("Applications/CrossOver.app/Contents/SharedSupport/CrossOver/bin/wine"));
            cands.push(h.join(".cxoffice/bin/wine"));
        }
        if let Some(bin) = cands.into_iter().find(|p| p.is_file()) {
            return Some(build_direct_launcher(bin, Some(prefix), Some(&bottle), path_env));
        }
    }
    if lower.contains("net.metaquotes.wine.metatrader5") || lower.contains("metatrader 5/bottles") {
        let mut cands = vec![
            PathBuf::from("/Applications/MetaTrader 5.app/Contents/SharedSupport/wine/bin/wine64"),
            PathBuf::from("/Applications/MetaTrader 5.app/Contents/SharedSupport/wine/bin/wine"),
        ];
        if let Some(h) = home {
            cands.push(h.join("Applications/MetaTrader 5.app/Contents/SharedSupport/wine/bin/wine64"));
            cands.push(h.join("Applications/MetaTrader 5.app/Contents/SharedSupport/wine/bin/wine"));
        }
        if let Some(bin) = cands.into_iter().find(|p| p.is_file()) {
            return Some(build_direct_launcher(bin, Some(prefix), None, path_env));
        }
    }
    if lower.contains("com.isaacmarovitz.whisky/bottles") {
        let mut cands = Vec::new();
        if let Some(h) = home {
            let base = h.join("Library/Application Support/com.isaacmarovitz.Whisky/Libraries/Wine/bin");
            cands.push(base.join("wine64"));
            cands.push(base.join("wine"));
        }
        cands.push(PathBuf::from("/Applications/Whisky.app/Contents/Resources/Libraries/Wine/bin/wine64"));
        cands.push(PathBuf::from("/Applications/Whisky.app/Contents/Resources/Libraries/Wine/bin/wine"));
        if let Some(bin) = cands.into_iter().find(|p| p.is_file()) {
            return Some(build_direct_launcher(bin, Some(prefix), None, path_env));
        }
    }
    if lower.contains(".var/app/com.usebottles.bottles/data/bottles/bottles/") {
        if let Some(l) = resolve_flatpak_bottles_launcher(prefix, path_env) { return Some(l); }
    }
    if lower.contains("/bottles/bottles/") {
        if let Some(data_root) = prefix.parent().and_then(|p| p.parent()) {
            let pref_name = parse_bottles_runner_name(prefix);
            if let Some(bin) = find_bottles_runner_bin(data_root, pref_name.as_deref()) {
                return Some(build_direct_launcher(bin, Some(prefix), None, path_env));
            }
        }
    }
    if let Some(h) = home.filter(|_| lower.contains("/lutris/") || lower.contains("/wineprefixes/")) {
        if let Some(bin) = find_bottles_runner_bin(&h.join(".local/share/lutris/runners/wine"), None) {
            return Some(build_direct_launcher(bin, Some(prefix), None, path_env));
        }
    }
    None
}

/// Resolves the Wine launcher matched to `prefix` (MetaTrader 5.app, CrossOver, Whisky,
/// Flatpak/native Bottles, Lutris, or system Wine) with optional user/env runner override.
pub fn resolve_wine_launcher(prefix: Option<&Path>, custom_runner: Option<&str>) -> Option<WineLauncher> {
    let env_bin = std::env::var("VEXEL_WINE_BIN").ok().filter(|v| !v.trim().is_empty());
    let home = std::env::var_os("HOME").map(PathBuf::from);
    let path_env = std::env::var_os("PATH");
    resolve_wine_launcher_with_env(
        prefix,
        custom_runner.filter(|s| !s.trim().is_empty()).or(env_bin.as_deref()),
        home.as_deref(),
        path_env.as_deref(),
    )
}

pub fn resolve_wine_launcher_with_env(
    prefix: Option<&Path>,
    custom_runner: Option<&str>,
    home: Option<&Path>,
    path_env: Option<&OsStr>,
) -> Option<WineLauncher> {
    if let Some(raw) = custom_runner.filter(|s| !s.trim().is_empty()) {
        let expanded = expand_user_path(raw);
        if let Some(bin) = resolve_app_bundle_wine(&expanded) {
            let bottle = prefix.and_then(crossover_bottle_name);
            return Some(build_direct_launcher(bin, prefix, bottle.as_deref(), path_env));
        }
    }
    if let Some(pref) = prefix {
        if let Some(matched) = match_prefix_launcher(pref, home, path_env) {
            return Some(matched);
        }
    }
    let known = [
        "/Applications/MetaTrader 5.app/Contents/SharedSupport/wine/bin/wine64",
        "/Applications/MetaTrader 5.app/Contents/SharedSupport/wine/bin/wine",
        "/Applications/CrossOver.app/Contents/SharedSupport/CrossOver/bin/wine",
        "/opt/homebrew/bin/wine64", "/opt/homebrew/bin/wine",
        "/usr/local/bin/wine64", "/usr/local/bin/wine", "/usr/bin/wine64", "/usr/bin/wine",
    ];
    let bin = known.into_iter().map(PathBuf::from).find(|p| p.is_file())
        .or_else(|| find_in_path(&["wine64", "wine"], path_env))?;
    let bottle = prefix.and_then(crossover_bottle_name);
    Some(build_direct_launcher(bin, prefix, bottle.as_deref(), path_env))
}
