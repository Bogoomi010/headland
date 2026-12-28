//! 탐색기 창에 붙기: Headland 창을 끌어 탐색기 폴더 창 위나 바로 옆에 놓으면 (어느 폴더를 보고 있든) 창의 가까운 변에 붙음.
//! 끄는 동안에는 놓으면 붙을 자리를 미리 보기 창으로 보여 줌.
//! 탐색기 창이 git 저장소 안의 폴더를 보고 있으면 그 저장소를 엶. 붙은 뒤 탐색기에서 다른 저장소의 폴더로 옮겨도 따라 엶.
//! 좌우에 붙으면 세로 패널(탐색기 창과 같은 높이), 위아래에 붙으면 가로 띠(탐색기 창과 같은 너비)가 됨.
//! 붙어 있는 동안 탐색기 창을 따라 움직이고(자리, 크기, 최소화, 앞뒤 순서), Headland 창을 끌어 다른 곳에 놓으면 떨어져 원래 크기로 돌아감.
//! 모든 상태와 훅 콜백은 메인 스레드(창 메시지 루프)에서만 다룸. 탐색기 폴더 읽기와 git 확인만 따로 스레드에서 함.

use std::cell::{Cell, RefCell};
use std::sync::OnceLock;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use tauri::{Emitter, Manager};
use windows::Win32::Foundation::{HWND, POINT, RECT};
use windows::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS, DWMWINDOWATTRIBUTE, DwmGetWindowAttribute};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromWindow};
use windows::Win32::System::Com::{CLSCTX_LOCAL_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, IServiceProvider};
use windows::Win32::System::Variant::VARIANT;
use windows::Win32::UI::Accessibility::{HWINEVENTHOOK, SetWinEventHook, UnhookWinEvent};
use windows::Win32::UI::HiDpi::GetDpiForWindow;
use windows::Win32::UI::Shell::{IFolderView, IPersistFolder2, IShellBrowser, IShellWindows, SHGetPathFromIDListW, SID_STopLevelBrowser, ShellWindows};
use windows::Win32::UI::WindowsAndMessaging::*;
use windows::core::{Interface, w};

// 아래 크기는 모두 논리 픽셀
/// 세로 패널(좌우에 붙음)의 너비. 심플 화면이 버튼 글자를 숨기고 아이콘만 남기는 폭.
const PANEL_W: i32 = 420;
/// 가로 띠(위아래에 붙음)의 높이: 조작 한 줄과 히스토리 몇 줄.
const BAR_H: i32 = 200;
/// 가로 띠에서 목록이나 창이 열려 있는 동안의 높이.
const ROOM_H: i32 = 560;
/// 붙어 있는 동안의 최소 크기 (너비, 높이): 세로 패널, 가로 띠. 탐색기 창이 작아도 따라갈 수 있게 평소보다 낮춤.
const MIN_DOCKED: [(f64, f64); 2] = [(360.0, 100.0), (200.0, 100.0)];
/// 평소의 최소 크기. tauri.conf.json 의 minWidth, minHeight 와 같게.
const MIN_FREE: (f64, f64) = (360.0, 360.0);
/// 놓은 자리에서 붙을 자리로 미끄러져 들어가는 시간. styles.css 의 fx-dock 과 같게.
const GLIDE: Duration = Duration::from_millis(240);
/// Headland 창이 탐색기 창 가장자리에 이만큼 안으로 다가오면 (커서가 탐색기 창 밖에 있어도) 붙음.
const NEAR: i32 = 24;

#[derive(Clone, Copy, PartialEq, Debug)]
enum Side { Left, Right, Top, Bottom }

impl Side {
    /// 화면(uiMode.ts)에 알리는 이름: 탐색기 창의 어느 쪽에 붙었는지.
    fn name(self) -> &'static str {
        match self { Side::Left => "left", Side::Right => "right", Side::Top => "top", Side::Bottom => "bottom" }
    }
    /// 가로 띠인지 (위아래에 붙음).
    fn flat(self) -> bool { matches!(self, Side::Top | Side::Bottom) }
    fn opposite(self) -> Side {
        match self { Side::Left => Side::Right, Side::Right => Side::Left, Side::Top => Side::Bottom, Side::Bottom => Side::Top }
    }
}

#[derive(Clone, Copy)]
struct Dock {
    explorer: HWND,
    side: Side,
    size: i32,                   // 두께 (물리 픽셀): 세로 패널의 너비, 가로 띠의 높이. 붙은 채 크기를 조절하면 바뀜
    tall: bool,                  // 가로 띠를 키운 상태 (목록이나 창이 열려 있음)
    back: (i32, i32),            // 붙기 전 창 크기: 떨어지면 되돌림
    hooks: [HWINEVENTHOOK; 2],   // 탐색기 창을 따라가는 훅
    min: bool,                   // 탐색기 창을 따라 최소화한 상태 (사용자가 직접 최소화한 것과 구분)
}

