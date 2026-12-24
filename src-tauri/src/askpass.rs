//! ssh 가 키 passphrase, 처음 보는 서버 확인을 물을 때 (git 이 HTTPS 사용자 이름, 비밀번호를 물을 때도) Headland 안의 입력 창으로 묻기.
//! git 을 실행할 때 SSH_ASKPASS 에 headland.exe 자신을 넣음. ssh 가 그걸 실행하면 main 의 askpass 모드(`client`)가
//! 켜져 있는 Headland 에 127.0.0.1 TCP 로 질문을 넘기고, 받은 답을 stdout 에 씀. 숨은 콘솔에서 영원히 기다리는 일이 없어짐.
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{mpsc, Mutex, OnceLock};

use tauri::{AppHandle, Emitter};

const ADDR: &str = "HEADLAND_ASKPASS_ADDR";
const TOKEN: &str = "HEADLAND_ASKPASS_TOKEN";
/// 묻지 않고 바로 실패하게 할 때 넣는 없는 프로그램 이름
const NONE: &str = "headland-no-askpass";

static SERVER: OnceLock<(String, String)> = OnceLock::new(); // (주소, 토큰)
static WAITING: Mutex<Vec<(u64, mpsc::Sender<Option<String>>)>> = Mutex::new(Vec::new());
static NEXT: AtomicU64 = AtomicU64::new(1);

/// 앱 시작 때 한 번: 질문 받을 통로를 엶. 실패하면 git 은 묻는 대신 바로 실패함 (`env` 참고)
pub fn start(app: AppHandle) {
    let Ok(l) = TcpListener::bind("127.0.0.1:0") else { return };
    let Ok(addr) = l.local_addr() else { return };
    // ponytail: 표준 라이브러리의 무작위 해시 키로 만든 토큰. 같은 PC 의 다른 프로그램이 가짜 질문을 넣지 못하게 하는 정도면 충분
    let r = || std::hash::BuildHasher::hash_one(&std::collections::hash_map::RandomState::new(), 0u8);
    let token = format!("{:016x}{:016x}", r(), r());
    let _ = SERVER.set((addr.to_string(), token.clone()));
    std::thread::spawn(move || {
        for s in l.incoming().flatten() {
            let (app, token) = (app.clone(), token.clone());
            std::thread::spawn(move || { let _ = serve(s, &app, &token); });
        }
    });
}

/// 질문 하나: 토큰 한 줄 + 질문(여러 줄일 수 있음) → 화면에 띄우고 답을 기다림. 답은 "1"+값, 취소면 빈 응답
fn serve(mut s: TcpStream, app: &AppHandle, token: &str) -> std::io::Result<()> {
    let mut r = BufReader::new(s.try_clone()?);
    let mut got = String::new();
    r.read_line(&mut got)?;
    if got.trim_end() != token {
        return Ok(());
    }
    let mut prompt = String::new();
    r.read_to_string(&mut prompt)?;
    let id = NEXT.fetch_add(1, Ordering::Relaxed);
    let (tx, rx) = mpsc::channel();
    WAITING.lock().unwrap().push((id, tx));
    if app.emit("askpass", serde_json::json!({ "id": id, "prompt": prompt.trim_end() })).is_err() {
        reply(id, None);
    }
    if let Ok(Some(answer)) = rx.recv() {
        s.write_all(format!("1{answer}").as_bytes())?;
    }
    Ok(())
}

/// 입력 창의 답 (None = 취소)
#[tauri::command]
pub fn askpass_reply(id: u64, answer: Option<String>) {
    if answer.is_none() {
        crate::declined();
    }
    reply(id, answer);
}

fn reply(id: u64, answer: Option<String>) {
    let mut w = WAITING.lock().unwrap();
    if let Some(i) = w.iter().position(|(k, _)| *k == id) {
        let _ = w.swap_remove(i).1.send(answer);
    }
}

/// 모든 git 호출: 물을 일이 생기면 Headland 입력 창으로. 사용자가 직접 정한 SSH_ASKPASS 가 있으면 그대로 둠
pub fn env(cmd: &mut Command) {
    if std::env::var_os("SSH_ASKPASS").is_some() {
        return;
    }
    match (SERVER.get(), std::env::current_exe()) {
        (Some((addr, token)), Ok(exe)) => cmd.env("SSH_ASKPASS", exe).env(ADDR, addr).env(TOKEN, token),
        _ => cmd.env("SSH_ASKPASS", NONE),
    };
    cmd.env("SSH_ASKPASS_REQUIRE", "force");
}

/// 백그라운드 작업(자동 fetch): 아무도 기다리지 않으니 묻지 않고 바로 실패
pub fn never(cmd: &mut Command) {
    cmd.env("SSH_ASKPASS", NONE).env("SSH_ASKPASS_REQUIRE", "force").env_remove(ADDR).env_remove(TOKEN);
}

/// askpass 모드 (main 맨 앞): ssh 가 `headland.exe "<질문>"` 으로 실행했을 때. 그 밖에는 None 이라 앱이 그대로 뜸
pub fn client() -> Option<i32> {
    let addr = std::env::var(ADDR).ok()?;
    // 답을 받지 않는 알림(보안 키를 만지라는 말): 입력 창을 띄우면 끝난 뒤에도 남음
    if std::env::var("SSH_ASKPASS_PROMPT").is_ok_and(|v| v == "none") {
        return Some(0);
    }
    let prompt = std::env::args().nth(1).unwrap_or_default();
    Some(match ask(&addr, &prompt) {
        Some(a) => { println!("{a}"); 0 }
        None => 1,
    })
}

fn ask(addr: &str, prompt: &str) -> Option<String> {
    let mut s = TcpStream::connect(addr).ok()?;
    write!(s, "{}\n{prompt}", std::env::var(TOKEN).ok()?).ok()?;
    s.shutdown(Shutdown::Write).ok()?;
    let mut out = String::new();
    s.read_to_string(&mut out).ok()?;
    out.strip_prefix('1').map(str::to_owned)
}
