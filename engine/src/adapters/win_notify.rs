use std::sync::Arc;
use crate::domain::market::ApiError;

pub type ClickCallback = Arc<dyn Fn() + Send + Sync>;

/// Copies a Rust string into a fixed-size UTF-16 buffer, always NUL-terminated.
pub fn write_utf16_fixed(dst: &mut [u16], text: &str) {
    dst.fill(0);
    let Some(limit) = dst.len().checked_sub(1) else { return };
    for (slot, unit) in dst.iter_mut().take(limit).zip(text.encode_utf16()) {
        *slot = unit;
    }
}

#[cfg(windows)]
mod imp {
    use super::{write_utf16_fixed, ClickCallback};
    use crate::domain::market::ApiError;
    use std::collections::VecDeque;
    use std::mem::{size_of, zeroed};
    use std::ptr;
    use std::sync::{Mutex, OnceLock};
    use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::Shell::{
        Shell_NotifyIconW, NIF_ICON, NIF_INFO, NIF_MESSAGE, NIF_SHOWTIP, NIF_TIP, NIIF_INFO,
        NIIF_LARGE_ICON, NIIF_NOSOUND, NIIF_USER, NIM_ADD, NIM_DELETE, NIM_MODIFY, NIM_SETVERSION,
        NIN_BALLOONUSERCLICK, NOTIFYICONDATAW, NOTIFYICON_VERSION_4,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DispatchMessageW, FlashWindowEx, GetMessageW,
        KillTimer, LoadIconW, PostMessageW, RegisterClassW, SetTimer, TranslateMessage,
        FLASHWINFO, FLASHW_TIMERNOFG, FLASHW_TRAY, HICON, HWND_MESSAGE, IDI_APPLICATION,
        IDI_INFORMATION, MSG, WM_APP, WM_TIMER, WNDCLASSW,
    };

    const WM_SHOW_TOAST: u32 = WM_APP + 1;
    const WM_TRAY_CALLBACK: u32 = WM_APP + 2;
    const NOTIFY_ICON_ID: u32 = 0x5658_00A1;
    const CLEANUP_TIMER_ID: usize = 1;
    const CLEANUP_DELAY_MS: u32 = 15_000;

    struct ToastPayload {
        title: String,
        body: String,
        silent: bool,
        on_click: Option<ClickCallback>,
    }

    struct NotifierState {
        queue: Mutex<VecDeque<ToastPayload>>,
        last_click: Mutex<Option<ClickCallback>>,
        active: Mutex<bool>,
    }

    static STATE: OnceLock<NotifierState> = OnceLock::new();
    static WND_HWND: OnceLock<isize> = OnceLock::new();