static APP: OnceLock<tauri::AppHandle> = OnceLock::new();
/// 붙어 있는지. 다른 스레드(명령)에서도 읽으려고 스레드 로컬 밖에 둠.
static DOCKED: AtomicBool = AtomicBool::new(false);
thread_local! {
    static MAIN: Cell<HWND> = Cell::new(HWND::default());
    static DRAG: Cell<Option<(RECT, i32)>> = const { Cell::new(None) }; // 끌기(또는 크기 조절)를 시작한 순간의 창 자리와 화면 배율(DPI). 끝나면 비움
    static DOCK: Cell<Option<Dock>> = const { Cell::new(None) };
    static AIM: Cell<Option<(HWND, Side)>> = const { Cell::new(None) }; // 끄는 중: 미리 보기 창이 지금 가리키는 탐색기 창과 변
    static SLIDE: Cell<Option<(RECT, Instant)>> = const { Cell::new(None) }; // 미끄러져 들어가는 중: 출발한 창 자리와 시각
    static ROOT: RefCell<String> = const { RefCell::new(String::new()) }; // 붙은 탐색기 창을 따라 마지막으로 연 저장소 (같은 저장소를 다시 열지 않으려고)
    static LOOK: Cell<u64> = const { Cell::new(0) }; // 폴더 확인 순번: 늦게 끝난 옛 확인이 새 결과를 덮지 않게 함
}

pub fn docked() -> bool { DOCKED.load(Ordering::Relaxed) }

/// 메인 스레드(setup)에서 한 번. 메인 창의 끌기 시작과 끝, 앞으로 나옴, 자리 바뀜을 받음.
pub fn start(app: &tauri::AppHandle) {
    let Some(hwnd) = app.get_webview_window("main").and_then(|w| w.hwnd().ok()) else { return };
    MAIN.set(HWND(hwnd.0 as _));
    let _ = APP.set(app.clone());
    let pid = std::process::id();
    // SAFETY: 콜백은 프로세스가 끝날 때까지 살아 있는 함수이고, 이 스레드의 메시지 루프에서 불림(OUTOFCONTEXT)
    unsafe {
        SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_MOVESIZEEND, None, Some(on_own), pid, 0, WINEVENT_OUTOFCONTEXT);
        SetWinEventHook(EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_LOCATIONCHANGE, None, Some(on_own), pid, 0, WINEVENT_OUTOFCONTEXT);
    }
    // 미리 보기 창은 끄는 도중에 만들면 끌기가 멈칫하므로, 앱이 뜨고 조금 뒤에 만들어 숨겨 둠
    // ponytail: 쓰지 않는 동안에도 webview 하나를 차지함. 아까우면 직접 그리는 창(GDI)으로
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(2));
        make_ghost(&app);
    });
}

/// 미리 보기 창을 만들어 숨겨 둠: 클릭이 통과하는 투명한 창이고 내용은 화면(main.tsx 의 Ghost)이 그림.
/// 메인 창이 주인이라 늘 메인 창 바로 위에 뜨고 메인 창과 함께 닫힘.
fn make_ghost(app: &tauri::AppHandle) {
    let Some(main) = app.get_webview_window("main") else { return };
    let Ok(b) = tauri::WebviewWindowBuilder::new(app, "ghost", tauri::WebviewUrl::App("index.html?win=ghost".into())).parent(&main) else { return };
    // 자료 폴더가 같은 창끼리 브라우저 옵션이 다르면 WebView2 가 창을 만들지 못함: 메인 창(tauri.conf.json)과 같게
    let args = app.config().app.windows.first().and_then(|w| w.additional_browser_args.clone()).unwrap_or_default();
    if let Ok(w) = b.additional_browser_args(&args).title("Headland").transparent(true).decorations(false).shadow(false).resizable(false).skip_taskbar(true).focused(false).visible(false).build() {
        let _ = w.set_ignore_cursor_events(true);
    }
}

/// 따라 연 저장소 기억을 지움 (명령 dock_forget): 화면이 그 저장소를 열지 않았을 때
pub fn forget(app: &tauri::AppHandle) {
    let _ = app.run_on_main_thread(|| drop(ROOT.take()));
}

/// 가로 띠를 키우거나 되돌림 (명령 dock_room). 세로 패널이거나 붙어 있지 않으면 기억만 하거나 아무 일도 없음.
pub fn room(app: &tauri::AppHandle, on: bool) {
    let _ = app.run_on_main_thread(move || {
        let Some(mut d) = DOCK.get() else { return };
        d.tall = on;
        DOCK.set(Some(d));
        sync();
    });
}

