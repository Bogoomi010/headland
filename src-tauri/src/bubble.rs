//! 트레이 아이콘과 말풍선 창 (설정 "말풍선 알림"). 켜 두면 트레이에 아이콘이 생기고, 메인 창의 ✕ 는 앱을 끝내지 않고 창을 숨김 (끝내기는 트레이 메뉴).
//! 메인 창이 내려가 있거나 숨은 동안 새 commit 이 생기면 화면(lib/useBubble.ts)이 bubble_open 을 부르고, 여기서 트레이 아이콘 위에 작은 창(?win=bubble)을 띄움.
//! 말풍선 창은 띄울 때 만들고 사라질 때 없앰 (평소에 메모리를 쓰지 않게).

use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use serde_json::Value;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

const TRAY: &str = "tray";
/// 트레이 아이콘이 있는지 (설정이 켜져 있음): 메인 창의 ✕ 가 숨기기가 됨
static ON: AtomicBool = AtomicBool::new(false);
/// 트레이 메뉴의 끝내기를 누름: 이번 닫기는 숨기지 않고 끝냄
static QUIT: AtomicBool = AtomicBool::new(false);
/// 떠 있는 말풍선이 그릴 것. 말풍선이 끝나면 비움
static SCENE: Mutex<Option<Scene>> = Mutex::new(None);

#[derive(Clone, Serialize)]
pub struct Scene {
    data: Value,
    /// 꼬리의 가운데 (말풍선 창 왼쪽에서, 논리 px). 아이콘 자리를 모르면 없음
    tail: Option<f64>,
    /// 꼬리가 위쪽 (작업 표시줄이 화면 위에 있음)
    up: bool,
}

fn scene() -> std::sync::MutexGuard<'static, Option<Scene>> { SCENE.lock().unwrap_or_else(|e| e.into_inner()) }

/// 설정과 언어에 맞춰 트레이 아이콘과 메뉴를 만들거나 없앰. words: 열기, 말풍선 알림, 1시간 동안 끄기, 끝내기
#[tauri::command]
pub fn tray_set(app: AppHandle, on: bool, muted: bool, words: [String; 4]) -> Result<(), String> {
    if !on {
        ON.store(false, Ordering::Relaxed);
        drop(app.remove_tray_by_id(TRAY));
        // 아이콘이 없어지면 숨은 창을 다시 부를 길이 없음
        if app.get_webview_window("main").is_some_and(|w| !w.is_visible().unwrap_or(true)) { show(&app); }
        return Ok(());
    }
    let build = || -> tauri::Result<()> {
        let [open, bubble, mute, quit] = &words;
        let menu = Menu::with_items(&app, &[
            &MenuItem::with_id(&app, "tray-open", open, true, None::<&str>)?,
            &CheckMenuItem::with_id(&app, "tray-bubble", bubble, true, true, None::<&str>)?,
            &CheckMenuItem::with_id(&app, "tray-mute", mute, true, muted, None::<&str>)?,
            &PredefinedMenuItem::separator(&app)?,
            &MenuItem::with_id(&app, "tray-quit", quit, true, None::<&str>)?,
        ])?;
        if let Some(t) = app.tray_by_id(TRAY) { return t.set_menu(Some(menu)); }
        let mut b = TrayIconBuilder::with_id(TRAY).menu(&menu).show_menu_on_left_click(false).tooltip("Headland")
            .on_menu_event(|app, e| match e.id().as_ref() {
                "tray-open" => show(app),
                "tray-quit" => quit_now(app),
                // 설정값은 화면이 가짐: 바꾸고 tray_set 을 다시 부름
                id @ ("tray-bubble" | "tray-mute") => { let _ = app.emit_to("main", "tray", id); }
                _ => {}
            })
            .on_tray_icon_event(|t, e| {
                if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e { show(t.app_handle()); }
            });
        if let Some(i) = app.default_window_icon() { b = b.icon(i.clone()); }
        b.build(&app).map(drop)
    };
    build().map_err(|e| e.to_string())?;
    ON.store(true, Ordering::Relaxed);
    Ok(())
}

