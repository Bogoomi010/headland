//! 붙을 자리 미리 보기 창 (dock.rs 가 창을 끄는 동안 띄움): 놓으면 Headland 가 차지할 자리를 반투명하게 덮고, 탐색기 창과 맞닿을 변은 빛 띠, 가운데 딱지에 붙는 쪽과 모양.
//! 클릭이 통과하는 창에 GDI+ 로 직접 그리고, 숨길 때 없앰: 웹뷰로 만들어 숨겨 두면 쓰지 않는 동안에도 메모리를 30MB 넘게 차지함 (렌더러 하나, 투명한 창의 GPU 표면).

use std::cell::Cell;
use std::result::Result::Ok; // GdiPlus 에도 같은 이름의 값이 있음
use std::sync::{Mutex, OnceLock};

use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, POINT, RECT, SIZE, WPARAM};
use windows::Win32::Graphics::Gdi::{AC_SRC_ALPHA, AC_SRC_OVER, BITMAPINFO, BITMAPINFOHEADER, BLENDFUNCTION, CreateCompatibleDC, CreateDIBSection, DIB_RGB_COLORS, DeleteDC, DeleteObject, SelectObject};
use windows::Win32::Graphics::GdiPlus::*;
use windows::Win32::UI::WindowsAndMessaging::*;
use windows::core::{HSTRING, PCWSTR, w};

use super::Side;

/// 화면이 알려 주는 글 (번역은 화면에만 있음): 왼쪽, 오른쪽, 위, 아래에 붙음, 세로 패널, 가로 띠. 그리고 글꼴.
pub struct Words { pub text: [String; 6], pub font: String }
pub static WORDS: Mutex<Option<Words>> = Mutex::new(None);

thread_local! { static WIN: Cell<Option<HWND>> = const { Cell::new(None) }; }

unsafe extern "system" fn proc(h: HWND, m: u32, a: WPARAM, b: LPARAM) -> LRESULT { unsafe { DefWindowProcW(h, m, a, b) } }

/// 자리 at 에 띄움 (이미 있으면 옮기고 다시 그림). scale: 화면 배율. 메인 창이 주인이라 늘 그 바로 위. 활성화하지 않아 끌기를 방해하지 않음. 메인 스레드에서만.
pub(super) fn show(owner: HWND, at: RECT, side: Side, scale: f32, dark: bool) -> bool {
    let (w, h) = (at.right - at.left, at.bottom - at.top);
    if w <= 0 || h <= 0 { return false; }
    // SAFETY: 만든 GDI 객체는 이 함수 안에서 놓아줌. bits 는 w * h * 4 바이트이고 dib 를 지우기 전까지 유효함
    unsafe {
        let win = WIN.get().or_else(|| {
            RegisterClassW(&WNDCLASSW { lpfnWndProc: Some(proc), lpszClassName: w!("HeadlandDockGhost"), ..Default::default() }); // 두 번째부터는 실패할 뿐
            CreateWindowExW(WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW, w!("HeadlandDockGhost"), w!("Headland"), WS_POPUP, at.left, at.top, w, h, Some(owner), None, None, None).ok()
        });
        let Some(win) = win else { return false };
        WIN.set(Some(win));
        let dc = CreateCompatibleDC(None);
        let info = BITMAPINFO { bmiHeader: BITMAPINFOHEADER { biSize: size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, ..Default::default() }, ..Default::default() };
        let mut bits = std::ptr::null_mut();
        let mut ok = false;
        if let Ok(dib) = CreateDIBSection(Some(dc), &info, DIB_RGB_COLORS, &mut bits, None, 0) {
            let old = SelectObject(dc, dib.into());
            paint(bits.cast(), w, h, side, scale, dark);
            let blend = BLENDFUNCTION { BlendOp: AC_SRC_OVER as u8, SourceConstantAlpha: 255, AlphaFormat: AC_SRC_ALPHA as u8, ..Default::default() };
            ok = UpdateLayeredWindow(win, None, Some(&POINT { x: at.left, y: at.top }), Some(&SIZE { cx: w, cy: h }), Some(dc), Some(&POINT::default()), COLORREF(0), Some(&blend), ULW_ALPHA).is_ok();
            SelectObject(dc, old);
            let _ = DeleteObject(dib.into());
        }
        let _ = DeleteDC(dc);
        let _ = ShowWindow(win, SW_SHOWNOACTIVATE);
        ok
    }
}