unsafe extern "system" fn on_own(_: HWINEVENTHOOK, event: u32, hwnd: HWND, id_object: i32, _: i32, _: u32, _: u32) {
    let ours = MAIN.get();
    if hwnd != ours || id_object != 0 /* OBJID_WINDOW: 창 자체 (안쪽 요소가 아님) */ { return; }
    match event {
        EVENT_SYSTEM_MOVESIZESTART => DRAG.set(win_rect(ours).map(|r| (r, px(96, ours)))),
        EVENT_SYSTEM_MOVESIZEEND => on_drop(),
        // Headland 를 앞으로 꺼내면 붙은 탐색기 창도 바로 뒤로 따라옴
        EVENT_SYSTEM_FOREGROUND => if let Some(d) = DOCK.get() { stack(ours, d.explorer) },
        // 끄는 중: 지금 놓으면 붙을 자리를 미리 보여 줌.
        // 끌거나 크기를 조절하는 중이 아닌데 자리가 바뀜(최대화했다 되돌림 등): 붙은 자리로 다시 맞춤
        EVENT_OBJECT_LOCATIONCHANGE => if DRAG.get().is_some() { preview(aim()) } else { wake(); sync() },
        _ => {}
    }
}

/// 붙은 탐색기 창이 최소화된 동안 Headland 만 다시 꺼냄(작업 표시줄, 시작 메뉴): 탐색기 창도 같이 꺼냄.
/// 이것이 없으면 sync 가 탐색기 창을 따라 Headland 를 도로 최소화해서, 잠깐 보였다가 사라짐.
fn wake() {
    let Some(d) = DOCK.get() else { return };
    let ours = MAIN.get();
    // SAFETY: 창 핸들만 넘김. 사라진 창이면 실패할 뿐
    unsafe {
        if !IsIconic(d.explorer).as_bool() || IsIconic(ours).as_bool() { return; }
        let _ = ShowWindow(d.explorer, SW_SHOWNOACTIVATE);
    }
    stack(ours, d.explorer);
}

unsafe extern "system" fn on_explorer(_: HWINEVENTHOOK, event: u32, hwnd: HWND, id_object: i32, _: i32, _: u32, _: u32) {
    let Some(d) = DOCK.get() else { return };
    if hwnd != d.explorer || id_object != 0 { return; }
    match event {
        EVENT_SYSTEM_FOREGROUND => stack(d.explorer, MAIN.get()),
        EVENT_OBJECT_DESTROY => undock(),
        EVENT_OBJECT_LOCATIONCHANGE => sync(),
        // 창 제목이 바뀜: 다른 폴더로 옮겼거나 탭을 바꿈
        // ponytail: 제목(폴더 이름)이 같은 다른 폴더로 옮기면 놓침. 문제 되면 탐색기의 탐색 이벤트(DWebBrowserEvents2)를 받게
        EVENT_OBJECT_NAMECHANGE => look(d.explorer),
        _ => {}
    }
}

fn win_rect(h: HWND) -> Option<RECT> {
    let mut r = RECT::default();
    // SAFETY: r 은 유효한 RECT
    unsafe { GetWindowRect(h, &mut r) }.ok().map(|_| r)
}

fn dwm<T: Default>(h: HWND, attr: DWMWINDOWATTRIBUTE) -> Option<T> {
    let mut v = T::default();
    // SAFETY: v 는 T 크기의 유효한 버퍼이고 크기를 함께 넘김
    unsafe { DwmGetWindowAttribute(h, attr, &mut v as *mut T as _, size_of::<T>() as u32) }.ok().map(|_| v)
}

/// 눈에 보이는 테두리. GetWindowRect 는 보이지 않는 크기 조절 테두리까지 넣어 주므로 그대로 맞대면 틈이 생김.
fn frame(h: HWND) -> Option<RECT> {
    dwm(h, DWMWA_EXTENDED_FRAME_BOUNDS).or_else(|| win_rect(h))
}

/// 논리 픽셀을 그 창이 있는 화면의 물리 픽셀로.
fn px(logical: i32, h: HWND) -> i32 {
    // SAFETY: 창 핸들만 넘김
    logical * unsafe { GetDpiForWindow(h) } as i32 / 96
}

fn class(h: HWND) -> String {
    let mut b = [0u16; 64];
    // SAFETY: b 는 유효한 버퍼
    let n = unsafe { GetClassNameW(h, &mut b) };
    String::from_utf16_lossy(&b[..n.max(0) as usize])
}

