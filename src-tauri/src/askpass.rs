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

/// 질문 하나: 토큰 한 줄 + 질문(여러 줄일 수 있음) → 화면에 띄우고 답을 기다림. 답은 "1"+값+줄바꿈, 취소면 "0"+줄바꿈.
// 줄바꿈이 끝 표시: 그사이 앱이 띄운 다른 git 이 이 연결을 쥐고 있으면 EOF 대신 reset 으로 끊겨, EOF 를 기다리면 받은 답까지 버리게 됨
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
    let line = rx.recv().ok().flatten().map_or_else(|| "0\n".to_string(), |answer| format!("1{answer}\n"));
    s.write_all(line.as_bytes())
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

/// 백그라운드 작업(자동 fetch): 아무도 기다리지 않으니 묻지 않고 바로 실패. git 은 GIT_ASKPASS, core.askPass 를 SSH_ASKPASS 보다 먼저 씀 (GIT_ASKPASS 가 그 가운데 먼저)
pub fn never(cmd: &mut Command) {
    cmd.env("GIT_ASKPASS", NONE).env("SSH_ASKPASS", NONE).env("SSH_ASKPASS_REQUIRE", "force").env_remove(ADDR).env_remove(TOKEN);
}

/// askpass 모드 (main 맨 앞): ssh 가 `headland.exe "<질문>"` 으로 실행했을 때. 그 밖에는 None 이라 앱이 그대로 뜸
pub fn client() -> Option<i32> {
    let addr = std::env::var(ADDR).ok()?;
    // 답을 받지 않는 알림(보안 키를 만지라는 말): 입력 창을 띄우면 끝난 뒤에도 남음
    if std::env::var("SSH_ASKPASS_PROMPT").is_ok_and(|v| v == "none") {
        return Some(0);
    }
    let prompt = std::env::args().nth(1).unwrap_or_default();
    Some(match std::env::var(TOKEN).ok().and_then(|token| ask(&addr, &token, &prompt)) {
        Some(a) => { println!("{a}"); 0 }
        None => 1,
    })
}

fn ask(addr: &str, token: &str, prompt: &str) -> Option<String> {
    let mut s = TcpStream::connect(addr).ok()?;
    write!(s, "{token}\n{prompt}").ok()?;
    s.shutdown(Shutdown::Write).ok()?;
    let mut out = String::new();
    BufReader::new(s).read_line(&mut out).ok()?; // 한 줄만: EOF 를 기다리지 않음 (serve 의 설명)
    out.strip_prefix('1')?.strip_suffix('\n').map(str::to_owned) // 줄바꿈이 없으면 덜 받은 것
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn answer_ends_at_newline_without_eof() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = l.local_addr().unwrap().to_string();
        // 연결은 돌려받아 시험이 끝날 때까지 열어 둠. 마지막 것만 줄바꿈 없이 쓰기를 닫음
        let server = std::thread::spawn(move || {
            ["1 pw \n", "0\n", "1cut"].map(|answer| {
                let mut s = l.accept().unwrap().0;
                s.write_all(answer.as_bytes()).unwrap();
                if !answer.ends_with('\n') {
                    s.shutdown(Shutdown::Write).unwrap();
                }
                s
            })
        });
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || tx.send([(); 3].map(|_| ask(&addr, "token", "prompt"))));
        let got = rx.recv_timeout(std::time::Duration::from_secs(10)).expect("EOF 를 기다리며 멈춤");
        assert_eq!(got, [Some(" pw ".to_string()), None, None]);
        drop(server.join());
    }
}