    fn state() -> &'static NotifierState {
        STATE.get_or_init(|| NotifierState {
            queue: Mutex::new(VecDeque::new()),
            last_click: Mutex::new(None),
            active: Mutex::new(false),
        })
    }

    unsafe fn load_app_icon() -> (HICON, bool) {
        let hinst = GetModuleHandleW(ptr::null());
        let custom = LoadIconW(hinst, IDI_APPLICATION);
        if !custom.is_null() {
            return (custom, true);
        }
        (LoadIconW(ptr::null_mut(), IDI_INFORMATION), false)
    }

    unsafe fn push_balloon(hwnd: HWND, payload: ToastPayload) {
        if let Ok(mut cb) = state().last_click.lock() {
            *cb = payload.on_click;
        }
        let (icon, is_custom) = load_app_icon();
        let mut nid: NOTIFYICONDATAW = zeroed();
        nid.cbSize = size_of::<NOTIFYICONDATAW>() as u32;
        nid.hWnd = hwnd;
        nid.uID = NOTIFY_ICON_ID;
        nid.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP | NIF_INFO | NIF_SHOWTIP;
        nid.uCallbackMessage = WM_TRAY_CALLBACK;
        nid.hIcon = icon;
        nid.hBalloonIcon = icon;
        nid.Anonymous.uVersion = NOTIFYICON_VERSION_4;
        write_utf16_fixed(&mut nid.szTip, "Vexel — Price Alert");
        write_utf16_fixed(&mut nid.szInfoTitle, payload.title.trim());
        let body = if payload.body.trim().is_empty() { "Alert triggered" } else { payload.body.trim() };
        write_utf16_fixed(&mut nid.szInfo, body);
        let mut flags = if is_custom { NIIF_USER | NIIF_LARGE_ICON } else { NIIF_INFO };
        if payload.silent {
            flags |= NIIF_NOSOUND;
        }
        nid.dwInfoFlags = flags;

        let mut is_active = state().active.lock().unwrap_or_else(|e| e.into_inner());
        if !*is_active {
            if Shell_NotifyIconW(NIM_ADD, &nid) != 0 {
                let _ = Shell_NotifyIconW(NIM_SETVERSION, &nid);
                *is_active = true;
            }
        } else if Shell_NotifyIconW(NIM_MODIFY, &nid) == 0 && Shell_NotifyIconW(NIM_ADD, &nid) != 0 {
            let _ = Shell_NotifyIconW(NIM_SETVERSION, &nid);
        }
        SetTimer(hwnd, CLEANUP_TIMER_ID, CLEANUP_DELAY_MS, None);
    }

    unsafe fn remove_balloon_icon(hwnd: HWND) {
        let mut is_active = state().active.lock().unwrap_or_else(|e| e.into_inner());
        if !*is_active {
            return;
        }
        let mut nid: NOTIFYICONDATAW = zeroed();
        nid.cbSize = size_of::<NOTIFYICONDATAW>() as u32;
        nid.hWnd = hwnd;
        nid.uID = NOTIFY_ICON_ID;
        let _ = Shell_NotifyIconW(NIM_DELETE, &nid);
        *is_active = false;
    }

    unsafe extern "system" fn wnd_proc(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
        match msg {
            WM_SHOW_TOAST => {
                while let Some(item) = state().queue.lock().ok().and_then(|mut q| q.pop_front()) {
                    push_balloon(hwnd, item);
                }
                0
            }
            WM_TRAY_CALLBACK => {
                let code = (lp as u32) & 0xFFFF;
                if code == NIN_BALLOONUSERCLICK {
                    if let Some(cb) = state().last_click.lock().ok().and_then(|g| g.clone()) {
                        cb();
                    }
                }
                0
            }
            WM_TIMER if wp == CLEANUP_TIMER_ID => {
                KillTimer(hwnd, CLEANUP_TIMER_ID);
                remove_balloon_icon(hwnd);
                0
            }
            _ => DefWindowProcW(hwnd, msg, wp, lp),
        }
    }

    fn ensure_window() -> Result<HWND, ApiError> {
        if let Some(&raw) = WND_HWND.get() {
            return Ok(raw as HWND);
        }
        let (tx, rx) = std::sync::mpsc::sync_channel::<isize>(1);
        std::thread::Builder::new()
            .name("vexel-win-notify".into())
            .spawn(move || unsafe {
                let hinst = GetModuleHandleW(ptr::null());
                let cls: Vec<u16> = "VexelAlertNotifyWnd\0".encode_utf16().collect();
                let wc = WNDCLASSW {
                    lpfnWndProc: Some(wnd_proc),
                    hInstance: hinst,
                    lpszClassName: cls.as_ptr(),
                    ..zeroed()
                };
                let _ = RegisterClassW(&wc);
                let hwnd = CreateWindowExW(
                    0, cls.as_ptr(), cls.as_ptr(), 0, 0, 0, 0, 0,
                    HWND_MESSAGE, ptr::null_mut(), hinst, ptr::null_mut(),
                );
                let _ = tx.send(hwnd as isize);
                if hwnd.is_null() {
                    return;
                }
                let mut msg: MSG = zeroed();
                while GetMessageW(&mut msg, ptr::null_mut(), 0, 0) > 0 {
                    TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            })
            .map_err(|e| ApiError::new("NOTIFY_THREAD_FAILED", format!("Could not spawn notifier: {e}")))?;

        let raw = rx
            .recv_timeout(std::time::Duration::from_secs(2))
            .unwrap_or(0);
        if raw == 0 {
            return Err(ApiError::new("NOTIFY_HWND_FAILED", "Could not create Windows notification host."));
        }
        let _ = WND_HWND.set(raw);
        Ok(raw as HWND)
    }

    pub fn send(title: String, body: String, silent: bool, on_click: Option<ClickCallback>) -> Result<(), ApiError> {
        let hwnd = ensure_window()?;
        if let Ok(mut q) = state().queue.lock() {
            q.push_back(ToastPayload { title, body, silent, on_click });
        }
        unsafe {
            let _ = PostMessageW(hwnd, WM_SHOW_TOAST, 0, 0);
        }
        Ok(())
    }

    pub fn flash_taskbar(hwnd_raw: isize) {
        if hwnd_raw == 0 {
            return;
        }
        let info = FLASHWINFO {
            cbSize: size_of::<FLASHWINFO>() as u32,
            hwnd: hwnd_raw as HWND,
            dwFlags: FLASHW_TRAY | FLASHW_TIMERNOFG,
            uCount: 4,
            dwTimeout: 0,
        };
        unsafe {
            let _ = FlashWindowEx(&info);
        }
    }
}

pub fn show_desktop_notification(title: String, body: String, silent: bool, on_click: Option<ClickCallback>) -> Result<(), ApiError> {
    #[cfg(windows)]
    { imp::send(title, body, silent, on_click) }
    #[cfg(not(windows))]
    { let _ = on_click; super::unix_notify::send_notification(&title, &body, silent) }
}

pub fn flash_window_taskbar(hwnd_raw: isize) {
    #[cfg(windows)]
    imp::flash_taskbar(hwnd_raw);
    #[cfg(not(windows))]
    let _ = hwnd_raw;
}