/// `under` 를 `top` 바로 뒤에 둠 (활성화는 바꾸지 않음). 창 고정(항상 위)을 켠 동안은 그 상태를 깨지 않게 건드리지 않음.
fn stack(top: HWND, under: HWND) {
    // SAFETY: 창 핸들만 넘김. 사라진 창이면 실패할 뿐
    unsafe {
        if GetWindowLongW(MAIN.get(), GWL_EXSTYLE) as u32 & WS_EX_TOPMOST.0 != 0 { return; }
        let _ = SetWindowPos(under, Some(top), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }
}

/// 붙어 있는 동안과 평소의 창 최소 크기를 바꿈.
fn set_min(size: (f64, f64)) {
    if let Some(w) = APP.get().and_then(|a| a.get_webview_window("main")) {
        let _ = w.set_min_size(Some(tauri::LogicalSize::new(size.0, size.1)));
    }
}

/// 화면에 실제로 보이는 다른 프로그램의 창을 앞에 있는 것부터.
/// 건너뜀: Headland 자신의 창, 숨은 창, 클릭이 통과하는 덧씌움 창, 다른 가상 데스크톱 등에 가려진(cloaked) 창
fn tops() -> impl Iterator<Item = HWND> {
    let pid = std::process::id();
    // SAFETY: 창 핸들을 읽기만 함
    std::iter::successors(unsafe { GetTopWindow(None) }.ok(), |&h| unsafe { GetWindow(h, GW_HWNDNEXT) }.ok()).filter(move |&h| unsafe {
        let mut owner = 0u32;
        GetWindowThreadProcessId(h, Some(&mut owner));
        owner != pid && IsWindowVisible(h).as_bool() && GetWindowLongW(h, GWL_EXSTYLE) as u32 & WS_EX_TRANSPARENT.0 == 0 && !dwm::<u32>(h, DWMWA_CLOAKED).is_some_and(|c| c != 0)
    })
}

/// 그 점에서 맨 앞에 있는 창이 탐색기 폴더 창이면 그 창. 다른 창이 가리고 있으면 None.
fn explorer_at(pt: POINT) -> Option<HWND> {
    tops().find(|&h| frame(h).is_some_and(|r| pt.x >= r.left && pt.x < r.right && pt.y >= r.top && pt.y < r.bottom)).filter(|&h| class(h) == "CabinetWClass")
}

/// 두 창이 n 픽셀 안으로 가까운지 (겹쳐 있어도 가까운 것).
fn near(a: &RECT, b: &RECT, n: i32) -> bool {
    a.left <= b.right + n && b.left <= a.right + n && a.top <= b.bottom + n && b.top <= a.bottom + n
}

/// 창 안쪽에서 그 점에 가장 가까운 점.
fn clamp(pt: POINT, r: &RECT) -> POINT {
    POINT { x: pt.x.clamp(r.left, (r.right - 1).max(r.left)), y: pt.y.clamp(r.top, (r.bottom - 1).max(r.top)) }
}

/// 끌고 온 Headland 창(ours: 보이는 테두리)을 놓으면 붙을 탐색기 폴더 창: 커서 아래의 창, 없으면 Headland 창이 n 픽셀 안으로 다가간 창.
/// 커서에서 가장 가까운 쪽이 다른 창에 가려진 탐색기 창은 치지 않음: 보이지 않는 창에 붙지 않게.
fn explorer_near(pt: POINT, ours: &RECT, n: i32) -> Option<HWND> {
    explorer_at(pt).or_else(|| {
        tops().filter(|&h| class(h) == "CabinetWClass").find(|&h| frame(h).is_some_and(|e| near(&e, ours, n) && explorer_at(clamp(pt, &e)) == Some(h)))
    })
}

/// 탐색기 창이 지금 보여 주는 폴더 경로. 내 PC 같은 가상 폴더면 None.
fn explorer_path(top: HWND) -> Option<String> {
    // SAFETY: 이 스레드에서 COM 을 켜고, COM 객체를 모두 놓은 뒤(클로저 끝) 끔. pidl 은 받은 쪽이 CoTaskMemFree 로 해제
    unsafe {
        if CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_err() { return None; }
        let path = (|| {
            // Windows 11 은 탭마다 항목이 따로 있고 창 핸들은 같음: 맨 앞의 탭 창이 지금 보이는 탭
            let tab = FindWindowExW(Some(top), None, w!("ShellTabWindowClass"), None).ok();
            let wins: IShellWindows = CoCreateInstance(&ShellWindows, None, CLSCTX_LOCAL_SERVER).ok()?;
            (0..wins.Count().ok()?).find_map(|i| {
                let sp: IServiceProvider = wins.Item(&VARIANT::from(i)).ok()?.cast().ok()?;
                let browser: IShellBrowser = sp.QueryService(&SID_STopLevelBrowser).ok()?;
                let h = browser.GetWindow().ok()?;
                if h != top && Some(h) != tab { return None; }
                let folder: IPersistFolder2 = browser.QueryActiveShellView().ok()?.cast::<IFolderView>().ok()?.GetFolder().ok()?;
                let pidl = folder.GetCurFolder().ok()?;
                let mut buf = [0u16; 260];
                let ok = SHGetPathFromIDListW(pidl, &mut buf).as_bool();
                CoTaskMemFree(Some(pidl as _));
                ok.then(|| String::from_utf16_lossy(&buf[..buf.iter().position(|&c| c == 0).unwrap_or(0)]))
            })
        })();
        CoUninitialize();
        path
    }
}

/// 창이 있는 모니터의 작업 영역 (작업 표시줄 제외).
fn work_area(h: HWND) -> RECT {
    let mut mi = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
    // SAFETY: mi 는 cbSize 를 채운 유효한 구조체
    unsafe { let _ = GetMonitorInfoW(MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST), &mut mi); }
    mi.rcWork
}

