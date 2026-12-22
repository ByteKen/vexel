/// Opens a native modern Windows Explorer folder picker dialog (`IFileOpenDialog`
/// with `FOS_PICKFOLDERS`) on a dedicated COM STA thread so it never conflicts with
/// WebView2's UI thread or blocks the Tauri async runtime.
#[cfg(windows)]
pub fn pick_folder_dialog(title: &str) -> Option<String> {
    let title_owned = title.to_string();
    std::thread::spawn(move || unsafe { run_file_open_folder_dialog(&title_owned) })
        .join()
        .ok()
        .flatten()
}

#[cfg(target_os = "macos")]
pub fn pick_folder_dialog(title: &str) -> Option<String> {
    let out = std::process::Command::new("/usr/bin/osascript")
        .args([
            "-e", "on run argv",
            "-e", "return POSIX path of (choose folder with prompt (item 1 of argv) with invisibles)",
            "-e", "end run",
            "--", title,
        ])
        .output()
        .ok()?;
    if !out.status.success() { return None; }
    let path = String::from_utf8_lossy(&out.stdout).trim().trim_end_matches('/').to_string();
    if path.is_empty() { None } else { Some(path) }
}

#[cfg(target_os = "linux")]
pub fn pick_folder_dialog(title: &str) -> Option<String> {
    if let Ok(out) = std::process::Command::new("zenity")
        .args(["--file-selection", "--directory", "--title", title])
        .output()
    {
        if out.status.success() {
            let p = String::from_utf8_lossy(&out.stdout).trim().to_string();
            return (!p.is_empty()).then_some(p);
        }
        // Exit code 1 with empty stderr is a normal user Cancel; non-cancel errors fall back to kdialog.
        if out.status.code() == Some(1) && String::from_utf8_lossy(&out.stderr).trim().is_empty() {
            return None;
        }
    }
    let home = std::env::var("HOME").unwrap_or_else(|_| "/".into());
    let out = std::process::Command::new("kdialog")
        .args(["--getexistingdirectory", &home, "--title", title])
        .output()
        .ok()?;
    if !out.status.success() { return None; }
    let p = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if p.is_empty() { None } else { Some(p) }
}

#[cfg(not(any(windows, target_os = "macos", target_os = "linux")))]
pub fn pick_folder_dialog(_title: &str) -> Option<String> {
    None
}

