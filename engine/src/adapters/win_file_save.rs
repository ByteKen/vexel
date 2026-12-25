use std::path::PathBuf;

/// Opens a native Windows Explorer Save File dialog (`IFileSaveDialog`) on a dedicated
/// COM STA thread so it never blocks WebView2 or Tauri's async runtime.
#[cfg(windows)]
pub fn pick_save_file_dialog(default_name: &str) -> Option<PathBuf> {
    let name_owned = default_name.to_string();
    std::thread::spawn(move || unsafe { win_com::run_file_save_dialog(&name_owned) })
        .join()
        .ok()
        .flatten()
}

#[cfg(not(windows))]
pub fn pick_save_file_dialog(_default_name: &str) -> Option<PathBuf> {
    None
}

#[cfg(windows)]
mod win_com {
    use std::ffi::c_void;
    use std::path::{Path, PathBuf};
    use windows_sys::core::GUID;
    use windows_sys::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER,
        COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
    };

    const CLSID_FILE_SAVE_DIALOG: GUID = GUID::from_u128(0xC0B4E2F3_BA21_4773_8DBA_335EC946EB8B);
    const IID_IFILE_DIALOG: GUID = GUID::from_u128(0x42F85136_DB7E_439C_85F1_E4075D135FC8);
    const FOS_OVERWRITEPROMPT: u32 = 0x0000_0002;
    const FOS_FORCEFILESYSTEM: u32 = 0x0000_0040;
    const FOS_PATHMUSTEXIST: u32 = 0x0000_0800;
    const SIGDN_FILESYSPATH: u32 = 0x8005_8000;
    const RPC_E_CHANGED_MODE: i32 = 0x8001_0106_u32 as i32;

    #[repr(C)]
    struct ComObj {
        vtbl: *const *const c_void,
    }

    #[repr(C)]
    struct ComdlgFilterSpec {
        psz_name: *const u16,
        psz_spec: *const u16,
    }

    fn to_wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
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

    fn filter_for_extension(ext: &str) -> (&'static str, &'static str) {
        match ext {
            "png" => ("PNG Image (*.png)", "*.png"),
            "json" => ("JSON File (*.json)", "*.json"),
            "csv" => ("CSV Spreadsheet (*.csv)", "*.csv"),
            "pine" => ("Pine Script (*.pine)", "*.pine"),
            _ => ("Text File (*.txt)", "*.txt"),
        }
    }

    unsafe fn create_save_dialog(default_name: &str) -> Option<(*mut ComObj, bool)> {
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
            &CLSID_FILE_SAVE_DIALOG,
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
        let get_opts: unsafe extern "system" fn(*mut ComObj, *mut u32) -> i32 = vtbl_slot(dlg, 10);
        let set_opts: unsafe extern "system" fn(*mut ComObj, u32) -> i32 = vtbl_slot(dlg, 9);
        let mut opts: u32 = 0;
        if get_opts(dlg, &mut opts) < 0
            || set_opts(dlg, opts | FOS_OVERWRITEPROMPT | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST) < 0
        {
            release(dlg);
            if need_uninit { CoUninitialize(); }
            return None;
        }

        let ext = Path::new(default_name)
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .unwrap_or_default();
        let (label, pattern) = filter_for_extension(&ext);
        let w_label = to_wide(label);
        let w_pattern = to_wide(pattern);
        let w_all_label = to_wide("All Files (*.*)");
        let w_all_pat = to_wide("*.*");
        let specs = [
            ComdlgFilterSpec { psz_name: w_label.as_ptr(), psz_spec: w_pattern.as_ptr() },
            ComdlgFilterSpec { psz_name: w_all_label.as_ptr(), psz_spec: w_all_pat.as_ptr() },
        ];
        // slot 4 = IFileDialog::SetFileTypes, slot 15 = SetFileName, slot 17 = SetTitle, slot 22 = SetDefaultExtension
        let set_types: unsafe extern "system" fn(*mut ComObj, u32, *const ComdlgFilterSpec) -> i32 = vtbl_slot(dlg, 4);
        let set_name: unsafe extern "system" fn(*mut ComObj, *const u16) -> i32 = vtbl_slot(dlg, 15);
        let set_title: unsafe extern "system" fn(*mut ComObj, *const u16) -> i32 = vtbl_slot(dlg, 17);
        let set_ext: unsafe extern "system" fn(*mut ComObj, *const u16) -> i32 = vtbl_slot(dlg, 22);

        let _ = set_types(dlg, specs.len() as u32, specs.as_ptr());
        let w_name = to_wide(default_name);
        let _ = set_name(dlg, w_name.as_ptr());
        let w_title = to_wide("Save Export");
        let _ = set_title(dlg, w_title.as_ptr());
        if !ext.is_empty() {
            let w_ext = to_wide(&ext);
            let _ = set_ext(dlg, w_ext.as_ptr());
        }

        Some((dlg, need_uninit))
    }

    unsafe fn destroy_dialog(dlg: *mut ComObj, need_uninit: bool) {
        release(dlg);
        if need_uninit { CoUninitialize(); }
    }

    #[cfg(test)]
    pub unsafe fn probe_save_dialog_com() -> bool {
        let Some((dlg, uninit)) = create_save_dialog("tavi_performance_2026_12.png") else {
            return false;
        };
        destroy_dialog(dlg, uninit);
        true
    }

    pub unsafe fn run_file_save_dialog(default_name: &str) -> Option<PathBuf> {
        let (dlg, need_uninit) = create_save_dialog(default_name)?;
        // slot 3 = IModalWindow::Show
        let show: unsafe extern "system" fn(*mut ComObj, *mut c_void) -> i32 = vtbl_slot(dlg, 3);
        let mut selected = None;
        if show(dlg, std::ptr::null_mut()) >= 0 {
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
                    let raw = String::from_utf16_lossy(std::slice::from_raw_parts(psz, len));
                    if !raw.is_empty() { selected = Some(PathBuf::from(raw)); }
                    CoTaskMemFree(psz as *const c_void);
                }
                release(item);
            }
        }
        destroy_dialog(dlg, need_uninit);
        selected
    }
}

#[cfg(all(test, windows))]
mod tests {
    #[test]
    fn instantiates_and_configures_native_file_save_dialog_com_object() {
        let ok = std::thread::spawn(|| unsafe { super::win_com::probe_save_dialog_com() })
            .join()
            .unwrap_or(false);
        assert!(ok);
    }
}