/// 탐색기 창의 어느 변에 붙을지 정함. None 이면 붙지 않음.
/// ex: 탐색기 창의 보이는 테두리, work: 그 창이 있는 모니터의 작업 영역, w: 세로 패널의 너비, h: 가로 띠의 높이, pt: 놓은 순간의 커서.
/// 모두 화면 좌표(물리 픽셀). 탐색기 창이 최대화되어 있으면 ex 가 work 를 꽉 채움.
fn dock_side(ex: &RECT, work: &RECT, w: i32, h: i32, pt: POINT) -> Option<Side> {
    use Side::*;
    let fits = |s: Side| match s {
        Left => ex.left - w >= work.left,
        Right => ex.right + w <= work.right,
        Top => ex.top - h >= work.top,
        Bottom => ex.bottom + h <= work.bottom,
    };
    let far = |s: Side| match s { Left => pt.x - ex.left, Right => ex.right - pt.x, Top => pt.y - ex.top, Bottom => ex.bottom - pt.y };
    let mut order = [Left, Right, Top, Bottom];
    order.sort_by_key(|&s| far(s));
    // 커서에 가장 가까운 변 먼저, 거기 자리가 없으면 맞은편, 그래도 없으면 나머지를 가까운 순서로. 어디에도 없으면 붙지 않음
    [order[0], order[0].opposite()].into_iter().chain(order).find(|&s| fits(s))
}

/// 붙은 자리 (보이는 테두리 기준). size: 두께, room: 가로 띠를 키웠을 때의 높이(키우지 않았으면 None).
fn target(side: Side, size: i32, room: Option<i32>, e: &RECT, work: &RECT) -> RECT {
    match side {
        Side::Left => RECT { left: e.left - size, right: e.left, ..*e },
        Side::Right => RECT { left: e.right, right: e.right + size, ..*e },
        Side::Top | Side::Bottom => {
            let top = if side == Side::Top { e.top - size } else { e.bottom };
            let (top, h) = match room {
                // 키운 높이가 화면 아래로 넘치면 넘친 만큼 위로 올림 (탐색기 창을 덮게 됨)
                Some(h) => (top.min(work.bottom - h).max(work.top), h),
                None => (top, size),
            };
            RECT { top, bottom: top + h, ..*e }
        }
    }
}

/// 끌어 놓은 것인지: 크기가 바뀌었으면 크기 조절이고, 자리가 그대로면 제목 줄을 누르기만 한 것.
/// scaled: 그사이 화면 배율이 바뀜. 배율이 다른 모니터로 끌면 창 크기도 그 배율로 바뀌므로 크기는 보지 않음
fn moved(from: &RECT, now: &RECT, scaled: bool) -> bool {
    let size = |r: &RECT| (r.right - r.left, r.bottom - r.top);
    (scaled || size(from) == size(now)) && (from.left, from.top) != (now.left, now.top)
}

/// 끄는 중인 창을 지금 놓으면 붙을 탐색기 창과 변. 끄는 중이 아니거나(크기 조절 포함) 붙을 곳이 없으면 None.
/// 미리 보기와 실제로 붙기가 이것 하나를 같이 써서, 보여 준 자리와 붙는 자리가 늘 같음.
fn aim() -> Option<(HWND, Side)> {
    let ours = MAIN.get();
    let (from, dpi) = DRAG.get()?;
    if !moved(&from, &win_rect(ours)?, dpi != px(96, ours)) { return None; }
    let mut pt = POINT::default();
    // SAFETY: pt 는 유효한 POINT
    unsafe { GetCursorPos(&mut pt) }.ok()?;
    let ex = explorer_near(pt, &frame(ours)?, px(NEAR, ours))?;
    let side = dock_side(&frame(ex)?, &work_area(ex), thickness(Side::Left, ex), thickness(Side::Top, ex), pt)?;
    Some((ex, side))
}

/// 그 변에 붙을 때의 두께: 이미 같은 모양(세로, 가로)으로 붙어 있었으면 사용자가 맞춰 둔 두께, 아니면 기본.
fn thickness(side: Side, ex: HWND) -> i32 {
    DOCK.get().filter(|o| o.side.flat() == side.flat()).map_or(px(if side.flat() { BAR_H } else { PANEL_W }, ex), |o| o.size)
}

/// 미리 보기 창을 붙을 자리에 띄우거나(Some) 숨김(None). 가리키는 곳이 그대로면 아무 일도 없음.
fn preview(hit: Option<(HWND, Side)>) {
    // 미리 보기 창이 아직 없으면(앱이 막 뜸) 기억하지 않고 다음 움직임에 다시 해 봄
    let Some(ghost) = APP.get().and_then(|a| a.get_webview_window("ghost")) else { return };
    let Ok(g) = ghost.hwnd() else { return };
    if AIM.replace(hit) == hit { return; }
    let _ = ghost.emit_to("ghost", "dock-aim", hit.map_or("", |(_, side)| side.name()));
    let at = hit.and_then(|(ex, side)| Some(target(side, thickness(side, ex), None, &frame(ex)?, &work_area(ex))));
    // SAFETY: 창 핸들만 넘김. 활성화하지 않아 끌기를 방해하지 않음
    unsafe {
        match at {
            Some(t) => { let _ = SetWindowPos(HWND(g.0 as _), None, t.left, t.top, t.right - t.left, t.bottom - t.top, SWP_NOZORDER | SWP_NOACTIVATE | SWP_SHOWWINDOW); }
            None => { let _ = ShowWindow(HWND(g.0 as _), SW_HIDE); }
        }
    }
}

