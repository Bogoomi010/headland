# 시험용 VM 안에서 창을 다루는 도우미 (Win32). VM 의 바탕 화면에서 돌림: vm.ps1 run 'python\python.exe win.py <명령> ...'
#   info                         Headland 창, 탐색기 창들, 작업 영역, 커서
#   open <폴더>                  탐색기 창을 열고 새 창의 핸들을 돌려줌
#   place <hwnd> x y w h         창을 그 자리에 (창 좌표)
#   rects <탐색기 hwnd>          Headland 창과 그 탐색기 창의 자리, 최소화 여부, 미리 보기 창
#   top x y                      그 점에서 맨 앞에 있는 창
#   drag x1 y1 x2 y2 [머무는 초] 왼쪽 버튼으로 끌어서, 놓기 전(held)과 놓은 뒤(dropped)의 상태를 돌려줌
#   sys <hwnd> min|restore|close 최소화, 되돌리기, 닫기
#   dlg                          떠 있는 확인 창(OS 대화 상자, 클래스 #32770): 자리, 제목, 주인 창과 그 창이 막혔는지(enabled), 맨 앞 창
#   click x y                    왼쪽 버튼으로 한 번 누름 (확인 창의 단추나 ✕ 를 실제 마우스로)
import ctypes, json, subprocess, sys, time
from ctypes import wintypes as W

u, k, d = ctypes.windll.user32, ctypes.windll.kernel32, ctypes.windll.dwmapi
u.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
u.PostMessageW.argtypes = [W.HWND, W.UINT, W.WPARAM, W.LPARAM]
u.SetWindowPos.argtypes = [W.HWND, W.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, W.UINT]
u.WindowFromPoint.argtypes = [W.POINT]; u.WindowFromPoint.restype = W.HWND
u.GetAncestor.argtypes = [W.HWND, W.UINT]; u.GetAncestor.restype = W.HWND
u.GetWindowLongW.argtypes = [W.HWND, ctypes.c_int]
for f in (u.IsWindow, u.IsIconic, u.IsWindowVisible, u.GetDpiForWindow): f.argtypes = [W.HWND]

def tops():
    out = []
    @ctypes.WINFUNCTYPE(W.BOOL, W.HWND, W.LPARAM)
    def cb(h, _):
        out.append(h); return True
    u.EnumWindows(cb, 0)
    return out

def cls(h):
    b = ctypes.create_unicode_buffer(64); u.GetClassNameW(W.HWND(h), b, 64); return b.value

def title(h):
    b = ctypes.create_unicode_buffer(256); u.GetWindowTextW(W.HWND(h), b, 256); return b.value

def rect(h, visible=True):  # visible: 눈에 보이는 테두리 (보이지 않는 크기 조절 테두리 제외)
    r = W.RECT()
    if not visible or d.DwmGetWindowAttribute(W.HWND(h), 9, ctypes.byref(r), 16) != 0:
        u.GetWindowRect(W.HWND(h), ctypes.byref(r))
    return [r.left, r.top, r.right, r.bottom]

def through(h): return bool(u.GetWindowLongW(h, -20) & 0x20)  # 클릭이 통과하는 창 (WS_EX_TRANSPARENT)

def tauri(ghost):  # Headland 의 메인 창, 또는 미리 보기 창
    for h in tops():
        if cls(h) == 'Tauri Window' and through(h) == ghost and (ghost or u.IsWindowVisible(h)): return h
    return 0

def explorers(): return [h for h in tops() if cls(h) == 'CabinetWClass']

def cursor():
    p = W.POINT(); u.GetCursorPos(ctypes.byref(p)); return [p.x, p.y]

def state(ex=0):
    b, g = tauri(False), tauri(True)
    return {'headland': b, 'headland_rect': rect(b) if b else None, 'headland_min': bool(b and u.IsIconic(b)),
            'ghost_visible': bool(g and u.IsWindowVisible(g)), 'ghost_rect': rect(g, False) if g else None,
            'explorer_rect': rect(ex) if ex and u.IsWindow(ex) else None, 'explorer_min': bool(ex and u.IsWindow(ex) and u.IsIconic(ex))}

cmd, a = sys.argv[1], sys.argv[2:]
if cmd == 'info':
    wa = W.RECT(); u.SystemParametersInfoW(0x0030, 0, ctypes.byref(wa), 0)
    b = tauri(False)
    out = {**state(), 'dpi': u.GetDpiForWindow(b) if b else 0, 'work': [wa.left, wa.top, wa.right, wa.bottom], 'cursor': cursor(), 'explorers': explorers()}
elif cmd == 'open':
    before = set(explorers())
    subprocess.Popen(['explorer.exe', a[0]])
    new = []
    for _ in range(60):
        time.sleep(0.25)
        new = [h for h in explorers() if h not in before and u.IsWindowVisible(h)]
        if new: break
    out = {'explorer': new[0] if new else 0}
elif cmd == 'place':
    h = int(a[0]); x, y, w, hh = map(int, a[1:5])
    u.SetWindowPos(h, None, x, y, w, hh, 0x0014)
    time.sleep(0.4); out = {'rect': rect(h)}
elif cmd == 'rects':
    out = state(int(a[0]))
elif cmd == 'top':
    h = u.GetAncestor(u.WindowFromPoint(W.POINT(int(a[0]), int(a[1]))), 2)
    out = {'hwnd': h, 'class': cls(h), 'title': title(h)}
elif cmd == 'drag':
    x1, y1, x2, y2 = map(int, a[:4]); hold = float(a[4]) if len(a) > 4 else 0.7
    u.SetCursorPos(x1, y1); time.sleep(0.15)
    u.mouse_event(0x0002, 0, 0, 0, 0); time.sleep(0.25)
    n = 24
    for i in range(1, n + 1):
        u.SetCursorPos(x1 + (x2 - x1) * i // n, y1 + (y2 - y1) * i // n); u.mouse_event(0x0001, 0, 0, 0, 0); time.sleep(0.02)
    time.sleep(hold)
    out = {'held': state()}
    u.mouse_event(0x0004, 0, 0, 0, 0); time.sleep(0.9)
    out['dropped'] = state()
elif cmd == 'dlg':
    u.GetWindow.argtypes = [W.HWND, W.UINT]; u.GetWindow.restype = W.HWND; u.IsWindowEnabled.argtypes = [W.HWND]
    def info(h): return {'hwnd': h, 'class': cls(h), 'title': title(h), 'enabled': bool(u.IsWindowEnabled(h))} if h else None
    ds = [h for h in tops() if cls(h) == '#32770' and u.IsWindowVisible(h)]
    out = {'dialogs': [{**info(h), 'rect': rect(h), 'owner': info(u.GetWindow(h, 4))} for h in ds], 'foreground': info(u.GetForegroundWindow()),
           'headland': [info(h) for h in tops() if cls(h) == 'Tauri Window' and u.IsWindowVisible(h)]}
elif cmd == 'click':
    u.SetCursorPos(int(a[0]), int(a[1])); time.sleep(0.15)
    u.mouse_event(0x0002, 0, 0, 0, 0); time.sleep(0.08); u.mouse_event(0x0004, 0, 0, 0, 0); time.sleep(0.5)
    out = {'ok': True}
elif cmd == 'sys':
    h = int(a[0])
    if a[1] == 'close': u.PostMessageW(h, 0x0010, 0, 0)
    else: u.PostMessageW(h, 0x0112, 0xF020 if a[1] == 'min' else 0xF120, 0)
    time.sleep(0.8); out = {'ok': True}
else:
    sys.exit('unknown command: ' + cmd)
print(json.dumps(out))