#[cfg(windows)]
mod win_com {
    use std::ffi::c_void;
    use windows_sys::core::GUID;
    use windows_sys::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER,
        COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
    };

    const CLSID_FILE_OPEN_DIALOG: GUID = GUID::from_u128(0xDC1C5A9C_E88A_4DDE_A5A1_60F82A20AEF7);
    const IID_IFILE_DIALOG: GUID = GUID::from_u128(0x42F85136_DB7E_439C_85F1_E4075D135FC8);
    const FOS_PICKFOLDERS: u32 = 0x0000_0020;
    const FOS_FORCEFILESYSTEM: u32 = 0x0000_0040;
    const FOS_PATHMUSTEXIST: u32 = 0x0000_0800;
    const SIGDN_FILESYSPATH: u32 = 0x8005_8000;
    const RPC_E_CHANGED_MODE: i32 = 0x8001_0106_u32 as i32;

    #[repr(C)]
    struct ComObj {
        vtbl: *const *const c_void,
    }

    unsafe fn vtbl_slot<F: Copy>(obj: *mut ComObj, index: usize) -> F {
        let ptr = *(*obj).vtbl.add(index);
        std::mem::transmute_copy(&ptr)
    }

    unsafe fn release(obj: *mut ComObj) {
        if !obj.is_null() {
            let f: unsafe extern "system" fn(*mut ComObj) -> u32 = vtbl_slot(obj, 2);
            f(obj);
        }
    }

    unsafe fn create_folder_dialog() -> Option<(*mut ComObj, bool)> {
        let hr_init = CoInitializeEx(
            std::ptr::null(),
            (COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) as u32,
        );
        let need_uninit = hr_init >= 0;
        if !need_uninit && hr_init != RPC_E_CHANGED_MODE {
            return None;
        }
        let mut raw: *mut c_void = std::ptr::null_mut();
        let hr = CoCreateInstance(
            &CLSID_FILE_OPEN_DIALOG,
            std::ptr::null_mut(),
            CLSCTX_INPROC_SERVER,
            &IID_IFILE_DIALOG,
            &mut raw,
        );
        if hr < 0 || raw.is_null() {
            if need_uninit { CoUninitialize(); }
            return None;
        }
        let dlg = raw as *mut ComObj;
        // Configure IFileDialog options: slot 10 = GetOptions, slot 9 = SetOptions
        let get_opts: unsafe extern "system" fn(*mut ComObj, *mut u32) -> i32 = vtbl_slot(dlg, 10);
        let set_opts: unsafe extern "system" fn(*mut ComObj, u32) -> i32 = vtbl_slot(dlg, 9);
        let mut opts: u32 = 0;
        if get_opts(dlg, &mut opts) < 0
            || set_opts(dlg, opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST) < 0
        {
            release(dlg);
            if need_uninit { CoUninitialize(); }
            return None;
        }
        Some((dlg, need_uninit))
    }

    unsafe fn destroy_dialog(dlg: *mut ComObj, need_uninit: bool) {
        release(dlg);
        if need_uninit { CoUninitialize(); }
    }

    #[cfg(test)]
    pub unsafe fn probe_dialog_com() -> bool {
        let Some((dlg, uninit)) = create_folder_dialog() else { return false };
        destroy_dialog(dlg, uninit);
        true
    }

    pub unsafe fn run_file_open_folder_dialog(title: &str) -> Option<String> {
        let (dlg, need_uninit) = create_folder_dialog()?;
        // slot 17 = IFileDialog::SetTitle
        let wide_title: Vec<u16> = title.encode_utf16().chain(std::iter::once(0)).collect();
        let set_title: unsafe extern "system" fn(*mut ComObj, *const u16) -> i32 = vtbl_slot(dlg, 17);
        let _ = set_title(dlg, wide_title.as_ptr());

        // slot 3 = IModalWindow::Show
        let show: unsafe extern "system" fn(*mut ComObj, *mut c_void) -> i32 = vtbl_slot(dlg, 3);
        let hr_show = show(dlg, std::ptr::null_mut());
        let mut selected = None;
        if hr_show >= 0 {
            // slot 20 = IFileDialog::GetResult
            let get_result: unsafe extern "system" fn(*mut ComObj, *mut *mut ComObj) -> i32 = vtbl_slot(dlg, 20);
            let mut item: *mut ComObj = std::ptr::null_mut();
            if get_result(dlg, &mut item) >= 0 && !item.is_null() {
                // slot 5 = IShellItem::GetDisplayName
                let get_name: unsafe extern "system" fn(*mut ComObj, u32, *mut *mut u16) -> i32 = vtbl_slot(item, 5);
                let mut psz: *mut u16 = std::ptr::null_mut();
                if get_name(item, SIGDN_FILESYSPATH, &mut psz) >= 0 && !psz.is_null() {
                    let mut len = 0usize;
                    while *psz.add(len) != 0 { len += 1; }
                    selected = Some(String::from_utf16_lossy(std::slice::from_raw_parts(psz, len)));
                    CoTaskMemFree(psz as *const c_void);
                }
                release(item);
            }
        }
        destroy_dialog(dlg, need_uninit);
        selected
    }
}

#[cfg(windows)]
use win_com::run_file_open_folder_dialog;

#[cfg(all(test, windows))]
mod tests {
    #[test]
    fn instantiates_native_folder_dialog_com_object() {
        let ok = std::thread::spawn(|| unsafe { super::win_com::probe_dialog_com() })
            .join()
            .unwrap_or(false);
        assert!(ok);
    }
}