/// 메인 창을 끌거나 크기 조절한 것이 끝남. 끌어 놓은 것이면: 미리 보기가 가리키던 곳에 붙고, 붙을 곳이 없으면 (붙어 있었다면) 떨어짐.
fn on_drop() {
    let ours = MAIN.get();
    let hit = aim();
    preview(None);
    let (Some((from, dpi)), Some(now)) = (DRAG.take(), win_rect(ours)) else { return };
    if !moved(&from, &now, dpi != px(96, ours)) {
        // 붙은 채 크기를 조절함: 맞춘 두께는 기억하고 나머지는 탐색기 창에 다시 맞춤
        if let (Some(mut d), Some(f)) = (DOCK.get(), frame(ours)) {
            if !(d.tall && d.side.flat()) {
                d.size = if d.side.flat() { f.bottom - f.top } else { f.right - f.left };
                DOCK.set(Some(d));
            }
            sync();
        }
        return;
    }
    match hit {
        Some((ex, side)) => dock(ex, side),
        None => undock(),
    }
}

/// 붙은 탐색기 창이 지금 보는 폴더가 git 저장소 안이면 그 저장소를 엶 (붙은 직후와, 탐색기에서 다른 폴더로 옮겼을 때).
/// 저장소가 아니거나 내 PC 같은 가상 폴더면 보던 것을 그대로 둠.
fn look(ex: HWND) {
    let n = LOOK.get() + 1;
    LOOK.set(n);
    let ex = ex.0 as isize; // HWND 는 스레드를 넘지 못해 숫자로 넘김
    // 탐색기에 묻는 일(COM)과 git 실행은 창을 멈추지 않게 따로 함
    std::thread::spawn(move || {
        let Some(root) = explorer_path(HWND(ex as _))
            .and_then(|p| crate::finish(crate::git_in(&p, ["rev-parse", "--show-toplevel"])).ok())
            .map(|o| crate::normalize_path(o.trim()))
        else { return };
        let Some(app) = APP.get() else { return };
        let _ = app.run_on_main_thread(move || {
            // 버림: 그새 더 새 확인이 시작됨, 떨어졌거나 다른 창에 붙음, 같은 저장소 안에서 폴더만 옮김
            if LOOK.get() != n || DOCK.get().is_none_or(|d| d.explorer.0 as isize != ex) || ROOT.with_borrow(|r| *r == root) { return; }
            ROOT.set(root.clone());
            let _ = app.emit_to("main", "dock-open", root); // 저장소 열기 창의 opener-open 과 같은 일을 하되, 창이 떠 있으면 받지 않음
        });
    });
}

fn dock(ex: HWND, side: Side) {
    let ours = MAIN.get();
    let Some(r) = win_rect(ours) else { return };
    let old = DOCK.get();
    if let Some(o) = old { unhook(o); }
    let back = old.map_or((r.right - r.left, r.bottom - r.top), |o| o.back);
    let size = thickness(side, ex);
    let mut pid = 0u32;
    // SAFETY: pid 는 유효한 u32
    unsafe { GetWindowThreadProcessId(ex, Some(&mut pid)) };
    // SAFETY: 콜백은 프로세스가 끝날 때까지 살아 있는 함수이고, 이 스레드(메인)의 메시지 루프에서 불림
    // ponytail: 탐색기 프로세스가 낸 이벤트만 받음. 다른 프로그램이 탐색기 창을 옮기면 다음 이벤트까지 늦게 따라감, 문제 되면 전역 훅으로
    let hook = |min, max| unsafe { SetWinEventHook(min, max, None, Some(on_explorer), pid, 0, WINEVENT_OUTOFCONTEXT) };
    let hooks = [hook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND), hook(EVENT_OBJECT_DESTROY, EVENT_OBJECT_NAMECHANGE)];
    set_min(MIN_DOCKED[side.flat() as usize]);
    DOCK.set(Some(Dock { explorer: ex, side, size, tall: false, back, hooks, min: false }));
    DOCKED.store(true, Ordering::Relaxed);
    let Some(app) = APP.get() else { return };
    let _ = app.emit_to("main", "dock", side.name());
    ROOT.take(); // 새로 붙었으면 보던 저장소와 같아도 다시 엶
    look(ex);
    // 놓은 자리에서 붙을 자리로 미끄러져 들어감: 끝날 때까지 짧은 간격으로 자리를 다시 잡음
    SLIDE.set(Some((r, Instant::now())));
    sync();
    stack(ours, ex);
    std::thread::spawn(move || {
        let end = Instant::now() + GLIDE + Duration::from_millis(40);
        while Instant::now() < end {
            std::thread::sleep(Duration::from_millis(8));
            let _ = app.run_on_main_thread(sync);
        }
    });
}