fn quit_now(app: &AppHandle) {
    QUIT.store(true, Ordering::Relaxed);
    if let Some(w) = app.get_webview_window("main") { let _ = w.close(); }
}

/// 메인 창을 숨김 (✕, Alt+F4). 숨기지 않고 그대로 끝내야 하면 false
pub fn to_tray(app: &AppHandle) -> bool {
    if !ON.load(Ordering::Relaxed) || QUIT.load(Ordering::Relaxed) { return false; }
    let Some(w) = app.get_webview_window("main") else { return false };
    #[cfg(windows)]
    crate::dock::leave();
    if w.hide().is_err() { return false; }
    crate::rest(&w, true);
    let _ = app.emit_to("opener", "opener-close", ()); // 저장소 열기 창도 함께 (clone 중이면 스스로 남음)
    let _ = app.emit_to("main", "to-tray", ());
    #[cfg(windows)]
    again::wait(app.clone());
    true
}

/// 메인 창을 다시 보임 (트레이 아이콘, 말풍선, 숨어 있는 동안 앱을 또 실행함)
pub fn show(app: &AppHandle) {
    #[cfg(windows)]
    again::done();
    let Some(w) = app.get_webview_window("main") else { return };
    let _ = w.show();
    let _ = w.unminimize();
    crate::rest(&w, false);
    let _ = w.set_focus();
}

/// 메인 창이 없어지면 말풍선도 없앰: 남아 있으면 앱이 끝나지 않음
pub fn main_gone(app: &AppHandle) {
    scene().take();
    if let Some(b) = app.get_webview_window("bubble") { let _ = b.destroy(); }
}

/// 말풍선 창이 스스로 없어짐 (웹뷰가 죽음 등): 화면이 다음 말풍선을 띄울 수 있게 끝났다고 알림
pub fn bubble_gone(app: &AppHandle) {
    if scene().take().is_some() { let _ = app.emit_to("main", "bubble-done", "close"); }
}

/// 말풍선 창의 자리. work = 작업 영역 (왼쪽, 위, 오른쪽, 아래), icon = 트레이 아이콘의 가운데, size = 창 크기 (모두 물리 px).
/// 반환: 창의 왼쪽 위, 꼬리의 가운데 (창 왼쪽에서), 꼬리가 위쪽인지. 작업 표시줄이 옆에 있거나 아이콘 자리를 모르면 꼬리 없이 오른쪽 아래
fn place(work: (i32, i32, i32, i32), icon: Option<(i32, i32)>, size: (i32, i32)) -> (i32, i32, Option<i32>, bool) {
    let (l, t, r, b) = work;
    let (right, low) = ((r - size.0).max(l), (b - size.1).max(t));
    match icon {
        Some((x, y)) if l <= x && x < r && (y >= b || y < t) => {
            let edge = size.0 / 8; // 모서리의 둥근 곳에는 꼬리를 달지 않음
            let left = if x >= right + edge { right } else { right.min((x - size.0 / 2).max(l)) }; // 되도록 화면 오른쪽 끝에 붙임
            (left, if y >= b { low } else { t }, Some((x - left).clamp(edge, size.0 - edge)), y < t)
        }
        _ => (right, low, None, false),
    }
}