/// 없앰. 떠 있지 않으면 아무 일도 없음.
pub(super) fn hide() {
    // SAFETY: show 가 같은 스레드에서 만든 창
    if let Some(w) = WIN.take() { let _ = unsafe { DestroyWindow(w) }; }
}

/// 모서리가 r 만큼 둥근 사각형.
unsafe fn round(x: f32, y: f32, w: f32, h: f32, r: f32) -> *mut GpPath {
    unsafe {
        let (mut p, d) = (std::ptr::null_mut(), r * 2.0);
        GdipCreatePath(FillModeAlternate, &mut p);
        for (ax, ay, from) in [(x, y, 180.0), (x + w - d, y, 270.0), (x + w - d, y + h - d, 0.0), (x, y + h - d, 90.0)] { GdipAddPathArc(p, ax, ay, d, d, from, 90.0); }
        GdipClosePathFigure(p);
        p
    }
}

/// bits(위에서 아래로, 미리 곱한 BGRA, w * h * 4 바이트, 0 으로 채워져 있음)에 그림. 색은 theme.css 의 --color-brand 와 같게.
unsafe fn paint(bits: *mut u8, w: i32, h: i32, side: Side, s: f32, dark: bool) {
    static START: OnceLock<()> = OnceLock::new();
    START.get_or_init(|| { let mut token = 0; unsafe { GdiplusStartup(&mut token, &GdiplusStartupInput { GdiplusVersion: 1, ..Default::default() }, std::ptr::null_mut()) }; });
    let brand = if dark { 0x8b5cff } else { 0x7132f5u32 };
    let argb = |a: f32| ((a * 255.0).round() as u32) << 24 | brand;
    const FORMAT: i32 = 0xE200B; // PixelFormat32bppPARGB
    // SAFETY: 부르는 쪽이 bits 의 크기를 지킴. GDI+ 객체는 모두 끝에서 놓아줌 (만들지 못한 것은 null 이고, null 에 대한 호출은 오류만 돌려줌)
    unsafe {
        let (mut img, mut g) = (std::ptr::null_mut(), std::ptr::null_mut());
        GdipCreateBitmapFromScan0(w, h, w * 4, FORMAT, Some(bits), &mut img);
        GdipGetImageGraphicsContext(img.cast(), &mut g);
        GdipSetSmoothingMode(g, SmoothingModeAntiAlias);
        GdipSetPixelOffsetMode(g, PixelOffsetModeHalf);
        GdipSetTextRenderingHint(g, TextRenderingHintAntiAlias);
        let fill = |color: u32, draw: &dyn Fn(*mut GpBrush)| { let mut b = std::ptr::null_mut(); GdipCreateSolidFill(color, &mut b); draw(b.cast()); GdipDeleteBrush(b.cast()); };
        let (fw, fh) = (w as f32, h as f32);

        // 바탕과 점선 테두리
        let p = round(0.0, 0.0, fw, fh, 8.0 * s);
        fill(argb(0.16), &|b| { GdipFillPath(g, b, p); });
        GdipDeletePath(p);
        let (p, mut pen) = (round(s, s, fw - 2.0 * s, fh - 2.0 * s, 7.0 * s), std::ptr::null_mut());
        GdipCreatePen1(argb(1.0), 2.0 * s, UnitPixel, &mut pen);
        GdipSetPenDashArray(pen, [3.0f32, 2.0].as_ptr(), 2);
        GdipDrawPath(g, pen, p);
        GdipDeletePen(pen);
        GdipDeletePath(p);

        // 맞닿을 변의 빛 띠(3px)와 그 번짐 (CSS 의 box-shadow 0 0 14px 3px 처럼: 띠보다 3px 넓은 그림자를 표준편차 7px 로 흐림)
        let strip = |from: f32, wide: f32, a: f32| fill(argb(a), &|b| {
            let (x, y, w, h) = match side { Side::Right => (from, 0.0, wide, fh), Side::Left => (fw - from - wide, 0.0, wide, fh), Side::Bottom => (0.0, from, fw, wide), Side::Top => (0.0, fh - from - wide, fw, wide) };
            GdipFillRectangle(g, b, x, y, w, h);
        });
        let band = (3.0 * s).round();
        strip(0.0, band, 1.0);
        for i in 0..(22.0 * s) as i32 { strip(band + i as f32, 1.0, 0.7 / (1.0 + (1.7 * (i as f32 + 0.5 - 3.0 * s) / (7.0 * s)).exp())); }

        // 가운데 딱지
        if let Some(words) = &*WORDS.lock().unwrap_or_else(|e| e.into_inner()) {
            let (mut fam, mut fmt) = (std::ptr::null_mut(), std::ptr::null_mut());
            if GdipCreateFontFamilyFromName(&HSTRING::from(&words.font), std::ptr::null_mut(), &mut fam).0 != 0 { GdipGetGenericFontFamilySansSerif(&mut fam); }
            GdipCreateStringFormat(0x1000 /* 줄을 바꾸지 않음 */, 0, &mut fmt);
            GdipSetStringFormatAlign(fmt, StringAlignmentCenter);
            GdipSetStringFormatLineAlign(fmt, StringAlignmentCenter);
            // [글, 글자 크기, 굵게, 줄 높이, 색]
            let lines = [(&words.text[side as usize], 14.0 * s, FontStyleBold.0, 20.0 * s, 0xffffffffu32), (&words.text[if side.flat() { 5 } else { 4 }], 11.2 * s, FontStyleRegular.0, 16.0 * s, 0xd9ffffff)].map(|(t, size, style, high, color)| {
                let (mut font, text, mut r) = (std::ptr::null_mut(), HSTRING::from(t.as_str()), RectF::default());
                GdipCreateFont(fam, size, style, UnitPixel, &mut font);
                GdipMeasureString(g, PCWSTR(text.as_ptr()), -1, font, &RectF { Width: 1e4, Height: 1e3, ..Default::default() }, fmt, &mut r, std::ptr::null_mut(), std::ptr::null_mut());
                (font, text, r.Width - size / 3.0, high, color) // 잰 너비에는 글 양옆에 글자 크기의 1/6 씩 여백이 들어 있음
            });
            let (bw, bh) = ((lines[0].2.max(lines[1].2) + 28.0 * s).ceil(), (lines[0].3 + lines[1].3 + 12.0 * s).ceil());
            let (bx, mut y) = (((fw - bw) / 2.0).round(), ((fh - bh) / 2.0).round());
            let p = round(bx, y, bw, bh, 8.0 * s);
            fill(argb(1.0), &|b| { GdipFillPath(g, b, p); });
            GdipDeletePath(p);
            y += 6.0 * s;
            for (font, text, _, high, color) in lines {
                fill(color, &|b| { GdipDrawString(g, PCWSTR(text.as_ptr()), -1, font, &RectF { X: bx, Y: y, Width: bw, Height: high }, fmt, b); });
                GdipDeleteFont(font);
                y += high;
            }
            GdipDeleteStringFormat(fmt);
            GdipDeleteFontFamily(fam);
        }
        GdipDeleteGraphics(g);
        GdipDisposeImage(img.cast());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paints_the_drop_place() {
        *WORDS.lock().unwrap() = Some(Words { text: ["왼쪽에 붙음", "Docks on the right", "위에 붙음", "아래에 붙음", "세로 패널", "Horizontal strip"].map(String::from), font: "Segoe UI".into() });
        for (side, edge) in [(Side::Left, (418, 80)), (Side::Right, (1, 80)), (Side::Top, (60, 298)), (Side::Bottom, (60, 1))] {
            let mut px = vec![0u8; 420 * 300 * 4];
            unsafe { paint(px.as_mut_ptr(), 420, 300, side, 1.0, false) };
            let at = |(x, y): (usize, usize)| { let i = (y * 420 + x) * 4; [px[i], px[i + 1], px[i + 2], px[i + 3]] };
            assert_eq!(at(edge), [0xf5, 0x32, 0x71, 255], "맞닿을 변의 빛 띠 {side:?}");
            assert_eq!(at((210, 60))[3], 41, "바탕은 16% {side:?}");
            assert_eq!(at((210, 129)), [0xf5, 0x32, 0x71, 255], "딱지 {side:?}");
            assert!((126..174).any(|y| (150..270).any(|x| at((x, y))[1] > 200)), "흰 글자 {side:?}");
            if let Ok(d) = std::env::var("GHOST_OUT") { std::fs::write(format!("{d}/{side:?}.bgra"), &px).unwrap(); }
        }
        // 화면 밖에 띄웠다 없앰
        assert!(show(HWND::default(), RECT { left: -30000, top: -30000, right: -29580, bottom: -29700 }, Side::Right, 1.5, true));
        hide();
        assert!(WIN.get().is_none());
    }
}