/// 탐색기 창의 지금 자리에 맞춰 붙임. 미끄러져 들어가는 중이면 출발 자리와 붙을 자리 사이의 지금 자리.
fn sync() {
    let Some(mut d) = DOCK.get() else { return };
    let ours = MAIN.get();
    // SAFETY: 창 핸들만 넘김. 사라진 창이면 실패할 뿐
    unsafe {
        if !IsWindow(Some(d.explorer)).as_bool() { return undock(); }
        if IsIconic(d.explorer).as_bool() {
            if !IsIconic(ours).as_bool() {
                d.min = true;
                DOCK.set(Some(d));
                let _ = ShowWindow(ours, SW_SHOWMINNOACTIVE);
            }
            return;
        }
        if d.min {
            d.min = false;
            DOCK.set(Some(d));
            let _ = ShowWindow(ours, SW_SHOWNOACTIVATE);
        }
        // 탐색기 창이 최대화되면 옆자리가 없음: 제자리에 둠. Headland 가 최소화, 최대화된 동안도 건드리지 않음
        if IsZoomed(d.explorer).as_bool() || IsIconic(ours).as_bool() || IsZoomed(ours).as_bool() { return; }
    }
    let (Some(e), Some(f), Some(r)) = (frame(d.explorer), frame(ours), win_rect(ours)) else { return };
    let room = (d.tall && d.side.flat()).then(|| px(ROOM_H, ours));
    let t = target(d.side, d.size, room, &e, &work_area(d.explorer));
    // 보이는 테두리끼리 맞닿게, 보이지 않는 테두리(r 과 f 의 차이)만큼 넓힘
    let mut to = RECT { left: t.left - (f.left - r.left), top: t.top - (f.top - r.top), right: t.right + (r.right - f.right), bottom: t.bottom + (r.bottom - f.bottom) };
    if let Some((from, start)) = SLIDE.get() {
        let k = start.elapsed().as_secs_f32() / GLIDE.as_secs_f32();
        if k >= 1.0 {
            SLIDE.set(None);
        } else {
            let k = k * k; // 점점 빨라짐: 끌려 들어가는 느낌
            let mix = |a: i32, b: i32| a + ((b - a) as f32 * k).round() as i32;
            to = RECT { left: mix(from.left, to.left), top: mix(from.top, to.top), right: mix(from.right, to.right), bottom: mix(from.bottom, to.bottom) };
        }
    }
    if (to.left, to.top, to.right, to.bottom) == (r.left, r.top, r.right, r.bottom) { return; }
    // SAFETY: 위와 같음
    unsafe { let _ = SetWindowPos(ours, None, to.left, to.top, to.right - to.left, to.bottom - to.top, SWP_NOZORDER | SWP_NOACTIVATE); }
}

fn unhook(d: Dock) {
    // SAFETY: SetWinEventHook 이 준 핸들 (실패해 빈 값이어도 실패할 뿐)
    for h in d.hooks { unsafe { let _ = UnhookWinEvent(h); } }
}

/// 떨어짐: 따라가기를 멈추고 붙기 전 크기로 되돌림 (자리는 그대로). 최대화, 최소화된 동안이면 풀었을 때의 크기만 바꿈
fn undock() {
    let Some(d) = DOCK.take() else { return };
    unhook(d);
    SLIDE.set(None);
    let ours = MAIN.get();
    // SAFETY: 창 핸들만 넘김
    unsafe {
        if d.min { let _ = ShowWindow(ours, SW_SHOWNOACTIVATE); }
        let mut p = WINDOWPLACEMENT { length: size_of::<WINDOWPLACEMENT>() as u32, ..Default::default() };
        if (IsZoomed(ours).as_bool() || IsIconic(ours).as_bool()) && GetWindowPlacement(ours, &mut p).is_ok() {
            let n = &mut p.rcNormalPosition;
            (n.right, n.bottom) = (n.left + d.back.0, n.top + d.back.1);
            if IsIconic(ours).as_bool() { p.showCmd = SW_SHOWMINNOACTIVE.0 as u32; }
            let _ = SetWindowPlacement(ours, &p);
        } else {
            let _ = SetWindowPos(ours, None, 0, 0, d.back.0, d.back.1, SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE);
        }
    }
    set_min(MIN_FREE);
    DOCKED.store(false, Ordering::Relaxed);
    if let Some(app) = APP.get() { let _ = app.emit_to("main", "dock", ""); }
}

#[cfg(test)]
mod tests {
    use super::*;

    const fn rc(left: i32, top: i32, right: i32, bottom: i32) -> RECT { RECT { left, top, right, bottom } }
    const fn pt(x: i32, y: i32) -> POINT { POINT { x, y } }
    const WORK: RECT = rc(0, 0, 1920, 1040);