/// 말풍선 창을 만듦 (다 그려지면 bubble_show 로 보임). 메인 창이 보이거나 이미 떠 있으면 띄우지 않고 false. width, height = 창 크기 (논리 px, 그림자와 꼬리까지)
#[tauri::command]
pub async fn bubble_open(app: AppHandle, data: Value, width: f64, height: f64) -> Result<bool, String> {
    let away = app.get_webview_window("main").is_some_and(|w| !w.is_visible().unwrap_or(true) || w.is_minimized().unwrap_or(false));
    if !away || app.get_webview_window("bubble").is_some() { return Ok(false); }
    let icon = app.tray_by_id(TRAY).and_then(|t| t.rect().ok().flatten()).map(|r| {
        let (p, s) = (r.position.to_physical::<i32>(1.0), r.size.to_physical::<i32>(1.0));
        (p.x + s.width / 2, p.y + s.height / 2)
    });
    let on = |m: &tauri::Monitor, (x, y): (i32, i32)| {
        let (p, s) = (m.position(), m.size());
        (p.x..p.x + s.width as i32).contains(&x) && (p.y..p.y + s.height as i32).contains(&y)
    };
    let at = icon.and_then(|i| app.available_monitors().ok()?.into_iter().find(|m| on(m, i)));
    let m = at.or(app.primary_monitor().ok().flatten()).ok_or("화면을 찾지 못했습니다")?;
    let (a, k) = (m.work_area(), m.scale_factor());
    let work = (a.position.x, a.position.y, a.position.x + a.size.width as i32, a.position.y + a.size.height as i32);
    let size = ((width * k).round() as i32, (height * k).round() as i32);
    let (x, y, tail, up) = place(work, icon, size);
    *scene() = Some(Scene { data, tail: tail.map(|t| f64::from(t) / k), up });
    // 메인 창과 웹뷰 옵션이 다르면 창이 만들어지지 않음 (같은 자료 폴더를 함께 씀)
    let args = app.config().app.windows.first().and_then(|w| w.additional_browser_args.clone()).unwrap_or_default();
    let made = WebviewWindowBuilder::new(&app, "bubble", WebviewUrl::App("index.html?win=bubble".into()))
        .title("Headland").additional_browser_args(&args)
        .decorations(false).transparent(true).shadow(false).resizable(false)
        // 하던 일의 포커스를 가져가지 않음
        .focused(false).focusable(false).always_on_top(true).skip_taskbar(true)
        .visible(false).build();
    let shown = made.and_then(|w| {
        // 자리를 먼저: 배율이 다른 화면으로 옮기면 창 크기가 그 배율로 바뀜
        w.set_position(PhysicalPosition::new(x, y))?;
        w.set_size(PhysicalSize::new(size.0, size.1))?;
        w.set_position(PhysicalPosition::new(x, y))
    });
    if let Err(e) = shown {
        scene().take();
        if let Some(b) = app.get_webview_window("bubble") { let _ = b.destroy(); }
        return Err(e.to_string());
    }
    Ok(true)
}

/// 말풍선 창이 그릴 것
#[tauri::command]
pub fn bubble_data() -> Option<Scene> { scene().clone() }

/// 말풍선 창이 다 그려짐: 이제 보임 (포커스는 옮기지 않음)
#[tauri::command]
pub fn bubble_show(app: AppHandle) {
    let Some(b) = app.get_webview_window("bubble") else { return };
    #[cfg(windows)]
    if let Ok(h) = b.hwnd() {
        use windows::Win32::UI::WindowsAndMessaging::{SW_SHOWNOACTIVATE, ShowWindow};
        // b.show() 는 만든 뒤에는 SW_SHOW 라 포커스를 가져감. SAFETY: 창 핸들만 넘김
        unsafe { let _ = ShowWindow(windows::Win32::Foundation::HWND(h.0 as _), SW_SHOWNOACTIVATE); }
        return;
    }
    let _ = b.show();
}

/// 말풍선이 끝남. what: close = 사라짐, mute = 1시간 끄기, go = 누름 (메인 창을 열고 그 commit 으로)
#[tauri::command]
pub fn bubble_end(app: AppHandle, what: String) {
    let was = scene().take().is_some();
    if let Some(b) = app.get_webview_window("bubble") { let _ = b.destroy(); }
    if !was { return; }
    if what == "go" { show(&app); }
    let _ = app.emit_to("main", "bubble-done", what);
}

/// 숨어 있는 동안 앱을 또 실행하면 새로 켜지 않고 숨은 창을 보임: 숨은 앱이 이름 있는 event 를 만들어 기다리고, 새로 켠 쪽이 그것을 울리고 끝남
#[cfg(windows)]
pub mod again {
    use std::sync::Mutex;
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::System::Threading::{CreateEventW, EVENT_MODIFY_STATE, INFINITE, OpenEventW, SetEvent, WaitForSingleObject};
    use windows::Win32::UI::WindowsAndMessaging::{ASFW_ANY, AllowSetForegroundWindow};
    use windows::core::{PCWSTR, w};

