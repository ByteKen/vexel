use vexel_lib::adapters::mt5_wine_launcher::resolve_wine_launcher_with_env;

#[test]
fn matches_whisky_bottles_crossover_and_custom_runner() {
    let base = std::env::temp_dir().join(format!("vexel_launcher_test_{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&base);
    let home = base.join("home");

    let whisky_bin = home.join("Library/Application Support/com.isaacmarovitz.Whisky/Libraries/Wine/bin");
    std::fs::create_dir_all(&whisky_bin).unwrap();
    std::fs::write(whisky_bin.join("wine64"), b"stub").unwrap();
    std::fs::write(whisky_bin.join("wineserver"), b"stub").unwrap();
    let whisky_pref = home.join("Library/Containers/com.isaacmarovitz.Whisky/Bottles/UUID-1");
    std::fs::create_dir_all(&whisky_pref).unwrap();
    let wl = resolve_wine_launcher_with_env(Some(&whisky_pref), None, Some(&home), None).unwrap();
    assert_eq!(wl.program, whisky_bin.join("wine64"));
    assert!(wl.envs.iter().any(|(k, v)| k == "WINESERVER" && v.ends_with("wineserver")));

    let bottles_root = home.join(".local/share/bottles");
    let soda_bin = bottles_root.join("runners/soda-9.0-1/bin");
    std::fs::create_dir_all(&soda_bin).unwrap();
    std::fs::write(soda_bin.join("wine64"), b"stub").unwrap();
    let bottle_pref = bottles_root.join("bottles/Trading");
    std::fs::create_dir_all(&bottle_pref).unwrap();
    std::fs::write(bottle_pref.join("bottle.yml"), "Name: Trading\nRunner: soda-9.0-1\n").unwrap();
    let bl = resolve_wine_launcher_with_env(Some(&bottle_pref), None, Some(&home), None).unwrap();
    assert_eq!(bl.program, soda_bin.join("wine64"));

    let cx_bin = home.join(".cxoffice/bin");
    std::fs::create_dir_all(&cx_bin).unwrap();
    std::fs::write(cx_bin.join("wine"), b"stub").unwrap();
    let cx_pref = home.join(".cxoffice/MetaTrader5");
    std::fs::create_dir_all(&cx_pref).unwrap();
    let cxl = resolve_wine_launcher_with_env(Some(&cx_pref), None, Some(&home), None).unwrap();
    assert_eq!(cxl.pre_args, vec!["--bottle", "MetaTrader5"]);
    assert!(cxl.envs.iter().any(|(k, v)| k == "CX_BOTTLE" && v == "MetaTrader5"));

    let custom_dir = base.join("custom-wine/bin");
    std::fs::create_dir_all(&custom_dir).unwrap();
    let custom_exe = custom_dir.join("wine64");
    std::fs::write(&custom_exe, b"stub").unwrap();
    let cl = resolve_wine_launcher_with_env(
        Some(&whisky_pref),
        Some(custom_exe.to_str().unwrap()),
        Some(&home),
        None,
    )
    .unwrap();
    assert_eq!(cl.program, custom_exe);

    let _ = std::fs::remove_dir_all(&base);
}