    #[test]
    fn drop_is_a_move_only() {
        let from = rc(100, 100, 500, 400);
        assert!(moved(&from, &rc(300, 150, 700, 450), false)); // 끌어 옮김
        assert!(!moved(&from, &from, false)); // 제목 줄을 누르기만 함
        assert!(!moved(&from, &rc(100, 100, 600, 400), false)); // 오른쪽 가장자리로 크기 조절
        assert!(!moved(&from, &rc(50, 100, 500, 400), false)); // 왼쪽 가장자리로 크기 조절 (자리도 바뀌지만 크기가 바뀜)
        assert!(moved(&from, &rc(2000, 150, 2600, 600), true)); // 배율이 1.5배인 옆 모니터로 끌어 옮김
    }

    #[test]
    fn side_is_nearest_edge_with_room() {
        let side = |ex: &RECT, x, y| dock_side(ex, &WORK, 420, 200, pt(x, y));
        // 사방에 자리가 넉넉함: 커서에 가장 가까운 변
        let ex = rc(700, 300, 1300, 800);
        assert_eq!(side(&ex, 1250, 550), Some(Side::Right));
        assert_eq!(side(&ex, 750, 550), Some(Side::Left));
        assert_eq!(side(&ex, 1000, 320), Some(Side::Top));
        assert_eq!(side(&ex, 1000, 780), Some(Side::Bottom));
        // 가까운 변에 자리가 없음: 맞은편
        assert_eq!(side(&rc(1200, 300, 1800, 800), 1750, 550), Some(Side::Left));
        assert_eq!(side(&rc(700, 100, 1300, 600), 1000, 120), Some(Side::Bottom));
        // 맞은편에도 없음(화면 왼쪽 절반에 위아래로 꽉 참): 나머지 중 자리가 있는 쪽
        assert_eq!(side(&rc(0, 0, 960, 1040), 480, 20), Some(Side::Right));
        // 딱 맞는 자리는 됨, 1픽셀 모자라면 안 됨 (위아래는 꽉 차 있음)
        assert_eq!(side(&rc(0, 0, 1500, 1040), 1400, 500), Some(Side::Right));
        assert_eq!(side(&rc(0, 0, 1501, 1040), 1400, 500), None);
        // 최대화(작업 영역을 꽉 채움): 붙지 않음
        assert_eq!(side(&WORK, 960, 500), None);
        // 커서가 탐색기 창 밖(Headland 창을 옆에 가져다 댐): 커서가 넘어간 쪽
        assert_eq!(side(&ex, 1400, 550), Some(Side::Right));
        assert_eq!(side(&ex, 1000, 900), Some(Side::Bottom));
        // 왼쪽에 둘째 모니터가 있어 좌표가 음수인 작업 영역
        assert_eq!(dock_side(&rc(-1900, 300, -1300, 800), &rc(-1920, 0, 0, 1040), 420, 200, pt(-1850, 550)), Some(Side::Right));
    }

    #[test]
    fn near_is_within_reach() {
        let ex = rc(700, 300, 1300, 800);
        assert!(near(&rc(1320, 400, 1700, 700), &ex, 24)); // 오른쪽으로 20 떨어짐
        assert!(!near(&rc(1325, 400, 1700, 700), &ex, 24)); // 25 떨어짐
        assert!(near(&rc(900, 500, 1100, 600), &ex, 24)); // 겹침
        assert!(!near(&rc(1310, 830, 1700, 1000), &ex, 24)); // 옆으로는 가깝지만 아래로 멂
        // 가려졌는지 볼 점: 커서에서 가장 가까운 탐색기 창 안쪽 점
        assert_eq!(clamp(pt(1500, 100), &ex), pt(1299, 300));
        assert_eq!(clamp(pt(1000, 500), &ex), pt(1000, 500));
    }

    #[test]
    fn target_touches_the_explorer_edge() {
        let ex = rc(700, 300, 1300, 800);
        assert_eq!(target(Side::Right, 420, None, &ex, &WORK), rc(1300, 300, 1720, 800));
        assert_eq!(target(Side::Left, 420, None, &ex, &WORK), rc(280, 300, 700, 800));
        assert_eq!(target(Side::Top, 200, None, &ex, &WORK), rc(700, 100, 1300, 300));
        assert_eq!(target(Side::Bottom, 200, None, &ex, &WORK), rc(700, 800, 1300, 1000));
        // 세로 패널은 키우지 않음
        assert_eq!(target(Side::Right, 420, Some(560), &ex, &WORK), rc(1300, 300, 1720, 800));
        // 가로 띠를 키움: 위에 붙은 띠는 제자리에서 아래로(탐색기 창을 덮음), 아래에 붙은 띠는 화면 아래로 넘친 만큼 위로
        assert_eq!(target(Side::Top, 200, Some(560), &ex, &WORK), rc(700, 100, 1300, 660));
        assert_eq!(target(Side::Bottom, 200, Some(560), &ex, &WORK), rc(700, 480, 1300, 1040));
        assert_eq!(target(Side::Bottom, 200, Some(560), &rc(700, 100, 1300, 400), &WORK), rc(700, 400, 1300, 960));
    }
}