    /// 개발 빌드와 설치본은 서로를 부르지 않음
    const NAME: PCWSTR = if cfg!(debug_assertions) { w!("Local\\Headland.InTray.dev") } else { w!("Local\\Headland.InTray") };
    static WAITING: Mutex<Option<usize>> = Mutex::new(None);

    pub fn wait(app: tauri::AppHandle) {
        let mut slot = WAITING.lock().unwrap_or_else(|e| e.into_inner());
        if slot.is_some() { return; }
        // SAFETY: 핸들은 기다리는 스레드만 닫고, 닫기 전에 WAITING 에서 뺌
        let Ok(h) = (unsafe { CreateEventW(None, true, false, NAME) }) else { return };
        let h = h.0 as usize;
        *slot = Some(h);
        std::thread::spawn(move || {
            // SAFETY: 위와 같음
            unsafe { WaitForSingleObject(HANDLE(h as _), INFINITE); }
            let called = WAITING.lock().unwrap_or_else(|e| e.into_inner()).take_if(|x| *x == h).is_some(); // done 이 울렸으면 이미 비어 있음
            // SAFETY: 위와 같음
            unsafe { let _ = CloseHandle(HANDLE(h as _)); }
            if called { let to = app.clone(); let _ = app.run_on_main_thread(move || super::show(&to)); }
        });
    }

    pub fn done() {
        let mut slot = WAITING.lock().unwrap_or_else(|e| e.into_inner());
        // SAFETY: 잠근 동안 WAITING 에 있는 핸들은 아직 닫히지 않음
        if let Some(h) = slot.take() { unsafe { let _ = SetEvent(HANDLE(h as _)); } }
    }

    /// 켜질 때 한 번: 트레이에 숨은 앱이 있으면 그 창을 부르고 true (이 실행은 끝냄)
    pub fn call() -> bool {
        // SAFETY: 연 핸들은 여기서 닫음
        unsafe {
            let Ok(h) = OpenEventW(EVENT_MODIFY_STATE, false, NAME) else { return false };
            let _ = AllowSetForegroundWindow(ASFW_ANY);
            let ok = SetEvent(h).is_ok();
            let _ = CloseHandle(h);
            ok
        }
    }
}

#[cfg(test)]
mod tests {
    use super::place;

    #[test]
    fn bubble_sits_by_the_tray_icon() {
        let work = (0, 0, 1920, 1032);
        // 작업 표시줄이 아래: 오른쪽 아래에 붙고 꼬리가 아이콘을 가리킴
        assert_eq!(place(work, Some((1700, 1056)), (348, 310)), (1572, 722, Some(128), false));
        // 아이콘이 왼쪽에 있으면 그 위에
        assert_eq!(place(work, Some((900, 1056)), (348, 310)), (726, 722, Some(174), false));
        // 아이콘이 구석이어도 꼬리는 둥근 모서리 안쪽
        assert_eq!(place(work, Some((1915, 1056)), (348, 310)).2, Some(305));
        // 작업 표시줄이 위: 꼬리도 위
        assert_eq!(place((0, 48, 1920, 1080), Some((1700, 20)), (348, 310)), (1572, 48, Some(128), true));
        // 왼쪽 모니터 (음수 좌표)
        assert_eq!(place((-1920, 0, 0, 1032), Some((-200, 1050)), (348, 310)), (-348, 722, Some(148), false));
        // 작업 표시줄이 옆이거나, 아이콘이 펼친 칸 안에 있거나, 자리를 모르면 꼬리 없이
        for icon in [Some((1900, 700)), Some((1700, 900)), None] { assert_eq!(place((0, 0, 1872, 1080), icon, (348, 310)), (1524, 770, None, false)); }
        // 화면보다 크면 왼쪽 위가 보이게
        assert_eq!(place((0, 0, 300, 200), None, (348, 310)), (0, 0, None, false));
    }

    #[cfg(windows)]
    #[test]
    fn no_hidden_app_no_call() { assert!(!super::again::call()); }
}
