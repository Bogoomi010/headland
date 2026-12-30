mod askpass;
#[cfg(windows)]
mod dock;
mod keylogin;
mod sshkey;
pub use askpass::client as askpass_client;

use std::path::{Path, PathBuf};
use std::io::{BufRead, Read, Write};
use std::process::{Command, Stdio};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use notify_debouncer_mini::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{new_debouncer, DebounceEventResult, Debouncer};
use tauri::{Emitter, Manager};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

const ALLOWED: &[&str] = &[
    "status", "diff", "log", "show", "branch", "tag", "switch", "checkout", "add", "restore",
    "reset", "commit", "fetch", "pull", "push", "merge", "cherry-pick", "revert", "stash", "rev-parse",
    "for-each-ref", "remote", "clean", "rebase", "rm", "ls-files", "check-ignore", "blame", "worktree", "diff-tree", "update-index", "am", "var",
];

/// 지정한 파일에만 쓰는 `<명령> <옵션> -- <경로...>` 형태만 허용.
/// rm --cached: 파일은 남기고 추적만 끊음 (작업 폴더 파일 삭제 금지). clean -f: 지정한 파일만 지움 (폴더, 무시 파일 일괄 삭제 금지).
fn validate_files_only(args: &[String], flag: &str) -> Result<(), String> {
    match args {
        [_, f, dd, paths @ ..] if f == flag && dd == "--" && !paths.is_empty() => Ok(()),
        _ => Err(format!("{0} 은 `{0} {flag} -- <파일>` 형태만 허용됩니다", args[0])),
    }
}

/// remote: 목록(`remote`, `remote -v`), `add <이름> <주소>`, `set-url <이름> <주소>`, `remove <이름>` 만 허용. 주소는 클론과 같은 검사.
fn validate_remote(args: &[String]) -> Result<(), String> {
    let a: Vec<&str> = args.iter().map(String::as_str).collect();
    let name_ok = |n: &str| !n.is_empty() && !n.starts_with('-');
    match a.as_slice() {
        ["remote"] | ["remote", "-v"] => Ok(()),
        ["remote", "add" | "set-url", name, url] if name_ok(name) => validate_clone_url(url),
        ["remote", "remove", name] if name_ok(name) => Ok(()),
        _ => Err("허용되지 않은 remote 사용".into()),
    }
}

/// worktree: 목록(`list --porcelain`), `add <폴더> <branch>`, `remove [--force] <폴더>`, `prune` 만 허용.
fn validate_worktree(args: &[String]) -> Result<(), String> {
    let a: Vec<&str> = args.iter().map(String::as_str).collect();
    let ok = |s: &str| !s.is_empty() && !s.starts_with('-');
    match a.as_slice() {
        ["worktree", "list", "--porcelain"] | ["worktree", "prune"] => Ok(()),
        ["worktree", "add", path, branch] if ok(path) && ok(branch) => Ok(()),
        ["worktree", "remove", path] | ["worktree", "remove", "--force", path] if ok(path) => Ok(()),
        _ => Err("허용되지 않은 worktree 사용".into()),
    }
}

/// rebase: 편집기를 띄우는 대화형(-i), 명령 실행(-x) 금지.
fn validate_rebase(args: &[String]) -> Result<(), String> {
    if args.iter().any(|a| a == "-i" || a == "--interactive" || a == "-x" || a.starts_with("--exec") || (a.starts_with('-') && !a.starts_with("--") && a.contains(['i', 'x']))) {
        return Err("대화형 rebase 는 허용되지 않습니다".into());
    }
    Ok(())
}

/// 명령을 실행하는 옵션(--upload-pack, --receive-pack, --exec, --config)과 저장소 밖 파일을 쓰고 읽는 옵션(--output, --no-index, --file, --template, --contents, --pathspec-from-file).
const BLOCKED: &[&str] = &["--upload-pack", "--receive-pack", "--exec", "--config", "--output", "--no-index", "--file", "--template", "--contents", "--pathspec-from-file"];

/// git 은 긴 옵션을 겹치지 않는 앞부분만 써도 받음 (--exe 는 --exec): 금지 옵션으로 시작하는 것과 금지 옵션의 앞부분인 것을 모두 막음.
fn blocked_option(first: &str, a: &str) -> bool {
    let name = a.split('=').next().unwrap_or(a);
    // check-ignore --no-index 는 무시 목록 창이 씀 (index 를 보지 않고 무시 규칙만 확인. 파일 내용은 읽지 않음)
    // log 의 -c 는 설정이 아니라 합친 diff (--diff-merges=combined 가 없는 git 2.30 이하용)
    (a == "-c" && first != "log") || (name.len() > 2 && name.starts_with("--") && BLOCKED.iter().any(|b| (first != "check-ignore" || *b != "--no-index") && (name.starts_with(b) || b.starts_with(name))))
}

fn validate(args: &[String]) -> Result<(), String> {
    let first = args.first().ok_or("명령이 비어 있습니다")?;
    if !ALLOWED.contains(&first.as_str()) {
        return Err(format!("허용되지 않은 git 명령: {first}"));
    }
    // commit, tag, merge, stash push 의 -m 은 늘 값을 받음: 바로 뒤는 메시지 글이라 옵션 검사에서 뺌 (log 의 -m 은 값이 없어 빼지 않음).
    // 같은 명령의 -F <파일> 은 저장소 밖 파일을 메시지로 읽어 들이므로 막음
    let takes_msg = matches!(first.as_str(), "commit" | "tag" | "merge") || (first == "stash" && args.get(1).is_some_and(|a| a == "push"));
    let mut it = args.iter();
    while let Some(a) = it.next() {
        // `--` 뒤도 계속 검사함: pull 은 `--` 뒤 인자를 fetch 로 넘기고, 값을 받는 옵션(--trailer, -o 등)은 `--` 를 값으로 삼켜 그 뒤가 다시 옵션이 됨
        // -F 는 stash push 에는 없는 옵션이라 보지 않음 (고른 파일만 stash 할 때 `-F.txt` 같은 파일 이름이 막히지 않게)
        let short = takes_msg && first != "stash" && a.starts_with('-') && !a.starts_with("--");
        if blocked_option(first, a) || (short && a.contains('F')) {
            return Err(format!("허용되지 않은 옵션: {a}"));
        }
        // 메시지 값은 건너뜀. 정확히 -m, -am 일 때만: `-Sm` 은 git 이 m 을 -S 의 값으로 읽어 다음 인자가 옵션이 됨
        if takes_msg && (a == "-m" || a == "-am") {
            it.next();
        }
    }
    // diff 에 저장소 밖 경로 둘을 주면 git 이 --no-index 처럼 동작해 그 파일들의 내용을 보여 줌: 절대 경로와 .. 을 거부 (rev 의 `a..b` 는 경로 조각이 아님)
    let outside = |a: &String| {
        let b = a.as_bytes();
        a.starts_with(['/', '\\']) || (b.len() > 1 && b[1] == b':' && b[0].is_ascii_alphabetic()) || a.split(['/', '\\']).any(|c| c == "..")
    };
    if first == "diff" && args.iter().skip(1).any(outside) {
        return Err("저장소 밖 경로는 비교할 수 없습니다".into());
    }
    if first == "reset" && args.iter().any(|a| a == "--hard") {
        return Err("reset --hard 는 허용되지 않습니다".into());
    }
    match first.as_str() {
        "remote" => validate_remote(args),
        "clean" => validate_files_only(args, "-f"),
        "rebase" => validate_rebase(args),
        // 멈춰 있는 것을 잇거나 그만둘 때만 (패치를 읽어 들이지 않음)
        "am" if !matches!(args, [_, how] if matches!(how.as_str(), "--continue" | "--skip" | "--abort")) => Err(format!("허용되지 않은 git 명령: {}", args.join(" "))),
        // --sparse: sparse-checkout 범위 밖 파일이라 화면이 붙여 다시 부른 것
        "rm" => match args {
            [c, s, rest @ ..] if s == "--sparse" => validate_files_only(&[std::slice::from_ref(c), rest].concat(), "--cached"),
            _ => validate_files_only(args, "--cached"),
        },
        "worktree" => validate_worktree(args),
        // submodule 충돌을 고른 쪽의 commit 으로 정할 때만
        "update-index" if args.len() != 3 || args[1] != "--cacheinfo" || !args[2].starts_with("160000,") => Err("허용되지 않은 update-index 사용".into()),
        _ => Ok(()),
    }
}

/// 저장소 폴더 확인 (탐색기, 터미널 열기 공통).
fn existing_dir(path: &str) -> Result<&Path, String> {
    let p = Path::new(path);
    if p.is_file() {
        return Err(format!("폴더가 아니라 파일입니다: {path}"));
    }
    if path.trim().is_empty() || !p.is_dir() {
        return Err(format!("폴더가 없습니다: {path}"));
    }
    Ok(p)
}

/// 사용자가 적은 경로는 드라이브부터: 상대 경로는 앱이 실행된 폴더 기준으로 풀려 엉뚱한 폴더에 git init 이 됨
fn full_path(path: &str) -> Result<(), String> {
    if !Path::new(path).is_absolute() {
        return Err(format!("드라이브부터 시작하는 전체 경로를 입력하세요: {path}"));
    }
    Ok(())
}

/// 저장소 폴더를 Windows 탐색기로 열기.
#[tauri::command]
fn open_folder(path: String) -> Result<(), String> {
    let p = existing_dir(&path)?;
    Command::new("explorer.exe").arg(p).spawn().map_err(|e| format!("탐색기 실행 실패: {e}"))?;
    Ok(())
}

/// 저장소 폴더에서 터미널 열기: Windows Terminal(wt), 없으면 cmd.
#[tauri::command]
fn open_terminal(path: String) -> Result<(), String> {
    let p = existing_dir(&path)?;
    if no_repo_env(&mut Command::new("wt.exe")).arg("-d").arg(p).spawn().is_ok() {
        return Ok(());
    }
    no_repo_env(&mut Command::new("cmd.exe")).args(["/c", "start", "", "cmd.exe"]).current_dir(p).spawn().map_err(|e| format!("터미널 실행 실패: {e}"))?;
    Ok(())
}

/// 저장소 안 상대 경로 → 절대 경로 (상위 경로, 절대 경로 거부. ':' 는 드라이브 상대 경로 `C:x` 와 파일의 다른 스트림 `a.txt:s` 라서 거부).
// ponytail: 글자만 봄. 저장소 안의 바로가기 폴더(junction, symlink)를 거쳐 밖으로 나가는 경로는 못 막음 (지우기는 behind_links 가 막음). 필요해지면 canonicalize 한 뒤 저장소 경로로 시작하는지 볼 것
fn repo_file(repo: &str, rel: &str) -> Result<PathBuf, String> {
    let r = Path::new(rel);
    if repo.trim().is_empty() || rel.is_empty() || rel.split(['/', '\\']).any(|c| c == "..") || rel.contains(':') || r.is_absolute() || rel.starts_with('/') || rel.starts_with('\\') {
        return Err("허용되지 않은 경로".into());
    }
    let p = Path::new(repo).join(r);
    Ok(if rel.split(['/', '\\']).any(device_name) { verbatim(&p) } else { p })
}

/// Windows 가 장치로 읽는 이름 (nul, con.txt 등)이거나 끝의 점과 공백이 떨어져 나가는 이름. 셸에서 `> nul` 을 잘못 쓰면 이런 파일이 생김
fn device_name(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or("").trim_end().to_ascii_lowercase();
    let port = |p: &str| stem.strip_prefix(p).is_some_and(|n| n.len() == 1 && n != "0" && n.as_bytes()[0].is_ascii_digit());
    matches!(stem.as_str(), "con" | "prn" | "aux" | "nul") || port("com") || port("lpt") || name.ends_with(['.', ' '])
}

/// 이름을 풀이하지 않고 글자 그대로 여는 경로 (`\\?\`): 위와 같은 이름의 파일도 읽고 지울 수 있음
fn verbatim(p: &Path) -> PathBuf {
    let s = p.to_string_lossy().replace('/', "\\");
    PathBuf::from(match s.strip_prefix("\\\\") {
        Some(rest) if rest.starts_with("?\\") => s.clone(),
        Some(unc) => format!("\\\\?\\UNC\\{unc}"),
        None => format!("\\\\?\\{s}"),
    })
}

/// 경로의 어느 단계든 .git 폴더인가. Windows 는 이름 끝의 점과 공백을 떼고, 8.3 짧은 이름(GIT~1)도 같은 폴더로 봄.
fn in_git_dir(rel: &str) -> bool {
    rel.split(['/', '\\']).any(|c| matches!(c.trim_end_matches(['.', ' ']).to_ascii_lowercase().as_str(), ".git" | "git~1"))
}

/// .git 안의 파일 위치 (worktree 에서는 .git 이 파일이라 git 에게 실제 위치를 물음).
fn git_path(repo: &str, name: &str) -> Result<PathBuf, String> {
    let p = PathBuf::from(finish(git_in(repo, ["rev-parse", "--git-path", name]))?.trim());
    Ok(if p.is_absolute() { p } else { Path::new(repo).join(p) })
}

/// 바로 실행되는 형식은 '열기'로 실행하지 않음 (탐색기에서 보기로 대신).
const RUNNABLE: &[&str] = &[
    "exe", "com", "bat", "cmd", "ps1", "vbs", "vbe", "js", "jse", "wsf", "wsh", "wsc", "sct", "msi", "msp", "msix", "appx", "scr", "lnk", "url", "scf", "hta", "cpl", "reg", "pif",
    "chm", "jar", "msc", "py", "pyw", "application", "appref-ms", "settingcontent-ms", "diagcab",
];

/// 저장소 파일을 기본 프로그램으로 열기.
#[tauri::command]
fn open_path(repo: String, rel: String) -> Result<(), String> {
    let p = match rel.strip_prefix(".git/") {
        Some(name @ ("config" | "info/exclude")) => git_path(&repo, name)?,
        _ => repo_file(&repo, &rel)?,
    };
    if !p.is_file() {
        return Err(format!("파일이 없습니다: {rel}"));
    }
    // Windows 는 이름 끝의 점과 공백을 떼고 실행함 (a.cmd. 은 a.cmd)
    let ext = Path::new(rel.trim_end_matches(['.', ' '])).extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    if RUNNABLE.contains(&ext.as_str()) {
        return Err(format!("실행 파일(.{ext})은 열지 않습니다. '탐색기에서 보기'를 쓰세요."));
    }
    Command::new("explorer.exe").arg(&p).spawn().map_err(|e| format!("열기 실패: {e}"))?;
    Ok(())
}

/// 탐색기를 열어 그 파일을 선택한 상태로 보여 줌 (파일이 없으면 상위 폴더).
#[tauri::command]
fn reveal_path(repo: String, rel: String) -> Result<(), String> {
    let p = repo_file(&repo, &rel)?;
    let mut cmd = Command::new("explorer.exe");
    if p.exists() {
        let s = p.to_string_lossy().replace('/', "\\");
        #[cfg(windows)]
        cmd.raw_arg(format!("/select,\"{s}\"")); // 탐색기는 /select, 뒤 경로만 따옴표로 받아야 함
        #[cfg(not(windows))]
        cmd.arg(&s);
    } else {
        cmd.arg(p.parent().unwrap_or(Path::new(&repo)));
    }
    cmd.spawn().map_err(|e| format!("탐색기 실행 실패: {e}"))?;
    Ok(())
}

/// 저장소 최상위 .gitignore 끝에 패턴 한 줄 추가 (없으면 만듦, 이미 있으면 그대로).
#[tauri::command]
fn add_gitignore(repo: String, pattern: String) -> Result<(), String> {
    let pat = pattern.trim();
    if pat.is_empty() || pat.len() > 300 || pat.contains(['\n', '\r']) || pat.split('/').any(|c| c == "..") {
        return Err("허용되지 않은 무시 패턴".into());
    }
    let file = repo_file(&repo, ".gitignore")?;
    let raw = load_gitignore(&file)?;
    let old = shown(&raw);
    if old.lines().any(|l| l.trim() == pat) {
        return Ok(());
    }
    let sep = if old.is_empty() || old.ends_with('\n') { "" } else { "\n" };
    save_gitignore(&file, &raw, &format!("{old}{sep}{pat}\n"))
}

/// .gitignore 를 UTF-8 글로 읽음 (없으면 빈 글). UTF-8 이 아니면 거부: 읽지 못한 채 덮어쓰면 내용이 사라지거나 인코딩이 바뀜.
fn load_gitignore(file: &Path) -> Result<String, String> {
    match std::fs::read(file) {
        Ok(b) => String::from_utf8(b).map_err(|_| ".gitignore 가 UTF-8 이 아니라서 앱에서 고치지 않습니다. 편집기로 여세요.".to_string()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
        Err(e) => Err(format!(".gitignore 읽기 실패: {e}")),
    }
}

/// 화면용 글: BOM 떼고 줄 끝을 \n 으로.
fn shown(raw: &str) -> String {
    raw.strip_prefix('\u{feff}').unwrap_or(raw).replace("\r\n", "\n")
}

/// 화면에서 고친 글을 원래 파일(raw)의 줄 끝(CRLF)과 BOM 그대로 씀. 마지막 줄은 줄바꿈으로 끝냄.
fn save_gitignore(file: &Path, raw: &str, text: &str) -> Result<(), String> {
    let mut s = text.replace("\r\n", "\n");
    if !s.is_empty() && !s.ends_with('\n') {
        s.push('\n');
    }
    if raw.contains("\r\n") {
        s = s.replace('\n', "\r\n");
    }
    if raw.starts_with('\u{feff}') {
        s.insert(0, '\u{feff}');
    }
    if let Some(dir) = file.parent() {
        let _ = std::fs::create_dir_all(dir); // .git/info 가 없는 저장소
    }
    std::fs::write(file, s).map_err(|e| format!(".gitignore 쓰기 실패: {e}"))
}

/// 무시 목록 창이 고칠 수 있는 파일: 저장소 안의 .gitignore 들(맨 위, 하위 폴더)과 커밋되지 않는 .git/info/exclude.
fn ignore_file(repo: &str, rel: &str) -> Result<PathBuf, String> {
    if rel == ".git/info/exclude" {
        return git_path(repo, "info/exclude");
    }
    if in_git_dir(rel) || (rel != ".gitignore" && !rel.ends_with("/.gitignore")) {
        return Err("허용되지 않은 경로".into());
    }
    repo_file(repo, rel)
}

/// 무시 목록 창: 무시 파일 내용 (없으면 빈 글).
#[tauri::command]
fn read_gitignore(repo: String, rel: String) -> Result<String, String> {
    Ok(shown(&load_gitignore(&ignore_file(&repo, &rel)?)?))
}

/// 무시 목록 창 저장. base 는 창이 불러온 내용: 그 뒤 파일이 바깥에서 바뀌었으면 덮어쓰지 않음.
#[tauri::command]
fn write_gitignore(repo: String, rel: String, base: String, text: String) -> Result<(), String> {
    if text.len() > 1024 * 1024 {
        return Err(".gitignore 가 너무 큽니다".into());
    }
    let file = ignore_file(&repo, &rel)?;
    let raw = load_gitignore(&file)?;
    if shown(&raw) != base {
        return Err(".gitignore 가 바깥에서 바뀌었습니다. 다시 불러온 뒤 고치세요.".into());
    }
    save_gitignore(&file, &raw, &text)
}

/// 무시 목록 창: 지금 무시 패턴에 걸리는 항목마다 [패턴이 적힌 파일, 줄 번호, 걸린 경로].
/// 대상은 추적 안 된 무시 항목(폴더째 걸리면 폴더 하나로)과 추적 중인데 패턴에 걸리는 파일.
#[tauri::command]
async fn ignore_hits(repo: String) -> Result<Vec<(String, u32, String)>, String> {
    blocking(move || {
        existing_dir(&repo)?;
        let list = |args: &[&str]| git_in(&repo, args).output().map(|o| o.stdout).map_err(|e| format!("git 실행 실패: {e}"));
        let mut paths = list(&["ls-files", "-z", "-oi", "--exclude-standard", "--directory"])?;
        paths.extend(list(&["ls-files", "-z", "-ci", "--exclude-standard"])?);
        // 경로가 많으면 명령줄 길이를 넘으므로 표준 입력으로 넘김. 쓰기는 다른 스레드에서: 출력 파이프가 차면 서로 기다리다 멈춤
        let mut child = git_in(&repo, ["check-ignore", "-z", "-v", "--no-index", "--stdin"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| format!("git 실행 실패: {e}"))?;
        let mut stdin = child.stdin.take().ok_or("git 실행 실패: stdin")?;
        std::thread::spawn(move || {
            let _ = stdin.write_all(&paths);
        });
        let out = child.wait_with_output().map_err(|e| format!("git 실행 실패: {e}"))?.stdout;
        // -z -v 출력: <패턴 파일> NUL <줄 번호> NUL <패턴> NUL <경로> NUL
        let f: Vec<String> = out.split(|&b| b == 0).map(decode).collect();
        Ok(f.chunks_exact(4).map(|c| (c[0].replace('\\', "/"), c[1].parse().unwrap_or(0), c[3].clone())).collect())
    })
    .await
}

/// `git config <범위> --get <키>` 값 (없으면 빈 글).
fn config_get(repo: &str, scope: &[&str], key: &str) -> String {
    finish(git_in(repo, ["config"].iter().chain(scope).chain(&["--get", key]))).map(|s| s.trim().to_string()).unwrap_or_default()
}

/// 커밋 작성자 정보: [이 저장소 이름, 이 저장소 이메일, 전역 이름, 전역 이메일] (없으면 빈 글).
#[tauri::command]
async fn repo_identity(repo: String) -> Result<Vec<String>, String> {
    blocking(move || {
        existing_dir(&repo)?;
        let global = ["--global", "--includes"]; // includeIf 로 폴더마다 나눈 전역 설정도 따라감
        Ok(vec![
            config_get(&repo, &["--local"], "user.name"),
            config_get(&repo, &["--local"], "user.email"),
            config_get(&repo, &global, "user.name"),
            config_get(&repo, &global, "user.email"),
        ])
    })
    .await
}

/// 이 저장소만의 커밋 작성자 저장. 둘 다 비우면 저장소 설정을 지워 전역 설정을 따름.
/// config 는 일반 git 명령으로 열지 않음 (core.sshCommand 같은 키로 프로그램을 실행시킬 수 있음). 여기서는 user.name, user.email 만 다룸.
#[tauri::command]
async fn set_repo_identity(repo: String, name: String, email: String) -> Result<(), String> {
    blocking(move || {
        existing_dir(&repo)?;
        let (name, email) = (name.trim(), email.trim());
        if name.is_empty() != email.is_empty() || bad_identity(name) || bad_identity(email) {
            return Err("이름과 이메일을 모두 입력하세요".into());
        }
        for (key, v) in [("user.name", name), ("user.email", email)] {
            if v.is_empty() {
                let _ = finish(git_in(&repo, ["config", "--local", "--unset-all", key])); // 원래 없으면 실패(종료 코드 5)해도 됨
            } else {
                // --replace-all: 설정 파일에 같은 키가 둘 이상이면(손으로 고친 [user] 구역) 없이는 쓰지 못함. 작성자를 쓰는 곳은 모두 붙임
                finish(git_in(&repo, ["config", "--local", "--replace-all", key, v]))?;
            }
        }
        Ok(())
    })
    .await
}

/// 작성자 값으로 받지 않는 것: 옵션처럼 보이는 값, 줄바꿈, 너무 긴 값
fn bad_identity(v: &str) -> bool {
    v.starts_with('-') || v.contains(['\n', '\r']) || v.len() > 200
}

/// 전역 설정의 값 하나 (git config --global). 저장소 없이 읽고 씀
fn global_config(args: &[&str]) -> Result<String, String> {
    let mut cmd = git_command();
    cmd.args(["config", "--global"]).args(args);
    finish(cmd)
}

/// 전역 설정의 commit 작성자 [이름, 이메일] (없으면 빈 글). 저장소를 열지 않은 시작 화면에서도 읽음
#[tauri::command]
async fn global_identity() -> Result<Vec<String>, String> {
    blocking(|| Ok(["user.name", "user.email"].map(|k| global_config(&["--includes", "--get", k]).map(|s| s.trim().to_string()).unwrap_or_default()).to_vec())).await
}

/// 전역 설정의 commit 작성자를 바꿈. 저장소마다 따로 정한 값은 건드리지 않음
#[tauri::command]
async fn set_global_identity(name: String, email: String) -> Result<(), String> {
    blocking(move || {
        let (name, email) = (name.trim(), email.trim());
        if name.is_empty() || email.is_empty() || bad_identity(name) || bad_identity(email) {
            return Err("이름과 이메일을 모두 입력하세요".into());
        }
        global_config(&["--replace-all", "user.name", name])?;
        global_config(&["--replace-all", "user.email", email])?;
        Ok(())
    })
    .await
}

/// 저장소 값이 old 작성자인 저장소만: new 가 있으면 그 값으로 바꾸고, 없으면 저장소 값을 지워 전역 설정을 따르게 함. 바꿨는지 반환
fn retarget_local_author(repo: &str, old: [&str; 2], new: Option<[&str; 2]>) -> Result<bool, String> {
    if existing_dir(repo).is_err() || old.iter().all(|v| v.is_empty()) {
        return Ok(false);
    }
    let keys = ["user.name", "user.email"];
    // 저장소 값이 하나라도 있고, 실제로 쓰이는 작성자(저장소 값, 없으면 전역 값)가 old 인 저장소.
    // 이름이나 이메일 하나만 저장소에 둔 경우도 포함: 화면의 작성자 줄은 실제로 쓰이는 짝이라, 저장소 값끼리만 견주면 수정, 삭제가 말없이 아무 일도 안 함
    let local = keys.map(|k| config_get(repo, &["--local"], k));
    if effective_author(repo).is_none_or(|e| e != old) {
        return Ok(false);
    }
    if local.iter().all(|v| v.is_empty()) {
        // 전역 값을 따르는 저장소를 지우려는 것이면 할 일이 없음. 수정은 전역 값을 먼저 바꾸고 오므로, 아직 옛 작성자면 다른 설정 파일(includeIf 등)의 값임
        if new.is_none() && keys.map(|k| global_config(&["--includes", "--get", k]).unwrap_or_default().trim().to_string()) == old {
            return Ok(false);
        }
        let from = config_get(repo, &["--show-origin"], keys[1]);
        let path = from.split('\t').next().unwrap_or("").trim_start_matches("file:").to_string();
        return Err(format!("이 작성자는 다른 git 설정 파일에 있어 여기서 바꿀 수 없습니다. 그 파일을 직접 고치세요: {path}"));
    }
    for (i, key) in keys.iter().enumerate() {
        match new {
            Some(v) => drop(finish(git_in(repo, ["config", "--local", "--replace-all", key, v[i]]))?),
            None if !local[i].is_empty() => drop(finish(git_in(repo, ["config", "--local", "--unset-all", key]))?),
            None => {}
        };
    }
    Ok(true)
}

/// 작성자 수정, 삭제. repos 는 Headland 가 아는 저장소(열어 둔 것, 최근 것)이고 그 밖의 저장소는 건드리지 않음.
/// 수정(새 이름, 이메일): 전역 설정이 그 작성자면 전역을, 저장소 값이 그 작성자인 저장소는 저장소 값을 새 값으로 바꿈.
/// 삭제(새 값이 둘 다 빈 글): 저장소 값이 그 작성자인 저장소의 값을 지워 전역 설정을 따르게 함. 전역 설정은 건드리지 않음
#[tauri::command]
async fn edit_author(repos: Vec<String>, old_name: String, old_email: String, name: String, email: String) -> Result<(), String> {
    blocking(move || {
        let (name, email) = (name.trim(), email.trim());
        let old = [old_name.as_str(), old_email.as_str()];
        let new = if name.is_empty() && email.is_empty() {
            None
        } else if name.is_empty() || email.is_empty() || bad_identity(name) || bad_identity(email) {
            return Err("이름과 이메일을 모두 입력하세요".into());
        } else {
            Some([name, email])
        };
        if let Some(v) = new {
            let global = ["user.name", "user.email"].map(|k| global_config(&["--includes", "--get", k]).map(|s| s.trim().to_string()).unwrap_or_default());
            if global == old {
                global_config(&["--replace-all", "user.name", v[0]])?;
                global_config(&["--replace-all", "user.email", v[1]])?;
            }
        }
        // 저장소마다 git 을 여러 번 실행하므로 한꺼번에 돌림 (저장소가 많아도 기다림이 길어지지 않게)
        // 설정 파일이 같은 것(열린 탭이면서 최근 목록, 같은 저장소의 worktree 들)은 한 번만: 동시에 두 번 고치면 한쪽이 실패함
        let mut once = std::collections::HashMap::new();
        for r in &repos {
            let dir = resolve_git_dir(Path::new(r));
            once.entry(common_git_dir(&dir).unwrap_or(dir).to_string_lossy().replace('/', "\\").to_lowercase()).or_insert(r);
        }
        let failed = std::thread::scope(|s| {
            let jobs: Vec<_> = once.values().map(|r| s.spawn(move || retarget_local_author(r, old, new))).collect();
            jobs.into_iter().filter_map(|j| j.join().ok().and_then(|r| r.err())).next()
        });
        failed.map_or(Ok(()), Err)
    })
    .await
}

/// 저장소에서 실제로 쓰이는 commit 작성자 [이름, 이메일]: 저장소 값, 없으면 전역 값. 폴더가 없으면 None
fn effective_author(repo: &str) -> Option<[String; 2]> {
    existing_dir(repo).ok()?;
    // 저장소마다 git 을 한 번만 실행 (저장소를 열 때와 창에 들어올 때 목록의 모든 저장소를 물음). 같은 키가 여럿이면 마지막 값 (--get 과 같음)
    let out = finish(git_in(repo, ["config", "--get-regexp", r"^user\.(name|email)$"])).unwrap_or_default();
    Some(["user.name", "user.email"].map(|k| out.lines().filter_map(|l| l.strip_prefix(k)).next_back().unwrap_or("").trim().to_string()))
}

/// 저장소 여러 개의 작성자를 한 번에 (탭과 최근 목록을 작성자별로 거르는 데 씀). 순서는 받은 순서 그대로
#[tauri::command]
async fn repo_authors(repos: Vec<String>) -> Result<Vec<Option<[String; 2]>>, String> {
    blocking(move || {
        Ok(std::thread::scope(|s| {
            let jobs: Vec<_> = repos.iter().map(|r| s.spawn(move || effective_author(r))).collect();
            jobs.into_iter().map(|j| j.join().unwrap_or(None)).collect()
        }))
    })
    .await
}

/// 백그라운드 자동 fetch: 사용자가 누른 것이 아니므로 로그인 창을 띄우지 않고 조용히 실패.
#[tauri::command]
async fn auto_fetch(repo: String, remote: String) -> Result<(), String> {
    blocking(move || {
        existing_dir(&repo)?;
        let mut cmd = git_in(&repo, ["fetch", "--prune"]);
        if !remote.is_empty() {
            cmd.args(["--", &remote]);
        }
        cmd.env("GCM_INTERACTIVE", "never");
        askpass::never(&mut cmd);
        finish_net(cmd, 0).map(|_| ()) // 취소할 수 있게: 서버가 답하지 않아 멈추면 그 뒤의 fetch, pull, push 가 이것을 기다림
    })
    .await
}

/// 미리보기(그림, HTML, PDF)용으로 읽는 최대 크기를 넘으면 거부.
fn preview_size_ok(len: u64) -> Result<(), String> {
    if len > 50 * 1024 * 1024 {
        return Err(format!("파일이 너무 커서 미리보기를 하지 않습니다: {mb} MB", mb = len / 1024 / 1024));
    }
    Ok(())
}

/// 막히는 작업(git 실행, 파일 읽기)을 별도 스레드에서 실행.
async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| format!("작업 실행 실패: {e}"))?
}

/// 작업 폴더 파일을 바이트 그대로 (ArrayBuffer 로 전달, JSON 배열 변환 없음).
#[tauri::command]
async fn read_repo_bytes(repo: String, rel: String) -> Result<tauri::ipc::Response, String> {
    blocking(move || {
        let p = repo_file(&repo, &rel)?;
        preview_size_ok(std::fs::metadata(&p).map_err(|e| e.to_string())?.len())?;
        std::fs::read(&p).map(tauri::ipc::Response::new).map_err(|e| e.to_string())
    })
    .await
}

/// git 에 저장된 파일 내용 (작업 폴더에 꺼냈을 때의 내용: Git LFS 로 보관한 그림이면 포인터 글이 아니라 그림).
/// rev 는 "HEAD"(마지막 커밋), ""(스테이징된 버전), ":2", ":3"(충돌한 양쪽)만.
#[tauri::command]
async fn git_blob(repo: String, rev: String, rel: String) -> Result<tauri::ipc::Response, String> {
    blocking(move || {
        // commit 이나 branch 이름도 받음 (commit 상세와 비교 창의 그림). 옵션으로 읽히거나 뒤의 경로를 바꿀 수 있는 것은 거부
        if !matches!(rev.as_str(), ":2" | ":3") && (rev.starts_with('-') || rev.contains(':')) {
            return Err(format!("허용되지 않은 git 명령: {rev}"));
        }
        repo_file(&repo, &rel)?; // 경로 검사만 (상위, 절대 경로 거부)
        let spec = format!("{rev}:{rel}");
        preview_size_ok(finish(git_in(&repo, ["cat-file", "-s", &spec]))?.trim().parse().unwrap_or(0))?;
        let out = git_in(&repo, ["cat-file", "--filters", &spec]).output().map_err(|e| format!("git 실행 실패: {e}"))?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
        }
        Ok(tauri::ipc::Response::new(out.stdout))
    })
    .await
}

/// 호출마다 고정하는 git 설정.
/// core.quotepath: 한글 경로 그대로 출력. safe.bareRepository=explicit: 받아 온 저장소 안에 심어 둔 bare 저장소 폴더를 저장소로 열지 않음 (그 안의 config 가 명령을 실행할 수 있음).
/// 나머지는 사용자 설정이 출력 형식을 바꿔 화면이 읽지 못하게 되는 것: 서명 확인 줄(log.showSignature), 첫 commit 의 파일을 빼는 것(log.showRoot=false), 긴 ref 이름(log.decorate=full 이면 %D 가 refs/heads/… 로 나옴), 여러 칸으로 묶인 목록(column.ui=always 면 tag 목록이 한 줄로 나옴), 색 코드(color.*), merge commit 의 파일을 빼는 것(log.diffMerges=combined), diff 경로 앞머리(diff.noprefix, diff.mnemonicPrefix, diff.srcPrefix, diff.dstPrefix. 줄 단위 stage 의 패치도 a/ b/ 를 전제로 함).
/// versionsort.suffix: tag 를 최신 버전부터 늘어놓을 때 v1.2.0-rc1 이 v1.2.0 보다 옛것으로 (기본은 거꾸로).
/// revert.reference: 켜 두면 제목을 직접 쓰라는 글(# *** SAY WHY …)이 commit 제목이 됨. 앱은 편집기를 띄우지 않으므로 기본 제목으로.
/// i18n.*: 앱은 UTF-8 로 주고받음. 옛 도구에 맞춰 cp949 로 둔 PC 에서 UTF-8 메시지에 'encoding cp949' 가 적히면 다른 도구에서 글이 깨짐.
const FIXED: &[&str] = &["core.quotepath=false", "safe.bareRepository=explicit", "log.showSignature=false", "log.showRoot=true", "log.decorate=short", "log.diffMerges=separate", "column.ui=never", "color.ui=false", "color.diff=false", "diff.noprefix=false", "diff.mnemonicPrefix=false", "diff.srcPrefix=a/", "diff.dstPrefix=b/", "diff.context=3", "diff.interHunkContext=0", "diff.submodule=short", "versionsort.suffix=-", "revert.reference=false", "i18n.commitEncoding=UTF-8", "i18n.logOutputEncoding=UTF-8"];

/// `--` 뒤 경로를 패턴이 아니라 글자 그대로 보게 함 (안 그러면 `r[1].txt` 를 폐기할 때 `r1.txt` 도 함께 폐기됨).
/// 경로를 넘기는 호출에만 검: 경로 없는 `stash push -u` 는 이 설정이 있으면 새 파일을 작업 폴더에 남기고, check-ignore 는 실행을 거부함.
fn literal(cmd: &mut Command) -> &mut Command {
    cmd.env("GIT_LITERAL_PATHSPECS", "1")
}

/// 앱을 git hook 이나 alias 에서 켜면 물려받는 저장소 위치 변수: 남겨 두면 -C 로 다른 저장소를 가리켜도 그 저장소에서 동작함
fn no_repo_env(cmd: &mut Command) -> &mut Command {
    for k in ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_NAMESPACE", "GIT_PREFIX"] {
        cmd.env_remove(k);
    }
    cmd
}

/// 모든 git 호출 공통: 창 숨김, 터미널 입력 대기 금지, 출력 형식 고정.
fn git_command() -> Command {
    let mut cmd = Command::new("git");
    no_repo_env(&mut cmd);
    // 물려받으면 경로를 읽는 방식, diff 출력, 출력이 가는 곳이 바뀜 (GIT_REDIRECT_STDERR=2>&1 이면 경고가 출력에 섞여 변경량이 틀림). 터미널에는 그대로 둠
    for k in ["GIT_GLOB_PATHSPECS", "GIT_ICASE_PATHSPECS", "GIT_NOGLOB_PATHSPECS", "GIT_DIFF_OPTS", "GIT_REDIRECT_STDIN", "GIT_REDIRECT_STDOUT", "GIT_REDIRECT_STDERR"] {
        cmd.env_remove(k);
    }
    // GIT_OPTIONAL_LOCKS=0: status 같은 읽기 명령이 .git/index 를 다시 쓰지 않게 해 감시 루프를 막음
    // GIT_MERGE_AUTOEDIT=no: merge 가 메시지 편집기를 띄우지 않고 기본 메시지 사용
    // LANGUAGE=en: 번역이 든 git (MSYS2 등)은 Windows 표시 언어에 맞춰 말함. 화면은 git 의 영어 문장을 읽어 안내를 정함
    // GIT_EDITOR=true: 멈춘 작업을 잇는 명령(merge, rebase, cherry-pick, revert 의 --continue)이 편집기를 기다리지 않고 준비된 메시지를 그대로 씀
    cmd.env("GIT_TERMINAL_PROMPT", "0").env("GIT_OPTIONAL_LOCKS", "0").env("GIT_MERGE_AUTOEDIT", "no").env("GIT_EDITOR", "true").env("LANGUAGE", "en");
    for c in FIXED {
        cmd.arg("-c").arg(c);
    }
    #[cfg(windows)]
    cmd.creation_flags(0x08000000);
    // ssh 가 키 passphrase 등을 숨은 콘솔에서 묻고 영원히 기다리지 않게 Headland 입력 창으로 묻게 함
    askpass::env(&mut cmd);
    cmd
}

/// BOM 이 있는 UTF-16 을 글자로 (Visual Studio 가 만드는 .rc 등). 아니면 None
fn utf16(b: &[u8]) -> Option<String> {
    let unit = match b {
        [0xff, 0xfe, ..] => u16::from_le_bytes,
        [0xfe, 0xff, ..] => u16::from_be_bytes,
        _ => return None,
    };
    Some(String::from_utf16_lossy(&b[2..].chunks_exact(2).map(|c| unit([c[0], c[1]])).collect::<Vec<_>>()))
}

/// git 이 textconv 로 실행한 경우(`headland.exe --utf16 <파일>`): UTF-16 파일을 UTF-8 로 적고 끝. UTF-16 이 아니면 실패로 끝내 git 도 실패하게 함.
/// --utf16-lf 는 줄바꿈도 LF 로: blame 은 작업 폴더 쪽 글에만 autocrlf 를 적용해, CRLF 를 두면 모든 줄이 고친 줄로 나옴
pub fn utf16_client() -> Option<i32> {
    let mut args = std::env::args_os().skip(1);
    let mode = args.next().filter(|m| m == "--utf16" || m == "--utf16-lf")?;
    // 앞 두 바이트(BOM)부터 봄: 수백 MB 짜리 바이너리를 통째로 읽지 않게
    let read = |p: std::ffi::OsString| {
        let (mut f, mut b) = (std::fs::File::open(p).ok()?, vec![0; 2]);
        f.read_exact(&mut b).ok()?;
        utf16(&b)?;
        f.read_to_end(&mut b).ok()?;
        utf16(&b)
    };
    let text = args.next().and_then(read).map(|t| if mode == "--utf16" { t } else { t.replace("\r\n", "\n") });
    Some(text.is_none_or(|t| std::io::stdout().write_all(t.as_bytes()).is_err()) as i32)
}

/// git 은 UTF-16 파일을 바이너리로 다뤄 내용을 보여 주지 않음. 바이너리라고 나오면 글자로 바꿔 다시 시키고, UTF-16 이 아니어서 실패하면 처음 결과를 그대로 씀.
/// 저장소의 .gitattributes 가 그 파일의 diff 를 정해 두었으면 그쪽이 이김
fn utf16_again(kind: &str, out: String, mut cmd: Command) -> String {
    let binary = |s: &str| if kind == "blame" { s.contains('\0') } else { s.lines().any(|l| l.starts_with("Binary files ") && l.ends_with(" differ")) };
    if !matches!(kind, "diff" | "show" | "blame") || !binary(&out) { return out; }
    let attr = std::env::temp_dir().join("headland-utf16.attributes");
    let Ok(exe) = std::env::current_exe() else { return out };
    if !attr.exists() && std::fs::write(&attr, "* diff=headland-utf16\n").is_err() { return out; }
    let conv = format!("'{}' --utf16{}", exe.to_string_lossy().replace('\\', "/").replace('\'', r"'\''"), if kind == "blame" { "-lf" } else { "" });
    cmd.env("GIT_CONFIG_COUNT", "2").env("GIT_CONFIG_KEY_0", "core.attributesFile").env("GIT_CONFIG_VALUE_0", &attr);
    cmd.env("GIT_CONFIG_KEY_1", "diff.headland-utf16.textconv").env("GIT_CONFIG_VALUE_1", conv);
    match finish_max(cmd, DIFF_MAX) {
        Ok(s) if !binary(&s) => s,
        _ => out,
    }
}

/// `git -C <폴더> <인자...>` 명령.
fn git_in<S: AsRef<std::ffi::OsStr>>(dir: &str, args: impl IntoIterator<Item = S>) -> Command {
    let mut cmd = git_command();
    cmd.arg("-C").arg(dir);
    for (i, a) in args.into_iter().enumerate() {
        cmd.arg(&a);
        // 사용자가 외부 diff 도구(diff.external, 예: difftastic)를 쓰면 `git diff` 가 그 도구의 출력을 내 화면도 줄 단위 stage 도 읽지 못함.
        // 설정으로는 끌 수 없어(빈 값은 실행 오류) diff 호출마다 옵션으로 끔
        if i == 0 && a.as_ref() == "diff" {
            cmd.arg("--no-ext-diff");
        }
    }
    cmd
}

/// 화면 표시용 디코딩 (파일은 건드리지 않음). 줄마다 판별: UTF-8 이면 그대로, 아니면 Windows 시스템 코드 페이지(한국어 Windows 는 CP949).
/// 줄 단위라서 CP949 → UTF-8 로 바뀐 파일의 diff 처럼 두 인코딩이 섞인 출력도 양쪽 다 읽힘.
// ponytail: UTF-8 아니면 시스템 코드 페이지 하나로만 해석. 다른 나라 인코딩(Shift_JIS 등)까지 가려야 하면 chardetng + encoding_rs 로 교체
fn decode(bytes: &[u8]) -> String {
    if let Some(s) = std::str::from_utf8(bytes).ok().map(str::to_owned).or_else(|| utf16(bytes)) {
        return s;
    }
    bytes
        .split_inclusive(|&b| b == b'\n')
        .map(|line| {
            std::str::from_utf8(line).map(str::to_owned).unwrap_or_else(|_| {
                // 줄바꿈은 떼고 해석: 줄의 마지막 바이트가 2바이트 글자의 앞 바이트로 읽히면(다른 인코딩의 글자) 뒤의 줄바꿈까지 삼켜 다음 줄과 붙고,
                // 줄 수가 어긋나 그 파일의 줄, hunk 고르기가 모두 실패함
                let end = line.len() - line.iter().rev().take_while(|&&b| b == b'\n' || b == b'\r').count();
                ansi_to_string(&line[..end]) + &String::from_utf8_lossy(&line[end..])
            })
        })
        .collect()
}

#[cfg(windows)]
fn ansi_to_string(b: &[u8]) -> String {
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn MultiByteToWideChar(cp: u32, flags: u32, src: *const u8, len: i32, dst: *mut u16, cap: i32) -> i32;
    }
    let mut w = vec![0u16; b.len()]; // UTF-16 단위 수는 바이트 수를 넘지 않음
    // SAFETY: src/dst 는 각각 b.len() 길이의 유효한 버퍼이고, 함수는 cap 을 넘겨 쓰지 않음
    let n = unsafe { MultiByteToWideChar(0 /* CP_ACP */, 0, b.as_ptr(), b.len() as i32, w.as_mut_ptr(), w.len() as i32) };
    String::from_utf16_lossy(&w[..n.max(0) as usize])
}

#[cfg(not(windows))]
fn ansi_to_string(b: &[u8]) -> String {
    String::from_utf8_lossy(b).into_owned()
}

/// 글자를 Windows 시스템 코드 페이지(한국어 Windows 는 CP949)의 바이트로. 그 코드 페이지에 없는 글자가 있으면 None
#[cfg(windows)]
fn string_to_ansi(s: &str) -> Option<Vec<u8>> {
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn WideCharToMultiByte(cp: u32, flags: u32, src: *const u16, len: i32, dst: *mut u8, cap: i32, default: *const u8, used: *mut i32) -> i32;
    }
    let (w, mut lost) = (s.encode_utf16().collect::<Vec<_>>(), 0);
    let mut b = vec![0u8; w.len() * 4];
    // SAFETY: src/dst 는 각각 준 길이의 유효한 버퍼이고, 함수는 cap 을 넘겨 쓰지 않음
    let n = unsafe { WideCharToMultiByte(0 /* CP_ACP */, 0x400 /* WC_NO_BEST_FIT_CHARS */, w.as_ptr(), w.len() as i32, b.as_mut_ptr(), b.len() as i32, std::ptr::null(), &mut lost) };
    b.truncate(n.max(0) as usize);
    (n > 0 && lost == 0).then_some(b)
}

#[cfg(not(windows))]
fn string_to_ansi(_: &str) -> Option<Vec<u8>> {
    None
}

/// 오류 글에서 터미널용 표시를 뺌: hook 이 넣는 색 코드(ESC [ … 글자)와, 같은 줄을 덮어쓰는 진행률(마지막 \r 앞)
fn plain(s: &str) -> String {
    let line = |l: &str| {
        let mut parts = l.trim_end_matches('\r').rsplit('\r').next().unwrap_or("").split("\x1b[");
        let first = parts.next().unwrap_or("").to_owned();
        parts.fold(first, |out, p| {
            let mut rest = p.trim_start_matches(|c: char| c.is_ascii_digit() || ";:?<=>".contains(c)).chars();
            rest.next(); // 코드의 끝 글자
            out + rest.as_str()
        })
    };
    s.split('\n').map(line).collect::<Vec<_>>().join("\n")
}

/// 실행 결과를 성공 시 stdout, 실패 시 stderr 와 stdout 의 Err로 변환.
/// 충돌 안내(CONFLICT ...)는 stdout 으로 나오므로 stderr 가 있어도(pull 이 받아 온 내용, rerere 안내) 뒤에 붙여 함께 돌려줌.
fn done(out: std::process::Output) -> Result<String, String> {
    let stdout = decode(&out.stdout);
    if out.status.success() {
        return Ok(stdout);
    }
    let (stdout, stderr) = (plain(&stdout), plain(&decode(&out.stderr)));
    Err(match (stderr.trim().is_empty(), stdout.trim().is_empty()) {
        (true, _) => stdout,
        (_, true) => stderr,
        _ => format!("{}\n{stdout}", stderr.trim_end()),
    })
}

fn finish(cmd: Command) -> Result<String, String> {
    done(output(cmd)?)
}

fn output(mut cmd: Command) -> Result<std::process::Output, String> {
    let run = |e: std::io::Error| format!("git 실행 실패: {e}");
    // stdin 은 Command::output() 의 기본값과 같게 null
    let child = cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(run)?;
    collect(child).map_err(run)
}

fn collect(mut child: std::process::Child) -> std::io::Result<std::process::Output> {
    let (stdout, stderr) = read_out(&mut child, u64::MAX);
    Ok(std::process::Output { status: child.wait()?, stdout, stderr })
}

/// 두 통로를 따로 스레드에서 함께 읽음 (한쪽 통로가 차서 서로 기다리지 않게). stdout 이 max 를 채우면 git 을 끝냄.
/// 끝(EOF)만 기다리지 않음: hook 이 남긴 백그라운드 프로세스(sleep &, gradle daemon 등)가 통로를 쥐고 있으면 git 이 끝나도 EOF 가 오지 않음.
/// git 이 끝나고 약 1초 동안 더 오는 것이 없으면 받은 데까지만 돌려줌
// ponytail: 두고 온 읽기 스레드는 그 백그라운드 프로세스가 끝날 때까지 남음 (받는 것은 버림). 쉬지 않고 출력하는 프로세스는 계속 기다림
fn read_out(child: &mut std::process::Child, max: u64) -> (Vec<u8>, Vec<u8>) {
    let (tx, rx) = std::sync::mpsc::channel();
    let pump = |pipe: Option<Box<dyn Read + Send>>, is_out: bool| {
        let buf = Arc::new(Mutex::new(Vec::new()));
        let (into, tx) = (buf.clone(), tx.clone());
        std::thread::spawn(move || {
            if let Some(mut pipe) = pipe {
                let mut chunk = [0; 1 << 16];
                while let Ok(n @ 1..) = pipe.read(&mut chunk) {
                    // 기다리기를 그만둔 뒤에도 읽기는 함 (통로를 닫으면 그 프로세스의 쓰기가 실패함)
                    if Arc::strong_count(&into) > 1 {
                        into.lock().unwrap().extend_from_slice(&chunk[..n]);
                    }
                }
            }
            let _ = tx.send(is_out);
        });
        buf
    };
    let out = pump(child.stdout.take().map(|s| Box::new(s.take(max)) as _), true);
    let err = pump(child.stderr.take().map(|s| Box::new(s) as _), false);
    let (mut ended, mut quiet, mut seen) = (0, 0, 0);
    while ended < 2 && quiet < 20 {
        match rx.recv_timeout(Duration::from_millis(50)) {
            Ok(is_out) => {
                ended += 1;
                if is_out && out.lock().unwrap().len() as u64 == max {
                    let _ = child.kill();
                    break;
                }
            }
            Err(_) => {
                let len = out.lock().unwrap().len() + err.lock().unwrap().len();
                quiet = if len == seen && matches!(child.try_wait(), Ok(Some(_))) { quiet + 1 } else { 0 };
                seen = len;
            }
        }
    }
    let take = |b: Arc<Mutex<Vec<u8>>>| std::mem::take(&mut *b.lock().unwrap());
    (take(out), take(err))
}

/// diff, show, blame 의 출력 한도. 수백 MB 를 넘기면 화면이 메모리를 다 쓰고 죽으므로 내용 대신 TOO_BIG 을 넘김 (화면이 이 표시를 보고 안내)
const DIFF_MAX: u64 = 20 * 1024 * 1024;
const TOO_BIG: &str = "\u{1}too-big";
fn finish_max(mut cmd: Command, max: u64) -> Result<String, String> {
    let run = |e: std::io::Error| format!("git 실행 실패: {e}");
    let mut child = cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(run)?;
    let (stdout, stderr) = read_out(&mut child, max + 1);
    let status = child.wait().map_err(run)?;
    if stdout.len() as u64 > max {
        return Ok(TOO_BIG.into());
    }
    done(std::process::Output { status, stdout, stderr })
}

/// 지금 도는 네트워크 명령의 git 프로세스 번호와, 취소했는지. 자리 0 = 저장소 명령(fetch, pull, push), 자리 1 = clone (창이 달라 함께 돌 수 있음).
// ponytail: 같은 자리의 명령이 겹치면(다른 원격 작업 중에 branch 창에서 하는 원격 branch 삭제) 나중에 시작한 쪽만 취소됨. 필요해지면 호출마다 번호를 줄 것
static NET: Mutex<[(Option<u32>, bool); 2]> = Mutex::new([(None, false); 2]);
/// 취소로 끝난 네트워크 명령의 오류 문장. 화면(App.tsx 의 setStatus)이 이 문장을 보고 오류 창 대신 상태줄에 알림
const CANCELED: &str = "취소했습니다";

/// 네트워크 명령 실행: 서버가 답하지 않아 멈춰 있을 때 취소(net_cancel)할 수 있게 프로세스 번호를 적어 둠
fn finish_net(mut cmd: Command, slot: usize) -> Result<String, String> {
    let run = |e: std::io::Error| format!("git 실행 실패: {e}");
    let mut child = cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(run)?;
    let id = child.id();
    NET.lock().unwrap()[slot] = (Some(id), false);
    // 출력은 손으로 읽음. wait_with_output 은 프로세스 핸들을 놓아 버려서,
    // 자리를 비우기 전에 번호가 다른 프로세스에 다시 쓰이면 늦은 취소가 엉뚱한 프로세스를 끝낼 수 있음
    let (stdout, stderr) = read_out(&mut child, u64::MAX);
    let status = child.wait();
    // 자기 번호일 때만 비움 (그사이 같은 자리에 다른 명령이 들어왔으면 그 명령의 것)
    let canceled = {
        let mut n = NET.lock().unwrap();
        if n[slot].0 == Some(id) { std::mem::replace(&mut n[slot], (None, false)).1 } else { false }
    };
    let status = status.map_err(run)?;
    // 취소를 눌렀어도 그 전에 스스로 잘 끝났으면 성공 그대로 (끝난 push 를 취소했다고 알리지 않음, 다 받은 clone 을 지우지 않음)
    if canceled && !status.success() {
        return Err(CANCELED.into());
    }
    // push 는 결과(Everything up-to-date)를 stderr 로만 알림. -u 는 추적을 걸었다는 말을 stdout 에 따로 하므로 이어 붙임
    let stdout = if status.success() { [stdout, stderr.clone()].concat() } else { stdout };
    done(std::process::Output { status, stdout, stderr })
}

/// 인증 입력 창을 취소함: 그 때문에 실패하면 인증 실패가 아니라 취소로 알림 (git, ssh 는 다른 방법으로 이어서 성공할 수도 있어 끝내지는 않음)
pub(crate) fn declined() {
    NET.lock().unwrap().iter_mut().filter(|s| s.0.is_some()).for_each(|s| s.1 = true);
}

/// 도는 네트워크 명령을 끝냄. git 만 끝내면 자식(ssh, git-remote-https)이 남아 연결을 붙들고 있으므로 딸린 프로세스까지 끝냄(taskkill /T).
// ponytail: 강제 종료라 git 이 잠금 파일을 치우지 못할 수 있음. fetch, push, clone 은 받다 만 임시 파일만 남고(gc 가 치움),
// pull 은 받은 뒤 합치는 짧은 순간에 끊으면 .git/index.lock 이 남을 수 있음(git 이 그 파일을 지우라고 알려 줌). 문제가 되면 자식만 끝내 git 이 스스로 정리하게 할 것
#[tauri::command(async)]
fn net_cancel(clone: bool) {
    // 잠근 채로 끝냄: 그동안 finish_net 은 자리를 비우지 못하고 프로세스 핸들을 쥐고 있어, 번호가 다른 프로세스로 바뀌지 않음
    let mut n = NET.lock().unwrap();
    let s = &mut n[clone as usize];
    if let Some(pid) = s.0 {
        s.1 = true;
        let mut k = Command::new("taskkill");
        k.args(["/T", "/F", "/PID", &pid.to_string()]).stdout(Stdio::null()).stderr(Stdio::null());
        #[cfg(windows)]
        k.creation_flags(0x08000000);
        let _ = k.status();
    }
}

/// 저장소마다 index 를 고치는 명령의 차례. 버튼을 빠르게 이어 누르면 앞의 git add 가 끝나기 전에 다음 명령이 index.lock 에 걸려 실패하므로 한 줄로 세움.
/// 네트워크 명령(pull 포함)은 서버를 오래 기다릴 수 있어 넣지 않음
fn index_turn(repo: &str) -> Arc<Mutex<()>> {
    static TURNS: Mutex<Option<HashMap<String, Arc<Mutex<()>>>>> = Mutex::new(None);
    let mut t = TURNS.lock().unwrap_or_else(|e| e.into_inner());
    t.get_or_insert_default().entry(normalize_path(repo).to_lowercase()).or_default().clone()
}

/// 다른 git(편집기, 탐색기 확장, 화면이 부른 diff)이 잠깐 잡은 index.lock 이 풀리기를 2초까지 기다림. 그래도 있으면 그대로 실행해 git 이 알리게 함
fn wait_lock(repo: &str) {
    let lock = resolve_git_dir(Path::new(repo)).join("index.lock");
    for _ in 0..40 {
        if !lock.exists() { return; }
        std::thread::sleep(Duration::from_millis(50));
    }
}

/// 고른 파일의 index 항목 (`ls-files -s -z` 형식, update-index --index-info 에 그대로 넘길 수 있음)
fn index_entries(repo: &str, paths: &[String]) -> Result<Vec<u8>, String> {
    let all = git_in(repo, ["ls-files", "-s", "-z"]).output().map_err(|e| format!("git 실행 실패: {e}"))?.stdout;
    let want: std::collections::HashSet<&[u8]> = paths.iter().map(|p| p.as_bytes()).collect();
    let picked: Vec<&[u8]> = all.split_inclusive(|&b| b == 0).filter(|l| l.iter().position(|&b| b == b'\t').is_some_and(|t| want.contains(&l[t + 1..l.len() - 1]))).collect();
    Ok(picked.concat())
}

/// index 가 기억하는 파일 크기를 지워 git 이 내용으로 다시 견주게 함. index 를 거치지 않고 파일을 되돌리면(stash_paths, apply_lines) autocrlf 가 LF 파일을 CRLF 로 써서 크기가 달라지는데,
/// git 은 크기만 달라도 고친 파일로 봐서 바뀐 것 없는 파일이 변경 목록에 남고 stash pop, switch 가 거부됨
fn forget_size(repo: &str, paths: &[String]) -> Result<(), String> {
    feed(&mut git_in(repo, ["update-index", "-z", "--index-info"]), &index_entries(repo, paths)?).map(|_| ())
}

/// 고른 파일만 stash. git 의 `stash push -- <파일>` 은 stage 해 둔 다른 파일의 변경까지 stash 에 담고, stage 한 삭제를 고르면 stash 만 만들고 실패함.
/// 그래서 마지막 commit 에 고른 파일의 stage 상태만 얹은 임시 index 로 stash 하고, 진짜 index 에서는 고른 파일만 되돌림
/// 대소문자만 바꾼 이름 변경: git 이 옛 이름을 쓴 뒤 새 이름을 지우면 Windows 에서는 방금 쓴 파일이 지워짐. 짝이 있는 경로 중 지워진 것을 index 에서 다시 꺼냄
fn restore_case_twins(repo: &str, paths: &[String]) {
    let twins: Vec<&String> = paths.iter().filter(|p| paths.iter().any(|q| q != *p && q.to_lowercase() == p.to_lowercase())).collect();
    if twins.is_empty() {
        return;
    }
    let mut list = git_in(repo, ["ls-files", "-d", "-z", "--"]);
    literal(&mut list).args(&twins);
    let back = finish(list).unwrap_or_default();
    let back: Vec<&str> = back.split('\0').filter(|f| !f.is_empty()).collect();
    if !back.is_empty() {
        let mut restore = git_in(repo, ["restore", "--"]);
        literal(&mut restore).args(&back);
        let _ = finish(restore); // 실패해도 stash 는 된 것
    }
}

fn stash_paths(repo: &str, head: &[String], paths: &[String]) -> Result<String, String> {
    static N: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
    let tmp = std::env::temp_dir().join(format!("headland_index_{}_{}", std::process::id(), N.fetch_add(1, std::sync::atomic::Ordering::Relaxed)));
    let piped = |cmd: &mut Command, input: &[u8]| feed(literal(cmd), input);
    let from_stdin = ["--pathspec-from-file=-", "--pathspec-file-nul"];
    let list = paths.join("\0");
    // git stash 는 받은 경로를 다시 명령줄로 넘겨 git add 를 띄움: 한도(Windows 32767자)를 넘으면 stash 만 만들어지고 변경은 그대로 남은 채 실패함
    if paths.iter().map(|p| p.encode_utf16().count() + 3).sum::<usize>() > 30000 {
        return Err("한 번에 stash할 파일이 너무 많습니다. 변경된 파일을 모두 고르거나, 몇 번에 나눠서 하세요.".into());
    }
    let run = || {
        let on_tmp = |args: &[&str]| { let mut c = git_in(repo, args); c.env("GIT_INDEX_FILE", &tmp); c };
        finish(on_tmp(&["read-tree", "HEAD"]))?;
        piped(&mut on_tmp(&["update-index", "-z", "--index-info"]), &index_entries(repo, paths)?)?;
        let mut push = on_tmp(&[]);
        let out = piped(push.args(head).args(from_stdin), list.as_bytes())?;
        if out.contains("No local changes to save") { return Ok(out); } // submodule 만 골랐을 때: stage 상태를 그대로 둠
        wait_lock(repo);
        piped(git_in(repo, ["reset", "-q"]).args(from_stdin), list.as_bytes())?;
        forget_size(repo, paths)?;
        restore_case_twins(repo, paths);
        Ok(out)
    };
    let out = run();
    let _ = std::fs::remove_file(&tmp);
    out
}

/// 표준 입력으로 글을 넘기며 실행. 따로 스레드에서 넘김: 넘기는 동안 출력 통로가 차면 git 과 서로 기다려 멈춤
/// 다 넘기지 못한 것은 git 이 먼저 끝난 것이므로 git 의 결과로 알림
fn feed(cmd: &mut Command, input: &[u8]) -> Result<String, String> {
    let run = |e: std::io::Error| format!("git 실행 실패: {e}");
    let mut child = cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(run)?;
    let mut stdin = child.stdin.take().ok_or("git 실행 실패: stdin")?;
    std::thread::scope(|s| {
        s.spawn(move || { let _ = stdin.write_all(input); });
        done(collect(child).map_err(run)?)
    })
}

/// 코드 검색이 읽는 파일 크기의 한도 (라이브러리, 설치 파일 같은 것은 보지 않음)
const SEARCH_MAX: u64 = 5 << 20;

/// 히스토리의 코드 검색: 준 commit 중 term 의 개수가 달라진(넣거나 뺀) 것. git 의 -S 와 같은 규칙인데, -S 는 UTF-8 글자로만 찾아 CP949, UTF-16 파일을 놓치고
/// 큰 바이너리까지 다 읽어 느리므로, 바뀐 파일의 내용을 cat-file 로 이어 받아 세 인코딩으로 직접 셈. 내용이 이 PC 에 없는 저장소(부분 clone)면 None
/// merge commit 은 모든 부모와 개수가 다를 때만 (충돌을 손으로 풀며 넣거나 뺀 것. 합친 branch 에서 온 것은 그 branch 의 commit 이 나옴)
fn code_search(repo: &str, term: &str, hashes: &str) -> Result<Option<String>, String> {
    let raw = feed(&mut git_in(repo, ["diff-tree", "--stdin", "--root", "-r", "-M", "-c", "--raw", "--no-abbrev", "--format=%H"]), hashes.as_bytes())?;
    // commit 마다 (부모들의 파일, 새 파일). 줄 앞의 ':' 는 부모 수만큼. submodule(160000)은 뺌
    let none = |id: &str| id.bytes().all(|b| b == b'0');
    let (mut pairs, mut at, mut ids, mut seen) = (Vec::new(), "", String::new(), std::collections::HashSet::new());
    for l in raw.lines() {
        let n = l.bytes().take_while(|b| *b == b':').count();
        if n == 0 { if !l.is_empty() { at = l; } continue; }
        let f: Vec<&str> = l[n..].splitn(2 * n + 3, ' ').collect();
        if f.len() < 2 * n + 3 || f[..=n].contains(&"160000") { continue; }
        let (old, new) = (f[n + 1..=2 * n].to_vec(), f[2 * n + 1]);
        if old.contains(&new) { continue; }
        // 기록에 나온 순서 그대로: 같은 파일의 이웃한 판을 이어 읽어야 git 이 빨리 풂
        for &id in std::iter::once(&new).chain(&old) { if !none(id) && seen.insert(id) { ids += id; ids.push('\n'); } }
        pairs.push((at, old, new));
    }
    let sizes = feed(git_in(repo, ["cat-file", "--batch-check=%(objectname) %(objectsize)", "--buffer"]).env("GIT_NO_LAZY_FETCH", "1"), ids.as_bytes())?;
    if sizes.lines().any(|l| l.ends_with(" missing")) { return Ok(None); }
    let small: String = sizes.lines().filter_map(|l| l.split_once(' ')).filter(|(_, n)| n.parse().is_ok_and(|n: u64| n <= SEARCH_MAX)).flat_map(|(id, _)| [id, "\n"]).collect();

    let mut needles = vec![term.as_bytes().to_vec(), term.encode_utf16().flat_map(u16::to_le_bytes).collect()];
    needles.extend(string_to_ansi(term).filter(|b| b != term.as_bytes()));
    let find: Vec<_> = needles.iter().map(memchr::memmem::Finder::new).collect();
    let run = |e: std::io::Error| format!("git 실행 실패: {e}");
    let mut child = git_in(repo, ["cat-file", "--batch", "--buffer"]).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(run)?;
    let (mut stdin, out) = (child.stdin.take().ok_or("git 실행 실패: stdin")?, child.stdout.take().ok_or("git 실행 실패: stdout")?);
    let counts = std::thread::scope(|s| -> std::io::Result<HashMap<String, usize>> {
        s.spawn(|| { let _ = stdin.write_all(small.as_bytes()); drop(stdin); });
        let (mut out, mut head, mut body, mut counts) = (std::io::BufReader::with_capacity(1 << 20, out), String::new(), Vec::new(), HashMap::new());
        // 한 파일 = "<id> blob <크기>" 줄, 내용, 줄바꿈
        while { head.clear(); out.read_line(&mut head)? > 0 } {
            let f: Vec<&str> = head.split_whitespace().collect();
            let Some(n) = f.get(2).and_then(|n| n.parse::<usize>().ok()) else { continue };
            body.resize(n + 1, 0);
            out.read_exact(&mut body)?;
            counts.insert(f[0].to_string(), find.iter().map(|m| m.find_iter(&body[..n]).count()).sum());
        }
        Ok(counts)
    }).map_err(run);
    let _ = child.kill(); // 읽다가 실패했을 때만 뜻이 있음 (다 읽었으면 이미 끝남)
    let _ = child.wait();
    let counts = counts?;
    // 한쪽이라도 읽지 않은(너무 큰) 파일은 견주지 않음
    let count = |id: &str| if none(id) { Some(0) } else { counts.get(id).copied() };
    let mut hits: Vec<&str> = pairs.iter().filter(|(_, old, new)| count(new).is_some_and(|y| old.iter().all(|a| count(a).is_some_and(|x| x != y)))).map(|p| p.0).collect();
    hits.dedup();
    Ok(Some(hits.into_iter().flat_map(|h| [h, "\n"]).collect()))
}

/// 경로를 명령줄 한도(max 바이트) 안에서 되도록 많이씩 묶음 (한 줄이 한도보다 길면 그것만 따로).
fn by_length(paths: &[String], max: usize) -> Vec<&[String]> {
    let (mut out, mut from, mut len) = (Vec::new(), 0, 0);
    for (i, p) in paths.iter().enumerate() {
        if i > from && len + p.len() + 3 > max {
            out.push(&paths[from..i]);
            (from, len) = (i, 0);
        }
        len += p.len() + 3;
    }
    out.push(&paths[from..]);
    out
}

/// 저절로 도는 status 가 파일을 쓰는 중(이 앱이나 다른 git 의 checkout)에 끼어들면 덜 쓰인 파일을 읽고 실패함: 그 작업이 끝나기를 기다렸다가 다시 읽음
fn settled(turn: &Mutex<()>, read: impl Fn() -> Result<String, String>) -> Result<String, String> {
    for _ in 0..10 {
        match read() {
            Err(e) if e.contains("while indexing") || e.contains("cannot hash") => {
                drop(turn.lock().unwrap_or_else(|e| e.into_inner()));
                std::thread::sleep(Duration::from_millis(200));
            }
            r => return r,
        }
    }
    read()
}

/// post-checkout hook(LFS, husky 등)이 실패하면 git 은 전환, 되돌리기, worktree 만들기를 다 끝내고도 1 로 끝남: 그때는 성공으로 하고 그 글을 출력에 붙여 화면이 알리게 함.
/// hook 만 실패했는지는 git 이 남기는 기록(trace2)으로 가림: 글로는 hook 이 쓴 "error:" 와 git 의 오류가 구별되지 않음. sid 에 '/' 가 있는 줄은 hook 이 부른 git 의 것
fn hooked(mut cmd: Command, run: impl FnOnce(Command) -> Result<String, String>) -> Result<String, String> {
    static N: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
    let log = std::env::temp_dir().join(format!("headland_hook_{}_{}", std::process::id(), N.fetch_add(1, std::sync::atomic::Ordering::Relaxed)));
    cmd.env("GIT_TRACE2_EVENT", &log);
    let r = run(cmd);
    let events = String::from_utf8_lossy(&std::fs::read(&log).unwrap_or_default()).into_owned();
    let _ = std::fs::remove_file(&log);
    let own = |l: &str| l.starts_with("{\"event\":\"error\"") && !l.split('"').nth(7).is_some_and(|sid| sid.contains('/'));
    match r {
        Err(e) if events.contains("\"hook_name\":\"post-checkout\"") && !events.lines().any(own) => Ok(format!("\npost-checkout hook:\n{e}")),
        r => r,
    }
}

/// 화면이 부른 git 실행. `--` 뒤 경로가 많아 명령줄 한도(Windows 약 32000자)를 넘을 호출은 경로를 stdin 으로 넘김 (clean 은 stdin 을 받지 않아 나눠 실행).
fn run_git(repo: &str, args: &[String]) -> Result<String, String> {
    let writes = match args[0].as_str() {
        "add" | "restore" | "reset" | "commit" | "merge" | "cherry-pick" | "revert" | "rebase" | "am" | "rm" | "switch" | "checkout" | "update-index" => true,
        "stash" => args.get(1).is_some_and(|a| a != "list"),
        _ => false,
    };
    if args[0] == "worktree" && args.get(1).is_some_and(|a| a == "remove") {
        return remove_worktree(repo, args);
    }
    let turn = index_turn(repo);
    let _turn = writes.then(|| turn.lock().unwrap_or_else(|e| e.into_inner()));
    if writes { wait_lock(repo); }
    // 아주 긴 commit 메시지(merge --squash 뒤 git 이 준비한 commit 목록 등)는 명령줄 한도(Windows 32767자)를 넘으므로 표준 입력으로 넘김
    if let Some(m) = args.iter().position(|a| a == "-m").filter(|&m| args[0] == "commit" && args.get(m + 1).is_some_and(|v| v.len() > 20000)) {
        let rest = args[..m].iter().chain(&args[m + 2..]);
        return feed(git_in(repo, rest).args(["-F", "-"]), args[m + 1].as_bytes());
    }
    if matches!(args[0].as_str(), "fetch" | "pull" | "push") {
        return finish_net(git_in(repo, args), 0);
    }
    if args[0] == "switch" {
        // 다른 프로그램(Excel 등)이 쓰는 파일은 못 바꾸고도 성공으로 끝나며 stderr 로만 알림: 그 줄을 출력에 붙여 화면이 알리게 함
        return hooked(git_in(repo, args), |cmd| {
            let mut o = output(cmd)?;
            if o.status.success() {
                for l in o.stderr.split_inclusive(|&b| b == b'\n').filter(|l| memchr::memmem::find(l, b"unable to unlink").is_some()) {
                    o.stdout.extend_from_slice(l);
                }
            }
            done(o)
        });
    }
    // merge.autoStash=true 면 squash merge 는 작업 중인 변경을 MERGE_AUTOSTASH 에 넣은 채 끝남(commit 할 때까지 꺼내지 않고 stash 목록에도 없음): 끔.
    // --no-autostash 는 git 2.27 부터라 -c 로 끔
    if args[0] == "merge" && args.iter().any(|a| a == "--squash") {
        return finish(git_in(repo, ["-c", "merge.autoStash=false"].into_iter().chain(args.iter().map(String::as_str))));
    }
    if matches!(args, [op, how] if how == "--continue" && matches!(op.as_str(), "merge" | "cherry-pick" | "revert" | "rebase")) {
        if let Some(set) = keep_hash_lines(&resolve_git_dir(Path::new(repo)), args[0] == "rebase") {
            return finish(git_in(repo, ["-c", &set, &args[0], "--continue"]));
        }
    }
    if args[0] == "status" {
        return settled(&turn, || finish(git_in(repo, args)));
    }
    // 섬 지도의 줄 수 세기(log --numstat): 내용을 그때그때 받는 저장소(clone --filter)에서 commit 마다 원격에서 내용을 받지 않고 실패하게.
    // ponytail: GIT_NO_LAZY_FETCH 는 git 2.44 부터라 그 전 git 은 받음
    if args[0] == "log" && args.iter().any(|a| a == "--numstat") {
        let mut cmd = git_in(repo, args);
        cmd.env("GIT_NO_LAZY_FETCH", "1");
        return finish(cmd);
    }
    let end = |cmd| match args[0].as_str() {
        "diff" | "show" | "blame" => finish_max(cmd, DIFF_MAX),
        "restore" | "checkout" => hooked(cmd, finish),
        "worktree" if args.get(1).is_some_and(|a| a == "add") => hooked(cmd, finish),
        _ => finish(cmd),
    };
    // stash 메시지가 `--` 이면 그것은 경로 구분이 아님
    let Some(dd) = (0..args.len()).find(|&i| args[i] == "--" && (args[0] != "stash" || args[i - 1] != "-m")) else {
        return end(git_in(repo, args));
    };
    // 히스토리의 코드 검색: `--` 뒤는 경로가 아니라 찾아볼 commit 목록
    if args[0] == "diff-tree" {
        let hashes: String = args[dd + 1..].iter().flat_map(|h| [h, "\n"]).collect(); // 줄바꿈으로 끝나지 않으면 git 이 마지막 commit 을 읽지 않음
        if let Some(term) = args[..dd].iter().find_map(|a| a.strip_prefix("-S")) {
            if let Some(hits) = code_search(repo, term, &hashes)? { return Ok(hits); }
        }
        return feed(&mut git_in(repo, &args[..dd]), hashes.as_bytes());
    }
    if args[0] == "stash" {
        return stash_paths(repo, &args[..dd], &args[dd + 1..]);
    }
    // 패턴으로 쓰는 경로는 둘뿐: 무시 목록 창의 `:(glob)**/.gitignore`, 히스토리 파일 검색의 `:(top,icase)<입력>` (Windows 파일 이름에는 ':' 가 없어 실제 파일과 겹치지 않음)
    let plain = args[0] == "check-ignore" || args.iter().any(|a| a.starts_with(":(glob)") || a.starts_with(":(top,icase)"));
    let git = |a: &mut dyn Iterator<Item = &String>| {
        let mut cmd = git_in(repo, a);
        if !plain {
            literal(&mut cmd);
        }
        cmd
    };
    if args.iter().map(|a| a.len() + 3).sum::<usize>() <= 20000 {
        return end(git(&mut args.iter())).map(|out| utf16_again(&args[0], out, git(&mut args.iter())));
    }
    let (head, paths) = (&args[..dd], &args[dd + 1..]);
    match head[0].as_str() {
        "clean" => by_length(paths, 20000).into_iter().map(|c| finish(git(&mut head.iter().chain([&args[dd]]).chain(c)))).collect(),
        "add" | "restore" | "reset" | "commit" | "rm" | "checkout" => {
            hooked(git(&mut head.iter()), |mut cmd| feed(cmd.args(["--pathspec-from-file=-", "--pathspec-file-nul"]), paths.join("\0").as_bytes()))
        }
        _ => finish(git(&mut args.iter())),
    }
}

/// 충돌 뒤의 --continue 는 준비된 메시지에서 '#' 으로 시작하는 줄을 주석으로 보고 지움: "#123 로그인" 같은 제목이 말없이 사라지고, 그 한 줄뿐이면 빈 메시지라며 끝나지 않음.
/// 그런 메시지면 git 이 끝에 덧붙인 안내(충돌 파일 목록)만 떼어 두고, 주석 글자를 메시지에 쓰이지 않은 것으로 바꾸는 설정을 돌려줌
// ponytail: 이어 가다 다음 commit 에서 또 멈추면 그 안내는 바꾼 글자로 적힘. 여기서 이으면 떼지만, 터미널로 옮겨 이으면 편집기에 "; Conflicts:" 로 보임
fn keep_hash_lines(git_dir: &Path, rebase: bool) -> Option<String> {
    let at = |f: &str| git_dir.join(f);
    if ["message-squash", "message-fixup", "amend"].iter().any(|f| at("rebase-merge").join(f).exists()) {
        return None; // commit 을 합치거나 고치는 중: '#' 줄은 git 의 설명
    }
    let file = at(if rebase { "rebase-merge/message" } else { "MERGE_MSG" });
    let raw = std::fs::read(&file).ok()?;
    let lines: Vec<&[u8]> = raw.split_inclusive(|&b| b == b'\n').collect();
    let list = (1..lines.len()).find_map(|i| {
        let mark = lines[i - 1].strip_suffix(b" Conflicts:\n")?;
        lines[i..].iter().all(|l| l.strip_prefix(mark).is_some_and(|r| r.starts_with(b"\t"))).then_some((i - 1, mark))
    });
    let scissors = lines.iter().position(|l| l.ends_with(b"------------------------ >8 ------------------------\n")); // commit.cleanup=scissors
    let body = &lines[..scissors.or(list.map(|(i, _)| i)).unwrap_or(lines.len())];
    let used = |c: u8| body.iter().any(|l| l.first() == Some(&c));
    if !used(b'#') && list.is_none_or(|(_, mark)| mark == b"#") {
        return None;
    }
    let free = *b";@!$%^&|:".iter().find(|&&c| !used(c))?;
    std::fs::write(&file, body.concat()).ok()?;
    Some(format!("core.commentChar={}", free as char))
}

/// git worktree remove. git 은 안의 바로가기 폴더(junction. node_modules 를 이어 쓰는 worktree 에 흔함)를 여느 폴더로 보고 따라 들어가, 묻지 않고 이어진 곳의 원본까지 지움.
/// 링크를 옆 폴더로 옮겨 두고 실행함: 제거했으면(폴더를 다 지우지 못했어도 기록은 지워짐) 링크만 버리고, git 이 거부했으면 제자리로
fn remove_worktree(repo: &str, args: &[String]) -> Result<String, String> {
    fn links_in(dir: &Path, out: &mut Vec<PathBuf>) {
        for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
            match e.file_type() {
                Ok(t) if t.is_symlink() => out.push(e.path()), // 이어진 곳이 이미 없는 링크도: git 은 지우지 못하고 폴더를 남김
                Ok(t) if t.is_dir() => links_in(&e.path(), out),
                _ => {}
            }
        }
    }
    let dir = Path::new(repo).join(&args[args.len() - 1]);
    let mut links = Vec::new();
    links_in(&dir, &mut links);
    // 저장소가 담은 링크(symlink)는 git 이 링크로 알고 그것만 지우며, 옮기면 바뀐 파일로 보여 거부함. --force 는 그런 것을 보지 않으니 모두 옮김
    if !args.iter().any(|a| a == "--force") {
        let kept = finish(git_in(&dir.to_string_lossy(), ["ls-files", "-s", "-z"])).unwrap_or_default();
        let kept: Vec<PathBuf> = kept.split('\0').filter(|l| l.starts_with("120000 ")).filter_map(|l| l.split_once('\t')).map(|(_, p)| dir.join(p)).collect();
        links.retain(|l| !kept.contains(l));
    }
    if links.is_empty() {
        return finish(git_in(repo, args));
    }
    let aside = PathBuf::from(format!("{}.links", dir.to_string_lossy().trim_end_matches(['/', '\\'])));
    let err = |e: std::io::Error| format!("{}: {e}", aside.display());
    std::fs::create_dir(&aside).map_err(err)?;
    let spot = |i: usize| aside.join(i.to_string());
    let moved = links.iter().enumerate().take_while(|(i, l)| std::fs::rename(l, spot(*i)).is_ok()).count();
    let r = if moved == links.len() { finish(git_in(repo, args)) } else { Err(format!("바로가기 폴더를 옮기지 못해 제거하지 않았습니다: {}", links[moved].display())) };
    let gone = r.as_ref().map_or_else(|e| e.contains("failed to delete"), |_| true);
    for (i, l) in links[..moved].iter().enumerate() {
        if gone || std::fs::rename(spot(i), l).is_err() {
            let _ = std::fs::remove_dir(spot(i)).or_else(|_| std::fs::remove_file(spot(i))); // 링크만 지워짐 (폴더 링크, 파일 링크)
        }
    }
    let _ = std::fs::remove_dir(&aside);
    r
}

/// 경로를 표시용으로 정규화 (Windows 에서는 `/` 를 `\` 로).
fn normalize_path(p: &str) -> String {
    #[cfg(windows)]
    return p.replace('/', "\\");
    #[cfg(not(windows))]
    p.to_string()
}

/// 허용 목록 검증 후 git 실행. 성공 시 stdout, 실패 시 stderr(없으면 stdout)를 Err로 반환.
#[tauri::command]
async fn git(repo: String, args: Vec<String>) -> Result<String, String> {
    blocking(move || {
        if repo.trim().is_empty() {
            return Err("저장소 경로가 비어 있습니다".to_string());
        }
        validate(&args)?;
        run_git(&repo, &args)
    })
    .await
}

/// 저장소 안의 상대 경로 파일을 읽음 (BOM 제거, 상위 경로/절대 경로 거부).
#[tauri::command]
async fn read_repo_file(repo: String, rel: String) -> Result<String, String> {
    blocking(move || {
        let p = repo_file(&repo, &rel)?;
        preview_size_ok(std::fs::metadata(&p).map_err(|e| e.to_string())?.len())?;
        let s = decode(&std::fs::read(p).map_err(|e| e.to_string())?);
        Ok(s.strip_prefix('\u{feff}').unwrap_or(&s).to_string())
    })
    .await
}

/// 파일별 줄 수 (바이너리/읽기 실패/거부된 경로는 None, 너무 커서 세지 않은 글 파일은 0: 화면이 줄 수를 적지 않음).
#[tauri::command]
async fn line_counts(repo: String, files: Vec<String>) -> Result<Vec<Option<u32>>, String> {
    blocking(move || {
        Ok(files
            .iter()
            .map(|rel| {
                let p = repo_file(&repo, rel).ok()?;
                let big = preview_size_ok(std::fs::metadata(&p).ok()?.len()).is_err();
                let mut b = Vec::new();
                std::fs::File::open(p).ok()?.take(if big { 8000 } else { u64::MAX }).read_to_end(&mut b).ok()?;
                if b[..b.len().min(8000)].contains(&0) {
                    return None;
                }
                if big {
                    return Some(0);
                }
                let n = b.iter().filter(|&&c| c == b'\n').count() as u32;
                Some(if b.last().is_some_and(|&c| c != b'\n') { n + 1 } else { n })
            })
            .collect())
    })
    .await
}

/// 선택한 폴더가 속한 git 저장소의 루트 경로를 반환 (저장소가 아니면 Err).
#[tauri::command]
async fn repo_root(path: String) -> Result<String, String> {
    blocking(move || {
        if path.trim().is_empty() {
            return Err("경로가 비어 있습니다".to_string());
        }
        full_path(&path)?;
        existing_dir(&path)?; // 없는 폴더는 "저장소가 아님"과 구별 (화면이 저장소가 아닌 폴더에만 새 저장소를 권함)
        // "저장소가 아님"일 때만 그 문장으로 (화면이 새 저장소를 권함). bare 저장소, .git 폴더 안, 소유자가 다른 저장소, 본 저장소가 옮겨진 worktree(`not a git repository: <경로>`) 같은 다른 실패는 git 의 말을 그대로
        let out = finish(git_in(&path, ["rev-parse", "--show-toplevel"]))
            .map_err(|e| if e.contains("not a git repository (or any") { format!("git 저장소가 아닙니다: {path}") } else { e })?;
        Ok(normalize_path(out.trim()))
    })
    .await
}

/// 폴더에 새 저장소를 만들고(git init) 그 루트 경로를 반환. 화면은 repo_root 가 "저장소가 아님"이라고 한 폴더에만 부름.
#[tauri::command]
async fn git_init(path: String) -> Result<String, String> {
    blocking(move || {
        full_path(&path)?;
        existing_dir(&path)?;
        finish(git_in(&path, ["init"]))?;
        let out = finish(git_in(&path, ["rev-parse", "--show-toplevel"]))?;
        Ok(normalize_path(out.trim()))
    })
    .await
}

/// 클론 주소 검증: 빈 값, 옵션처럼 보이는 값, 임의 명령 실행이 가능한 전송(ext::, fd::) 거부.
fn validate_clone_url(url: &str) -> Result<(), String> {
    let u = url.trim();
    let lower = u.to_lowercase();
    if u.is_empty() || u.starts_with('-') || lower.contains("ext::") || lower.contains("fd::") {
        return Err("허용되지 않는 저장소 주소입니다".into());
    }
    Ok(())
}

/// 원격 저장소를 dest 폴더로 클론하고 정규화된 dest 경로를 반환.
#[tauri::command]
async fn git_clone(url: String, dest: String) -> Result<String, String> {
    blocking(move || {
        validate_clone_url(&url)?;
        let dest = dest.trim().to_string();
        let dp = Path::new(&dest);
        if dest.is_empty() || !dp.is_absolute() {
            return Err(format!("대상 폴더가 올바르지 않습니다: {dest}"));
        }
        if dp.exists() {
            let empty_dir = dp.is_dir() && std::fs::read_dir(dp).map(|mut d| d.next().is_none()).unwrap_or(false);
            if !empty_dir {
                return Err(format!("대상 폴더가 이미 있고 비어 있지 않습니다: {dest}"));
            }
        } else if let Some(parent) = dp.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let mut cmd = git_command();
        cmd.args(["clone", "--progress", "--", url.trim()]).arg(&dest);
        let r = hooked(cmd, |cmd| finish_net(cmd, 1));
        if r.as_ref().is_err_and(|e| e == CANCELED) {
            // 취소: 받다 만 폴더를 지움 (위에서 없거나 비어 있음을 확인한 폴더라 clone 이 쓴 것뿐). 끝난 프로세스가 파일을 놓을 때까지 잠깐 기다렸다가 한 번 더
            if std::fs::remove_dir_all(dp).is_err() {
                std::thread::sleep(Duration::from_millis(500));
                let _ = std::fs::remove_dir_all(dp);
            }
        }
        r?;
        Ok(normalize_path(&dest))
    })
    .await
}

/// 감시 이벤트 종류: 저장소 내부(.git) 변경 / 작업 폴더 변경.
#[derive(Debug, PartialEq, Eq, Clone, Copy)]
enum Kind {
    Git,
    Worktree,
}

/// 변경된 경로를 분류. 무시할 경로(objects, logs, hooks, info, fsmonitor--daemon, *.lock, node_modules)는 None.
/// fsmonitor--daemon: git 의 내장 fsmonitor(core.fsmonitor=true)가 status, diff 마다 cookies 파일을 만들었다 지움. 변경으로 보면 새로고침이 새로고침을 불러 끝없이 돎
/// sharedindex.<sha>: core.splitIndex 인 저장소에서는 git 이 index 를 읽을 때마다 건드려 역시 끝없이 돎. 실제 변경은 index 도 함께 바뀜
fn classify(git_dir: &Path, work_dir: &Path, p: &Path) -> Option<Kind> {
    if let Ok(rel) = p.strip_prefix(git_dir) {
        // "" 는 git 폴더 자체: 안에서 *.lock 이 생겼다 지워질 때마다 폴더의 수정 시각이 바뀜. 충돌한 파일이 있으면 git diff 가 매번 index.lock 을 잡아 새로고침이 끝없이 돎
        let first = rel.components().next().and_then(|c| c.as_os_str().to_str()).unwrap_or("");
        if matches!(first, "" | "objects" | "logs" | "hooks" | "info" | "fsmonitor--daemon") || first.starts_with("sharedindex.") {
            return None;
        }
        if p.extension().is_some_and(|e| e == "lock") || (first == "worktrees" && !other_head(rel)) {
            return None;
        }
        return Some(Kind::Git);
    }
    let rel = p.strip_prefix(work_dir).unwrap_or(p);
    // linked worktree 의 .git 파일: 지워지면 이 폴더는 더는 worktree 가 아님
    if rel == Path::new(".git") {
        return Some(Kind::Git);
    }
    if rel.components().any(|c| matches!(c.as_os_str().to_str(), Some("node_modules" | ".git"))) {
        return None;
    }
    Some(Kind::Worktree)
}

/// 다른 worktree 의 git 폴더(worktrees/<이름>/)에서 볼 변경은 HEAD 뿐: 추가, 제거, 전환을 알 수 있음. reftable 저장소에서는 HEAD 가 reftable/ 에 적히고 tables.list 가 ref 를 바꿀 때마다 바뀜.
/// index 나 fsmonitor 쿠키까지 보면 거기서 일할 때마다, 이 앱이 거기의 status 를 읽을 때마다 새로 고쳐짐
fn other_head(rel: &Path) -> bool {
    let n = rel.components().count();
    rel.starts_with("worktrees") && (n == 3 && rel.ends_with("HEAD") || n == 4 && rel.ends_with("reftable/tables.list"))
}

/// linked worktree 가 본 저장소의 git 폴더에서 볼 변경: 함께 쓰는 branch, tag(refs, packed-refs, reftable)와 설정, 그리고 다른 worktree 들의 HEAD.
/// 본 worktree 의 index 까지 보면 거기서 일할 때마다 이쪽이 새로 고쳐짐
fn shared(rel: &Path) -> bool {
    let first = rel.components().next().and_then(|c| c.as_os_str().to_str()).unwrap_or("");
    rel == Path::new("HEAD") || other_head(rel) || matches!(first, "refs" | "reftable" | "packed-refs" | "config") && rel.extension().is_none_or(|e| e != "lock")
}

/// 저장소 감시기 상태 (한 번에 하나의 저장소만 감시).
struct WatchState(Mutex<Option<Debouncer<RecommendedWatcher>>>);

/// 경로의 `..`, `.` 조각을 글자로 정리 (submodule 의 `gitdir: ../.git/modules/x`). 정리하지 않으면 작업 폴더 안의 경로로 보여 감시하지 않게 되고, 감시 이벤트의 경로와도 맞지 않음
fn tidy(p: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for c in p.components() {
        match c {
            std::path::Component::ParentDir => {
                out.pop();
            }
            std::path::Component::CurDir => {}
            c => out.push(c),
        }
    }
    out
}

/// linked worktree 가 본 저장소와 함께 쓰는 git 폴더 (branch, tag, 설정이 여기에 적힘). git 폴더의 `commondir` 파일이 가리킴. 보통 저장소면 None
fn common_git_dir(git_dir: &Path) -> Option<PathBuf> {
    let c = PathBuf::from(std::fs::read_to_string(git_dir.join("commondir")).ok()?.trim());
    Some(tidy(&if c.is_absolute() { c } else { git_dir.join(c) }))
}

/// `.git` 이 파일(워크트리/서브모듈)이면 `gitdir:` 가 가리키는 폴더를, 폴더면 그대로 반환.
fn resolve_git_dir(work: &Path) -> PathBuf {
    let dot = work.join(".git");
    if dot.is_file() {
        if let Ok(s) = std::fs::read_to_string(&dot) {
            if let Some(rest) = s.lines().find_map(|l| l.strip_prefix("gitdir:")) {
                let g = PathBuf::from(rest.trim());
                return if g.is_absolute() { g } else { tidy(&work.join(g)) };
            }
        }
    }
    dot
}

/// 끝나지 않고 멈춰 있는 작업 ("" = 없음). git status 가 보는 것과 같은 표시 파일로 판정.
fn op_state(git_dir: &Path) -> &'static str {
    if git_dir.join("rebase-apply/applying").is_file() {
        "am" // 터미널에서 한 git am (rebase 와 같은 폴더를 씀)
    } else if git_dir.join("rebase-merge").is_dir() || git_dir.join("rebase-apply").is_dir() {
        "rebase"
    } else if git_dir.join("MERGE_HEAD").is_file() {
        "merge"
    } else if git_dir.join("CHERRY_PICK_HEAD").is_file() {
        "cherry-pick"
    } else if git_dir.join("REVERT_HEAD").is_file() {
        "revert"
    } else {
        // 터미널에서 commit 여러 개를 옮기다 멈춘 것을 commit 으로 마치면 위의 표시는 없어져도 남은 순서가 있음
        // 글자로 읽지 않음: 옛 인코딩의 제목이 섞여 있으면 UTF-8 이 아님
        match std::fs::read(git_dir.join("sequencer/todo")) {
            Ok(s) if s.starts_with(b"pick ") => "cherry-pick",
            Ok(s) if s.starts_with(b"revert ") => "revert",
            _ => "",
        }
    }
}

#[tauri::command]
fn repo_state(repo: String) -> &'static str {
    op_state(&resolve_git_dir(Path::new(&repo)))
}

/// 멈춘 작업이 끝나면 git 이 다시 꺼낼 변경(autostash)이 있는지.
#[tauri::command]
fn autostash_held(repo: String) -> bool {
    let git_dir = resolve_git_dir(Path::new(&repo));
    ["rebase-merge/autostash", "rebase-apply/autostash", "MERGE_AUTOSTASH"].iter().any(|f| git_dir.join(f).is_file())
}

/// HEAD 가 분리돼 `worktree list` 에는 안 나오지만 git 이 쓰는 중으로 보는 branch: (rebase 중인 것, bisect 를 시작한 것). 아니면 빈 글.
#[tauri::command]
fn rebase_head(repo: String) -> (String, String) {
    let git_dir = resolve_git_dir(Path::new(&repo));
    let read = |f: &str| std::fs::read(git_dir.join(f)).ok().map(|b| decode(&b).trim().to_string());
    let rebase = ["rebase-merge/head-name", "rebase-apply/head-name"].iter().find_map(|f| read(f)).and_then(|s| s.strip_prefix("refs/heads/").map(str::to_string));
    (rebase.unwrap_or_default(), read("BISECT_START").unwrap_or_default())
}

/// 폴더를 옮긴 worktree 를 연 것이면 본 저장소의 기록을 새 자리로 다시 이음. 이었으면 true.
/// 기록에 적힌 옛 자리에 폴더가 아직 있으면 옮긴 것이 아니라 복사한 것: 이으면 원래 worktree 의 연결이 끊기므로 그대로 둠
#[tauri::command(async)]
fn repair_moved(repo: String) -> bool {
    let git_dir = resolve_git_dir(Path::new(&repo));
    let Ok(old) = std::fs::read_to_string(git_dir.join("gitdir")) else { return false };
    !tidy(&git_dir.join(old.trim())).exists() && finish(git_in(&repo, ["worktree", "repair"])).is_ok()
}

/// merge --squash 뒤에 git 이 준비해 둔 commit 메시지 (.git/SQUASH_MSG, commit 하거나 취소하면 git 이 지움). 없으면 빈 글.
/// 가져온 변경을 파일 단위로 폐기하면 git 은 이 파일을 남겨 둠: 그 뒤의 상관없는 commit 에 메시지가 채워지지 않게 남은 변경이 없으면 지우고,
/// 다른 까닭(stash 꺼내기)으로 난 충돌을 squash 의 충돌로 알고 취소(reset --merge)해 stage 한 작업을 잃지 않게 상대 쪽 내용이 가져온 commit 의 것인지 봄
#[tauri::command(async)]
fn squash_msg(repo: String) -> String {
    let file = resolve_git_dir(Path::new(&repo)).join("SQUASH_MSG");
    let Ok(msg) = std::fs::read(&file).map(|b| decode(&b)) else { return String::new() };
    let run = |args: &[&str]| finish(git_in(&repo, args)).unwrap_or_default();
    let unmerged = run(&["ls-files", "-u", "-z"]);
    if unmerged.is_empty() {
        if !git_in(&repo, ["diff-index", "--quiet", "HEAD", "--"]).status().is_ok_and(|s| s.success()) { return msg; }
        let _ = std::fs::remove_file(&file);
        return String::new();
    }
    let Some(tip) = msg.lines().find_map(|l| l.strip_prefix("commit ")) else { return msg };
    let tree: HashMap<String, String> = run(&["ls-tree", "-r", "-z", tip.trim()]).split('\0').filter_map(|l| l.split_once('\t')).map(|(m, f)| (f.into(), m.rsplit(' ').next().unwrap_or("").into())).collect();
    // `<권한> <해시> <1 공통, 2 내 쪽, 3 상대 쪽>\t<경로>`
    let mut theirs: HashMap<&str, &str> = HashMap::new();
    for (m, f) in unmerged.split('\0').filter_map(|l| l.split_once('\t')) {
        let side = theirs.entry(f).or_default();
        if let Some(hash) = m.strip_suffix(" 3") { *side = hash.rsplit(' ').next().unwrap_or(""); }
    }
    if theirs.iter().any(|(f, h)| tree.get(*f).map_or("", |x| x) == *h) { msg } else { String::new() }
}

/// 저장소(.git 과 작업 폴더) 감시 시작. 이전 감시는 중지. 변경 시 `repo-changed` 이벤트 발생.
#[tauri::command]
fn watch_repo(app: tauri::AppHandle, state: tauri::State<WatchState>, path: String) -> Result<(), String> {
    let mut slot = state.0.lock().map_err(|e| e.to_string())?;
    *slot = None;
    let work = PathBuf::from(&path);
    let git_dir = resolve_git_dir(&work);
    let common = common_git_dir(&git_dir);
    let (w, g, cm, emitted) = (work.clone(), git_dir.clone(), common.clone(), path.clone());
    // 본 저장소의 git 폴더에서 온 변경 중 이 worktree 의 것이 아닌 것: 함께 쓰는 것만 봄 (shared)
    let kind_of = move |p: &Path| match &cm {
        Some(c) if !p.starts_with(&g) && p.starts_with(c) => p.strip_prefix(c).ok().filter(|r| shared(r)).map(|_| Kind::Git),
        _ => classify(&g, &w, p),
    };
    let mut deb = new_debouncer(Duration::from_millis(300), move |res: DebounceEventResult| {
        let Ok(events) = res else { return };
        let kinds: Vec<Kind> = events.iter().filter_map(|e| kind_of(&e.path)).collect();
        let kind = if kinds.contains(&Kind::Git) {
            "git"
        } else if !kinds.is_empty() {
            "worktree"
        } else {
            return;
        };
        let _ = app.emit("repo-changed", serde_json::json!({ "path": emitted, "kind": kind }));
    })
    .map_err(|e| format!("감시 시작 실패: {e}"))?;
    deb.watcher().watch(&work, RecursiveMode::Recursive).map_err(|e| format!("감시 시작 실패: {e}"))?;
    // 작업 폴더 밖의 git 폴더(worktree, submodule)도 감시. linked worktree 는 본 저장소의 git 폴더를 감시(이 worktree 의 git 폴더가 그 안에 있음)
    let outer = common.unwrap_or(git_dir);
    if !outer.starts_with(&work) {
        deb.watcher().watch(&outer, RecursiveMode::Recursive).map_err(|e| format!("감시 시작 실패: {e}"))?;
    }
    *slot = Some(deb);
    Ok(())
}

/// 저장소 감시 중지.
#[tauri::command]
fn unwatch_repo(state: tauri::State<WatchState>) -> Result<(), String> {
    *state.0.lock().map_err(|e| e.to_string())? = None;
    Ok(())
}

/// 화면 종류마다의 창 크기 (논리 픽셀). 노멀은 tauri.conf.json 의 처음 크기와 같게.
const SIMPLE_SIZE: (f64, f64) = (960.0, 515.0);
const NORMAL_SIZE: (f64, f64) = (1280.0, 820.0);

/// 화면 종류(simple, normal)를 적어 두는 파일: 앱 설정 폴더의 ui-mode.txt.
/// 웹뷰 저장소(localStorage)가 아니라 파일인 이유: 창이 뜨기 전에 Rust 가 읽어 창 크기를 맞추려고.
/// 개발 빌드는 파일 이름을 달리해 설치본의 설정을 건드리지 않음.
fn mode_file(app: &tauri::AppHandle) -> Option<PathBuf> {
    let name = if cfg!(debug_assertions) { "ui-mode-dev.txt" } else { "ui-mode.txt" };
    app.path().app_config_dir().ok().map(|d| d.join(name))
}

/// v0.1.82 까지의 앱 식별자. 설정 폴더의 이름이 식별자라, 바뀐 이름의 폴더로 한 번 옮김.
const OLD_ID: &str = "com.bogoomi010.gitassist";

/// 옛 폴더 안의 것을 하나씩 새 폴더로. 새 폴더에 이미 있는 것은 옛 폴더에 두고, 다 옮겨 비면 옛 폴더를 지움. 옮기지 못한 것이 있으면 false.
fn move_items(old: &Path, new: &Path) -> bool {
    let Ok(items) = std::fs::read_dir(old) else { return true };
    let _ = std::fs::create_dir_all(new);
    let mut ok = true;
    for e in items.flatten() {
        let to = new.join(e.file_name());
        if !to.exists() { ok &= std::fs::rename(e.path(), to).is_ok(); }
    }
    let _ = std::fs::remove_dir(old);
    ok
}

/// 옛 식별자의 설정(화면 종류, 배경)과 웹뷰 자료(EBWebView, localStorage 의 설정)를 이어받음. 웹뷰가 폴더를 잡기 전, 창을 만들기 전에 부름.
/// 업데이트 직후에는 이전 앱의 웹뷰가 아직 파일을 잡고 있을 수 있어 잠깐 기다림. 끝내 못 옮기면 이번에는 옛 폴더를 그대로 쓰고 다음에 켤 때 다시 옮김.
fn move_old_settings(app: &tauri::AppHandle) {
    // 식별자를 바꿔 만든 시험용 앱이 설치본의 설정을 가져가지 않게
    if app.config().identifier != "com.bogoomi010.headland" { return; }
    let (Ok(config), Ok(data)) = (app.path().app_config_dir(), app.path().app_local_data_dir()) else { return };
    move_items(&config.with_file_name(OLD_ID), &config);
    let old = data.with_file_name(OLD_ID);
    const FOLDER: &str = "WEBVIEW2_USER_DATA_FOLDER";
    // 옛 폴더로 켜졌던 앱이 다시 켠 경우 그 값을 물려받음
    if std::env::var_os(FOLDER).is_some_and(|v| v == *old.as_os_str()) { unsafe { std::env::remove_var(FOLDER) } }
    for _ in 0..30 {
        if move_items(&old, &data) { return; }
        std::thread::sleep(Duration::from_millis(100));
    }
    if !data.join("EBWebView").exists() { unsafe { std::env::set_var(FOLDER, &old) } }
}

/// 고른 적이 없으면 simple.
fn read_mode(app: &tauri::AppHandle) -> &'static str {
    let saved = mode_file(app).and_then(|f| std::fs::read_to_string(f).ok());
    if saved.as_deref().map(str::trim) == Some("normal") { "normal" } else { "simple" }
}

/// 원하는 크기(논리)를 화면의 작업 영역(작업 표시줄을 뺀 자리, 물리)에 들어가게 줄임.
/// 배율 150% 인 1920x1080 노트북은 논리 1280x720 이라, 노멀 크기 그대로면 제목 표시줄과 아래 단추가 화면 밖으로 나감
fn fit_size(want: (f64, f64), scale: f64, area: (u32, u32)) -> (u32, u32) {
    (((want.0 * scale).round() as u32).min(area.0), ((want.1 * scale).round() as u32).min(area.1))
}

/// 창 크기를 화면 종류에 맞추고 작업 영역 가운데에 놓음. 최대화된 창은 그대로 둠.
fn fit_window(w: &tauri::WebviewWindow, mode: &str) {
    if w.is_maximized().unwrap_or(false) { return; }
    let want = if mode == "simple" { SIMPLE_SIZE } else { NORMAL_SIZE };
    let Ok(Some(m)) = w.current_monitor() else { return };
    let (at, area) = (m.work_area().position, m.work_area().size);
    let (width, height) = fit_size(want, m.scale_factor(), (area.width, area.height));
    let _ = w.set_size(tauri::PhysicalSize::new(width, height));
    // 자리는 바깥 크기 기준: 테두리 없는 창도 좌우와 아래에 보이지 않는 크기 조절 테두리가 있음 (위에는 없음)
    let outer = w.outer_size().map_or(width, |s| s.width);
    let _ = w.set_position(tauri::PhysicalPosition::new(at.x + (area.width as i32 - outer as i32) / 2, at.y + (area.height - height) as i32 / 2));
}

#[tauri::command]
fn ui_mode(app: tauri::AppHandle) -> String {
    read_mode(&app).into()
}

/// 설정 메뉴의 토글: 화면 종류를 저장하고 창 크기를 그 화면에 맞춤.
#[tauri::command]
fn set_ui_mode(app: tauri::AppHandle, window: tauri::WebviewWindow, mode: String) -> Result<(), String> {
    let mode = if mode == "normal" { "normal" } else { "simple" };
    let file = mode_file(&app).ok_or("설정 폴더를 찾지 못했습니다")?;
    if let Some(dir) = file.parent() { std::fs::create_dir_all(dir).map_err(|e| format!("화면 설정 저장 실패: {e}"))?; }
    std::fs::write(&file, mode).map_err(|e| format!("화면 설정 저장 실패: {e}"))?;
    // 탐색기 창에 붙어 있는 동안은 창 크기와 자리를 탐색기 창이 정함
    #[cfg(windows)]
    if dock::docked() { return Ok(()); }
    fit_window(&window, mode);
    Ok(())
}

/// 화면이 dock-open 을 받지 않았음(창이 떠 있었음): 그 저장소를 연 것으로 기억하지 않게 해, 탐색기가 그 안에서 폴더를 옮기면 다시 열게 함
#[tauri::command]
fn dock_forget(app: tauri::AppHandle) {
    #[cfg(windows)]
    dock::forget(&app);
    #[cfg(not(windows))]
    let _ = app;
}

/// 붙을 자리 미리 보기(dock/ghost.rs)에 쓸 글과 글꼴. 화면이 뜰 때와 언어를 바꿀 때 알림 (main.tsx)
#[tauri::command]
fn dock_words(text: [String; 6], font: String) {
    #[cfg(windows)]
    { *dock::ghost::WORDS.lock().unwrap_or_else(|e| e.into_inner()) = Some(dock::ghost::Words { text, font }); }
    #[cfg(not(windows))]
    let _ = (text, font);
}

/// 가로 띠(탐색기 창의 위아래에 붙음)는 낮아서, 목록이나 창이 열려 있는 동안 창을 키움 (App.tsx 가 알림).
#[tauri::command]
fn dock_room(app: tauri::AppHandle, on: bool) {
    #[cfg(windows)]
    dock::room(&app, on);
    #[cfg(not(windows))]
    let _ = (app, on);
}

/// 배경 그림 최대 크기. 통째로 읽어 웹뷰에 넘기므로 너무 큰 파일은 받지 않음.
const BG_MAX: u64 = 20 * 1024 * 1024;

/// 배경 그림을 넣어 두는 자리: 앱 설정 폴더의 background.gif (고른 파일을 여기로 복사해 둠, 원본을 옮기거나 지워도 유지).
/// 이름은 GIF 만 받던 때 그대로 둠(이미 저장된 배경을 잃지 않으려고). 내용은 PNG, JPEG, GIF, WebP 중 하나이고 웹뷰는 내용으로 해석함.
/// 개발 빌드는 파일 이름을 달리해 설치본의 설정을 건드리지 않음.
fn bg_file(app: &tauri::AppHandle) -> Option<PathBuf> {
    let name = if cfg!(debug_assertions) { "background-dev.gif" } else { "background.gif" };
    app.path().app_config_dir().ok().map(|d| d.join(name))
}

/// 받는 그림(PNG, JPEG, GIF, WebP)인지: 파일 머리의 서명으로 판단 (확장자만 믿지 않음).
fn is_image(bytes: &[u8]) -> bool {
    bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a")
        || bytes.starts_with(b"\x89PNG\r\n\x1a\n")
        || bytes.starts_with(b"\xFF\xD8\xFF")
        || (bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(&b"WEBP"[..]))
}

/// 설정 메뉴: 고른 그림을 배경으로 저장. path 가 빈 글이면 배경을 없앰.
#[tauri::command]
fn set_background(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let file = bg_file(&app).ok_or("설정 폴더를 찾지 못했습니다")?;
    if path.is_empty() {
        return match std::fs::remove_file(&file) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("배경 저장 실패: {e}")),
            _ => Ok(()),
        };
    }
    let size = std::fs::metadata(&path).map_err(|e| format!("배경 저장 실패: {e}"))?.len();
    if size > BG_MAX { return Err("배경 파일이 너무 큽니다 (최대 20MB)".into()); }
    let bytes = std::fs::read(&path).map_err(|e| format!("배경 저장 실패: {e}"))?;
    if !is_image(&bytes) { return Err("이미지 파일이 아닙니다 (PNG, JPEG, GIF, WebP)".into()); }
    if let Some(dir) = file.parent() { std::fs::create_dir_all(dir).map_err(|e| format!("배경 저장 실패: {e}"))?; }
    std::fs::write(&file, bytes).map_err(|e| format!("배경 저장 실패: {e}"))
}

/// 저장된 배경 그림의 바이트 (ArrayBuffer 로 전달). 없으면 빈 것.
#[tauri::command]
fn background(app: tauri::AppHandle) -> tauri::ipc::Response {
    tauri::ipc::Response::new(bg_file(&app).and_then(|f| std::fs::read(f).ok()).unwrap_or_default())
}

/// 설치 프로그램(windows/hooks.nsh)이 설치할 때마다 남기는 표시 파일이 있으면 지우고 true.
/// 화면은 true 를 받으면 웹뷰 저장소에 있는 설정(배경 투명도)을 처음 값으로 되돌림. 화면 종류는 설치 프로그램이 ui-mode.txt 를 직접 지움.
/// 개발 빌드는 파일 이름을 달리해 설치본의 표시를 건드리지 않음.
#[tauri::command]
fn take_install_reset(app: tauri::AppHandle) -> bool {
    let name = if cfg!(debug_assertions) { "install-reset-dev.txt" } else { "install-reset.txt" };
    app.path().app_config_dir().map(|d| std::fs::remove_file(d.join(name)).is_ok()).unwrap_or(false)
}

/// 구간 머리 `@@ -a[,b] +c[,d] @@ 뒤` 에서 (a, b, c, d, 뒤). 개수가 없으면 1.
fn hunk_head(line: &[u8]) -> Option<(i64, i64, i64, i64, &[u8])> {
    let s = line.strip_prefix(b"@@ -")?;
    let end = s.windows(3).position(|w| w == b" @@")?;
    let (old, new) = std::str::from_utf8(&s[..end]).ok()?.split_once(" +")?;
    let pair = |p: &str| -> Option<(i64, i64)> {
        let (a, b) = p.split_once(',').unwrap_or((p, "1"));
        Some((a.parse().ok()?, b.parse().ok()?))
    };
    let ((a, b), (c, d)) = (pair(old)?, pair(new)?);
    Some((a, b, c, d, &s[end + 3..]))
}

fn push_line(out: &mut Vec<u8>, parts: &[&[u8]]) {
    for p in parts {
        out.extend_from_slice(p);
    }
    out.push(b'\n');
}

/// 구간 하나(body[from..to])의 줄을 놓을 차례. git 은 이어진 변경을 삭제 줄 전부, 추가 줄 전부 순으로 내므로 그중 한 쌍만 고르면 남은 줄과 앞뒤가 바뀜:
/// 삭제 줄 바로 뒤에 짝이 되는 추가 줄을 놓음. 짝은 두 쪽의 줄 수가 같으면 같은 번째 줄, 다르면 고른 것끼리 같은 번째 줄.
/// 어느 쪽이든 같은 부호끼리의 차례는 그대로라 패치의 뜻은 같음. '\ No newline' 줄은 바로 앞 줄을 따라감
fn pair_order(body: &[&[u8]], from: usize, to: usize, picked: &std::collections::HashSet<usize>, reverse: bool) -> Vec<usize> {
    let is = |k: usize, s: &[u8]| k < to && body[k].starts_with(s);
    let run = |mut k: usize, s: &[u8]| {
        let mut v = Vec::new();
        while is(k, s) || (!v.is_empty() && is(k, b"\\")) {
            if is(k, s) { v.push(k) }
            k += 1;
        }
        (v, k)
    };
    let mut out = Vec::new();
    let mut k = from;
    while k < to {
        let (dels, mid) = run(k, b"-");
        let (adds, end) = run(mid, b"+");
        if dels.is_empty() || adds.is_empty() {
            out.extend(k..end.max(k + 1));
            k = end.max(k + 1);
            continue;
        }
        let (base, other) = if reverse { (&adds, &dels) } else { (&dels, &adds) }; // base: 지금 index 에 있는 쪽
        let anchors: Vec<usize> = (0..base.len()).filter(|&b| picked.contains(&base[b])).collect();
        let mut nth = 0;
        let slots: Vec<usize> = other.iter().enumerate().map(|(o, j)| {
            if base.len() == other.len() { return o; }
            let at = anchors.get(nth).or(anchors.last()).copied().unwrap_or(if reverse { 0 } else { base.len() - 1 });
            if picked.contains(j) { nth += 1 }
            at
        }).collect();
        let mut put = |j: usize| out.extend(j..if is(j + 1, b"\\") { j + 2 } else { j + 1 });
        for (b, &j) in base.iter().enumerate() {
            if !reverse { put(j) }
            other.iter().zip(&slots).filter(|&(_, &s)| s == b).for_each(|(&o, _)| put(o));
            if reverse { put(j) }
        }
        k = end;
    }
    out
}

/// 한 파일의 diff 에서 고른 줄만 남긴 패치 (부분 stage, unstage). 글자를 다시 만들지 않고 git 이 낸 바이트를 그대로 씀 (CP949, CRLF 파일도 맞게).
/// picked: 첫 @@ 줄을 0 으로 센 줄 번호 (화면의 줄 순서와 같음). 추가(+)나 삭제(-) 줄만 가리켜야 함. total: 화면이 본 줄 수.
/// reverse = false: 작업 폴더 쪽 diff. 고른 줄을 index 에 넣음. 고르지 않은 삭제 줄은 그대로인 줄로 두고, 고르지 않은 추가 줄은 뺌.
/// reverse = true: index 쪽 diff. git apply --reverse 로 고른 줄을 index 에서 뺌. 고르지 않은 추가 줄은 그대로인 줄로 두고, 고르지 않은 삭제 줄은 뺌.
/// 파일 끝에 줄바꿈이 없는 줄(\ No newline at end of file) 뒤에 줄을 더 남기게 고르면, 그 줄에 줄바꿈을 붙이는 변경을 함께 넣음 (줄이 이어 붙지 않게).
// ponytail: 그때 붙이는 줄바꿈은 LF. 저장소에 CRLF 그대로 넣는 파일(autocrlf 꺼짐)의 마지막 줄이면 그 줄만 LF 가 됨
fn pick_patch(diff: &[u8], picked: &std::collections::HashSet<usize>, total: usize, reverse: bool) -> Result<Vec<u8>, String> {
    let stale = "변경 내용이 그사이 바뀌었습니다. 다시 고른 뒤 실행하세요.";
    let mut lines: Vec<&[u8]> = diff.split(|&b| b == b'\n').collect();
    if lines.last().is_some_and(|l| l.is_empty()) {
        lines.pop();
    }
    let first = lines.iter().position(|l| l.starts_with(b"@@")).ok_or(stale)?;
    let (head, body) = lines.split_at(first);
    let is_change = |l: &[u8]| l.starts_with(b"+") || l.starts_with(b"-");
    if body.len() != total || picked.is_empty() || picked.iter().any(|&i| !body.get(i).is_some_and(|l| is_change(l))) {
        return Err(stale.into());
    }
    let mut out: Vec<u8> = Vec::new();
    // 지운 파일의 일부 줄만 폐기하면 작업 폴더에 파일이 없어 수정할 데가 없음: 삭제 표시를 그대로 두면 거꾸로 적용할 때 고른 줄만 든 파일이 생김
    let all = picked.len() == body.iter().filter(|l| is_change(l)).count() || (reverse && head.iter().any(|l| l.starts_with(b"deleted file mode")));
    // 일부만 고르면 파일 추가, 삭제가 아니라 내용 수정이 됨: 머리말의 추가, 삭제 표시를 빼고 /dev/null 을 반대쪽 경로로 바꿈
    let path_of = |prefix: &[u8]| head.iter().find_map(|l| l.strip_prefix(prefix)).filter(|p| *p != b"/dev/null");
    for l in head {
        if all {
            push_line(&mut out, &[l]);
        } else if l.starts_with(b"new file mode") || l.starts_with(b"deleted file mode") || l.starts_with(b"index ") {
        } else if *l == b"--- /dev/null" {
            push_line(&mut out, &[b"--- ", path_of(b"+++ ").ok_or(stale)?]);
        } else if *l == b"+++ /dev/null" {
            push_line(&mut out, &[b"+++ ", path_of(b"--- ").ok_or(stale)?]);
        } else {
            push_line(&mut out, &[l]);
        }
    }
    let mut delta = 0i64; // 앞 구간들에서 늘어난 줄 수 (새 쪽 - 옛 쪽)
    let mut i = 0;
    while i < body.len() {
        let (a, b, c, d, rest) = hunk_head(body[i]).ok_or("변경 구간 머리를 읽지 못했습니다")?;
        let mut ents: Vec<(u8, &[u8], Option<&[u8]>)> = Vec::new(); // 남길 줄: (부호, 내용, 뒤따르는 '\ No newline' 줄)
        let (mut old, mut new, mut any, mut last) = (0i64, 0i64, false, false);
        let next = (i + 1..body.len()).find(|&k| body[k].starts_with(b"@@")).unwrap_or(body.len());
        for j in pair_order(body, i + 1, next, picked, reverse) {
            let l = body[j];
            match l.first() {
                Some(b'\\') => {
                    if let (true, Some(e)) = (last, ents.last_mut()) {
                        e.2 = Some(l); // 바로 앞 줄을 남겼을 때만 따라감
                    }
                }
                Some(&s) if s == b'+' || s == b'-' => {
                    let in_index = (s == b'-') != reverse; // 이 줄이 지금 index 에 있는가
                    last = true;
                    if picked.contains(&j) {
                        any = true;
                        ents.push((s, &l[1..], None));
                        if s == b'-' { old += 1 } else { new += 1 }
                    } else if in_index {
                        ents.push((b' ', &l[1..], None));
                        old += 1;
                        new += 1;
                    } else {
                        last = false;
                    }
                }
                _ => {
                    last = true;
                    ents.push((b' ', l.get(1..).unwrap_or(l), None));
                    old += 1;
                    new += 1;
                }
            }
        }
        if any {
            // 개수가 0 인 쪽의 시작 번호는 "바로 앞 줄"을 가리키는 것이 diff 의 약속
            let (os, ns) = if reverse {
                let at = (if d == 0 { c + 1 } else { c }) - delta;
                (if old == 0 { at - 1 } else { at }, c)
            } else {
                let at = (if b == 0 { a + 1 } else { a }) + delta;
                (a, if new == 0 { at - 1 } else { at })
            };
            push_line(&mut out, &[format!("@@ -{os},{old} +{ns},{new} @@").as_bytes(), rest]);
            // '\ No newline' 표시는 그 쪽의 마지막 줄에만 붙을 수 있음. 일부만 골라 그 줄 뒤에 다른 줄이 남으면 git apply 가 두 줄을 한 줄로 이어 붙이므로:
            // 패치가 만들어 내는 쪽의 줄이면 표시를 떼고, 그대로인 줄이면 '줄바꿈 없는 줄을 빼고 줄바꿈 있는 같은 줄을 넣는' 두 줄로 나눔
            let made = if reverse { b'-' } else { b'+' };
            let last_made = ents.iter().rposition(|e| e.0 == b' ' || e.0 == made);
            for (k, &(s, text, mark)) in ents.iter().enumerate() {
                match mark {
                    Some(m) if Some(k) != last_made && s == b' ' => {
                        push_line(&mut out, &[b"-", text]);
                        if !reverse { push_line(&mut out, &[m]); }
                        push_line(&mut out, &[b"+", text]);
                        if reverse { push_line(&mut out, &[m]); }
                    }
                    Some(m) if Some(k) == last_made || s != made => {
                        push_line(&mut out, &[&[s], text]);
                        push_line(&mut out, &[m]);
                    }
                    _ => push_line(&mut out, &[&[s], text]),
                }
            }
            delta += new - old;
        }
        i = next;
    }
    Ok(out)
}

/// diff 의 고른 줄(첫 @@ 부터의 번호)이 화면에서 본 글자(seen, 같은 순서) 그대로인지
fn same_lines(diff: &[u8], picked: &[usize], seen: &[String]) -> bool {
    let text = decode(diff);
    let body: Vec<&str> = text.split('\n').skip_while(|l| !l.starts_with("@@")).collect();
    picked.len() == seen.len() && picked.iter().zip(seen).all(|(&i, s)| body.get(i) == Some(&s.as_str()))
}

/// discard = true: 작업 폴더 쪽 diff 에서 고른 줄만 작업 폴더에서 되돌림 (index 는 그대로). 작업 폴더에는 추가 줄이 모두 들어 있으므로 unstage 와 같은 패치를 --cached 없이 거꾸로 적용.
fn apply_lines(repo: &str, file: &str, staged: bool, discard: bool, picked: Vec<usize>, total: usize, seen: Vec<String>) -> Result<(), String> {
    repo_file(repo, file)?;
    let run = |e: std::io::Error| format!("git 실행 실패: {e}");
    let turn = index_turn(repo);
    let _turn = turn.lock().unwrap_or_else(|e| e.into_inner());
    wait_lock(repo);
    // 패치는 파일 그대로의 내용으로: 사용자의 textconv 가 바꾼 글은 적용되지 않거나 그 글이 index, 작업 폴더에 써짐
    let mut args = vec!["diff", "--no-textconv"];
    if staged {
        args.push("--cached");
    }
    args.extend(["--", file]);
    let diff = literal(&mut git_in(repo, &args)).output().map_err(run)?.stdout;
    let reverse = staged || discard;
    let patch = pick_patch(&diff, &picked.iter().copied().collect(), total, reverse)?;
    // 확인 창이 떠 있는 사이 줄 수는 그대로 내용만 바뀌면 번호로는 거르지 못함: 화면에서 본 글자와 견줌. textconv 를 쓰는 파일은 화면의 diff 가 바뀐 글이라 그것과도 견줌
    if !same_lines(&diff, &picked, &seen) {
        args.retain(|a| *a != "--no-textconv");
        if !same_lines(&literal(&mut git_in(repo, &args)).output().map_err(run)?.stdout, &picked, &seen) {
            return Err("변경 내용이 그사이 바뀌었습니다. 다시 고른 뒤 실행하세요.".into());
        }
    }
    let mut cmd = git_in(repo, ["apply", "--whitespace=nowarn"]);
    if !discard {
        cmd.arg("--cached");
    }
    if reverse {
        cmd.arg("--reverse");
    }
    let mut child = cmd.arg("-").stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::piped()).spawn().map_err(run)?;
    child.stdin.take().ok_or("git 실행 실패: stdin")?.write_all(&patch).map_err(run)?;
    let o = child.wait_with_output().map_err(run)?;
    if !o.status.success() { return Err(decode(&o.stderr)); }
    // 모두 폐기해 남은 차이가 없을 때
    if discard && literal(&mut git_in(repo, ["diff", "--quiet", "--", file])).status().is_ok_and(|s| s.success()) {
        forget_size(repo, &[file.into()])?;
    }
    Ok(())
}

/// 코드 뷰에서 고른 줄만 stage(staged = false) 하거나 unstage(staged = true).
#[tauri::command]
async fn stage_lines(repo: String, file: String, staged: bool, picked: Vec<usize>, total: usize, seen: Vec<String>) -> Result<(), String> {
    blocking(move || apply_lines(&repo, &file, staged, false, picked, total, seen)).await
}

/// 코드 뷰에서 고른 줄의 변경만 작업 폴더에서 폐기 (stage 하지 않은 변경만).
#[tauri::command]
async fn discard_lines(repo: String, file: String, picked: Vec<usize>, total: usize, seen: Vec<String>) -> Result<(), String> {
    blocking(move || apply_lines(&repo, &file, false, true, picked, total, seen)).await
}

/// 충돌 표시(<<<<<<<, =======, >>>>>>>)가 든 파일 내용에서 충돌마다 고른 쪽만 남김. 글자를 다시 만들지 않고 바이트 그대로 (CP949, CRLF 유지).
/// picks: 충돌 순서대로 0 = 위쪽(<<<<<<< 아래), 1 = 아래쪽(======= 아래), 2 = 둘 다(위쪽 먼저). diff3 방식의 원본 구간(||||||| 아래)은 버림.
/// 충돌 수가 picks 와 다르거나 표시가 짝이 맞지 않으면 거부 (화면이 본 뒤로 파일이 바뀐 것).
fn resolve_markers(src: &[u8], picks: &[u8]) -> Result<Vec<u8>, String> {
    let stale = "충돌 내용이 그사이 바뀌었습니다. 창을 다시 연 뒤 고르세요.";
    // 표시 줄: 그 글자 7개로 시작하고 바로 뒤가 공백이나 줄 끝
    let mark = |l: &[u8], c: u8| l.len() >= 7 && l[..7].iter().all(|&b| b == c) && l.get(7).is_none_or(|&b| b == b' ' || b == b'\r' || b == b'\n');
    let mut out = Vec::with_capacity(src.len());
    let (mut state, mut n) = (0u8, 0usize); // 0 = 충돌 밖, 1 = 위쪽, 2 = 원본, 3 = 아래쪽
    let (mut top, bom): (bool, &[u8]) = (false, b"\xEF\xBB\xBF"); // top = 파일 맨 앞에서 시작한 충돌
    for l in src.split_inclusive(|&b| b == b'\n') {
        match state {
            0 if mark(l, b'<') => {
                if n >= picks.len() {
                    return Err(stale.into());
                }
                state = 1;
                top = out.is_empty();
            }
            0 => out.extend_from_slice(l),
            1 if mark(l, b'|') => state = 2,
            1 | 2 if mark(l, b'=') => state = 3,
            3 if mark(l, b'=') => return Err(stale.into()), // 한 구간에 ======= 줄이 둘: 어느 것이 경계인지 알 수 없음
            3 if mark(l, b'>') => {
                state = 0;
                n += 1;
            }
            1 if picks[n] != 1 => out.extend_from_slice(l),
            // 첫 줄의 충돌은 양쪽 줄에 모두 BOM 이 있음: 둘 다 쓸 때 파일 중간에 BOM 이 남지 않게
            3 if picks[n] != 0 => out.extend_from_slice(if std::mem::take(&mut top) && !out.is_empty() { l.strip_prefix(bom).unwrap_or(l) } else { l }),
            _ => {}
        }
    }
    if state != 0 || n != picks.len() || n == 0 || picks.iter().any(|&p| p > 2) {
        return Err(stale.into());
    }
    Ok(out)
}

/// 충돌 파일을 충돌마다 고른 쪽으로 고쳐 씀 (stage 는 화면이 git add 로).
#[tauri::command]
async fn resolve_conflict(repo: String, rel: String, picks: Vec<u8>) -> Result<(), String> {
    blocking(move || {
        if in_git_dir(&rel) {
            return Err("허용되지 않은 경로".into());
        }
        let path = repo_file(&repo, &rel)?;
        let src = std::fs::read(&path).map_err(|e| e.to_string())?;
        let mut fixed = resolve_markers(&src, &picks)?;
        // 파일 끝의 충돌: 양쪽 다 끝 줄바꿈이 없어도 git 은 표시 줄을 따로 쓰려고 줄바꿈을 넣음. 고른 쪽의 원래 내용(index 의 stage 2 = 위쪽, 3 = 아래쪽)에
        // 끝 줄바꿈이 없으면 그대로 돌려놓음 (안 그러면 어느 쪽도 하지 않은 '끝 줄바꿈 추가'가 commit 에 들어감)
        if src.split_inclusive(|&b| b == b'\n').last().is_some_and(|l| l.starts_with(b">>>>>>>")) && fixed.ends_with(b"\n") {
            let stage = if picks.last() == Some(&0) { 2 } else { 3 };
            if git_in(&repo, ["show", &format!(":{stage}:{rel}")]).output().is_ok_and(|o| o.status.success() && !o.stdout.is_empty() && !o.stdout.ends_with(b"\n")) {
                fixed.pop();
                if fixed.ends_with(b"\r") {
                    fixed.pop();
                }
            }
        }
        std::fs::write(&path, fixed).map_err(|e| e.to_string())
    })
    .await
}

/// 바로가기 폴더(junction, symlink)를 거쳐야 닿는 파일들: git status 는 새 파일로 알리지만, 경로를 주고 지우면 링크가 아니라 이어진 곳의 원본이 지워짐
fn behind_links(repo: &str, files: &[String]) -> Vec<String> {
    let mut seen: std::collections::HashMap<&Path, bool> = Default::default();
    let mut is_link = |a| *seen.entry(a).or_insert_with(|| Path::new(repo).join(a).symlink_metadata().is_ok_and(|m| m.is_symlink()));
    let mut out = Vec::new();
    for f in files {
        if Path::new(f).ancestors().skip(1).filter(|a| !a.as_os_str().is_empty()).any(&mut is_link) {
            out.push(f.clone());
        }
    }
    out
}

#[tauri::command]
async fn behind_link(repo: String, files: Vec<String>) -> Result<Vec<String>, String> {
    blocking(move || Ok(behind_links(&repo, &files))).await
}

/// 저장소 안의 파일을 디스크에서 지움 (폴더와 .git 안은 지우지 않음, 이미 없는 파일은 넘어감). 지울 수 없는 것이 섞여 있으면 하나도 지우지 않고 알림.
// ponytail: 휴지통을 거치지 않고 바로 지움. 되살릴 길이 필요해지면 trash crate 로 바꿀 것
fn remove_files(repo: &str, files: &[String]) -> Result<(), String> {
    let mut paths = Vec::new();
    for f in files {
        if in_git_dir(f) {
            return Err("허용되지 않은 경로".into());
        }
        let p = repo_file(repo, f)?;
        if p.symlink_metadata().is_ok_and(|m| m.is_dir()) {
            return Err(format!("안에 다른 git 저장소가 있는 폴더는 여기서 삭제할 수 없습니다: {f}"));
        }
        paths.push(p);
    }
    if let Some(f) = behind_links(repo, files).first() {
        return Err(format!("다른 폴더로 이어진 바로가기 폴더(junction) 안의 파일이라 삭제하면 원본이 지워집니다: {f}"));
    }
    for (p, f) in paths.iter().zip(files) {
        match std::fs::remove_file(p) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(format!("{f}: {e}")),
            _ => {}
        }
    }
    Ok(())
}

#[tauri::command]
async fn delete_files(repo: String, files: Vec<String>) -> Result<(), String> {
    blocking(move || remove_files(&repo, &files)).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .manage(WatchState(Mutex::new(None)))
        .plugin(tauri_plugin_dialog::init())
        // 자동 업데이트: 켤 때 headland-releases 의 latest.json 확인 (App.tsx), 설치 뒤 다시 켜기
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            askpass::start(app.handle().clone());
            #[cfg(windows)]
            dock::start(app.handle());
            if let Some(w) = app.get_webview_window("main") { fit_window(&w, read_mode(app.handle())); }
            Ok(())
        })
        // 최소화하면 webview 에 숨었다고 알림 (document.hidden 이 되어 그리기, 애니메이션, rAF 가 쉼). wry 는 최소화의 WM_SIZE 를 건너뛰어 스스로 알리지 않음.
        // 최소화한 동안은 메모리 목표도 낮춤 (MemoryUsageTargetLevel Low: 캐시를 비우고 일부를 디스크로). 숨은 창은 건드리지 않음
        .on_window_event(|w, e| {
            #[cfg(windows)]
            if let tauri::WindowEvent::Resized(_) = e {
                use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL};
                use windows::core::Interface;
                if !w.is_visible().unwrap_or(false) { return; }
                let shown = !w.is_minimized().unwrap_or(false);
                if let Some(v) = w.app_handle().get_webview_window(w.label()) {
                    let _ = v.with_webview(move |p| unsafe {
                        let c = p.controller();
                        let _ = c.SetIsVisible(shown);
                        if let Ok(wv) = c.CoreWebView2().and_then(|wv| wv.cast::<ICoreWebView2_19>()) {
                            let _ = wv.SetMemoryUsageTargetLevel(COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL(if shown { 0 } else { 1 }));
                        }
                    });
                }
            }
        })
        .invoke_handler(tauri::generate_handler![git, behind_link, read_repo_file, line_counts, repo_root, git_init, git_clone, watch_repo, unwatch_repo, open_folder, open_terminal, open_path, reveal_path, add_gitignore, read_gitignore, write_gitignore, ignore_hits, repo_identity, set_repo_identity, global_identity, set_global_identity, repo_authors, edit_author, auto_fetch, read_repo_bytes, git_blob, ui_mode, set_ui_mode, dock_room, dock_forget, dock_words, net_cancel, background, set_background, take_install_reset, delete_files, stage_lines, discard_lines, resolve_conflict, repo_state, autostash_held, rebase_head, repair_moved, squash_msg, askpass::askpass_reply, sshkey::ssh_keys, sshkey::ssh_keygen, sshkey::open_url, keylogin::key_login_name, keylogin::key_login_start, keylogin::key_login_poll])
        .build(tauri::generate_context!())
        .expect("error while running tauri application");
    move_old_settings(app.handle());
    app.run(|_, _| {});
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn old_settings_move_once() {
        let dir = std::env::temp_dir().join(format!("ga_oldid_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let (old, new) = (dir.join("old"), dir.join("new"));
        let read = |p: PathBuf| std::fs::read_to_string(p).unwrap();
        assert!(move_items(&old, &new) && !new.exists()); // 처음 깐 PC: 아무것도 만들지 않음
        std::fs::create_dir_all(old.join("EBWebView")).unwrap();
        std::fs::write(old.join("EBWebView/db"), "old").unwrap();
        std::fs::write(old.join("ui-mode.txt"), "normal").unwrap();
        let held = std::fs::File::open(old.join("EBWebView/db")).unwrap();
        assert!(!move_items(&old, &new) && !new.join("EBWebView").exists()); // 이전 앱의 웹뷰가 잡고 있음: 통째로 남음
        drop(held);
        assert!(move_items(&old, &new) && !old.exists());
        assert_eq!((read(new.join("EBWebView/db")), read(new.join("ui-mode.txt"))), ("old".into(), "normal".into()));
        std::fs::create_dir_all(&old).unwrap();
        std::fs::write(old.join("ui-mode.txt"), "simple").unwrap();
        assert!(move_items(&old, &new) && read(new.join("ui-mode.txt")) == "normal"); // 이미 옮긴 뒤에는 새 것을 지킴
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn status_waits_for_a_running_checkout() {
        let n = std::cell::Cell::new(0);
        let read = |until: i32, err: &str| { n.set(0); settled(&Mutex::new(()), || { n.set(n.get() + 1); if n.get() < until { Err(err.into()) } else { Ok("M a".into()) } }) };
        assert_eq!(read(3, "error: short read while indexing t/a.sh"), Ok("M a".into())); // 덜 쓰인 파일: 다시 읽음
        assert!(read(3, "fatal: not a git repository").is_err() && n.get() == 1); // 다른 까닭의 실패는 바로 알림
    }

    #[test]
    fn squash_merge_keeps_working_changes() {
        let dir = std::env::temp_dir().join(format!("ga_squash_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let repo = dir.to_string_lossy().into_owned();
        let git = |a: &[&str]| finish(git_in(&repo, a)).unwrap();
        let write = |f: &str, t: &str| std::fs::write(dir.join(f), t).unwrap();
        git(&["init", "-q"]);
        for (k, v) in [("user.name", "t"), ("user.email", "t@x"), ("core.autocrlf", "false"), ("merge.autoStash", "true")] {
            git(&["config", k, v]);
        }
        write("a", "1\n");
        git(&["add", "a"]);
        git(&["commit", "-qm", "1"]);
        git(&["switch", "-qc", "s"]);
        write("b", "2\n");
        git(&["add", "b"]);
        git(&["commit", "-qm", "2"]);
        git(&["switch", "-q", "-"]);
        write("c", "3\n"); // 갈라진 경우: fast-forward 면 git 이 바로 다시 꺼냄
        git(&["add", "c"]);
        git(&["commit", "-qm", "3"]);
        write("a", "edited\n");
        run_git(&repo, &["merge", "--squash", "--ff", "s"].map(String::from)).unwrap();
        assert_eq!(std::fs::read_to_string(dir.join("a")).unwrap(), "edited\n");
        assert!(!dir.join(".git/MERGE_AUTOSTASH").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn effective_author_of_repo() {
        let dir = std::env::temp_dir().join(format!("ga_author_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(effective_author(&dir.to_string_lossy()), None); // 폴더가 없음
        std::fs::create_dir_all(&dir).unwrap();
        let repo = dir.to_string_lossy().into_owned();
        finish(git_in(&repo, ["init", "-q"])).unwrap();
        finish(git_in(&repo, ["config", "--local", "user.name", "Test One"])).unwrap();
        finish(git_in(&repo, ["config", "--local", "user.email", "one@example.com"])).unwrap();
        assert_eq!(effective_author(&repo), Some(["Test One".to_string(), "one@example.com".to_string()]));
        assert!(bad_identity("-x") && bad_identity("a\nb") && !bad_identity("Test One"));
        // 작성자 수정, 삭제: 저장소 값이 그 작성자일 때만 바뀜
        assert_eq!(retarget_local_author(&repo, ["Other", "other@example.com"], Some(["X", "x@example.com"])), Ok(false));
        assert_eq!(retarget_local_author(&repo, ["Test One", "one@example.com"], Some(["Test Two", "two@example.com"])), Ok(true));
        assert_eq!(config_get(&repo, &["--local"], "user.email"), "two@example.com");
        assert_eq!(retarget_local_author(&repo, ["Test Two", "two@example.com"], None), Ok(true));
        assert_eq!(config_get(&repo, &["--local"], "user.name"), "");
        // 이메일만 저장소에 둔 경우: 실제로 쓰이는 짝(이름은 전역 값)으로 찾아 둘 다 새 값으로 씀
        finish(git_in(&repo, ["config", "--local", "user.email", "part@example.com"])).unwrap();
        let eff = effective_author(&repo).unwrap();
        assert_eq!(retarget_local_author(&repo, [&eff[0], &eff[1]], Some(["Part", "p2@example.com"])), Ok(true));
        assert_eq!(effective_author(&repo).unwrap(), ["Part", "p2@example.com"]);
        assert_eq!(retarget_local_author(&repo, ["Part", "p2@example.com"], None), Ok(true));
        assert_eq!(retarget_local_author(&repo, ["", ""], Some(["X", "x@example.com"])), Ok(false)); // 저장소 값이 없는 저장소는 건드리지 않음
        // 같은 키가 둘 이상인 설정 파일도 바꿈
        let cfg = dir.join(".git/config");
        std::fs::write(&cfg, std::fs::read_to_string(&cfg).unwrap() + "[user]\n\tname = A\n\temail = a@x\n[user]\n\tname = B\n\temail = b@x\n").unwrap();
        assert_eq!(retarget_local_author(&repo, ["B", "b@x"], Some(["C", "c@x"])), Ok(true));
        assert_eq!(effective_author(&repo).unwrap(), ["C", "c@x"]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    #[cfg(windows)]
    fn decode_mixed_encodings() {
        assert_eq!(decode("한글 utf8\n".as_bytes()), "한글 utf8\n");
        // Latin-1 의 é(E9)로 끝나는 줄: 코드 페이지가 무엇이든 줄 수는 그대로여야 함
        assert_eq!(decode(b"+caf\xE9\r\n+next\n").matches('\n').count(), 2);
        assert!(decode(b"+caf\xE9\r\n+next\n").contains("\r\n+next\n"));
        // CP949 "한글" = C7 D1 B1 DB. 시스템 코드 페이지가 949 일 때만 의미 있는 검사
        unsafe extern "system" { fn GetACP() -> u32; }
        if unsafe { GetACP() } != 949 { return; }
        let mut mixed = b"-// ".to_vec();
        mixed.extend([0xC7, 0xD1, 0xB1, 0xDB, b'\n']);
        mixed.extend("+// 한글\n".as_bytes());
        assert_eq!(decode(&mixed), "-// 한글\n+// 한글\n");
    }

    #[test]
    fn stage_lines_with_real_git() {
        let dir = std::env::temp_dir().join(format!("ga_lines_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let d = dir.to_string_lossy().to_string();
        let git = |args: &[&str]| {
            let o = git_in(&d, args).output().unwrap();
            assert!(o.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&o.stderr));
            String::from_utf8(o.stdout).unwrap()
        };
        let nums = |skip: &[(u32, &str)]| (1..=20).map(|n| skip.iter().find(|s| s.0 == n).map(|s| s.1.to_string()).unwrap_or(n.to_string()) + "\n").collect::<String>();
        // 화면이 하는 일: diff 를 받아 고를 줄의 번호(첫 @@ 부터)와 전체 줄 수를 넘김
        let pick = |file: &str, staged: bool, want: &[&str]| {
            let out = if staged { git(&["diff", "--cached", "--", file]) } else { git(&["diff", "--", file]) };
            let body: Vec<&str> = out.lines().skip_while(|l| !l.starts_with("@@")).collect();
            let picked = want.iter().map(|w| body.iter().position(|l| l == w).unwrap()).collect();
            apply_lines(&d, file, staged, false, picked, body.len(), want.iter().map(|w| w.to_string()).collect()).unwrap();
        };
        git(&["init", "-q"]);
        git(&["config", "core.autocrlf", "false"]);
        std::fs::write(dir.join("f.txt"), nums(&[])).unwrap();
        std::fs::write(dir.join("d.txt"), "a\nb\nc\n").unwrap();
        git(&["add", "."]);
        git(&["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "c"]);
        // 두 구간이 생기게 2번 줄과 15번 줄을 바꿈
        std::fs::write(dir.join("f.txt"), nums(&[(2, "two"), (15, "fifteen")])).unwrap();
        // 둘째 구간만 stage
        pick("f.txt", false, &["-15", "+fifteen"]);
        assert_eq!(git(&["show", ":f.txt"]), nums(&[(15, "fifteen")]));
        // 첫 구간에서 추가 줄만 stage: 지우는 줄은 고르지 않았으니 2 가 남고 그 뒤에 two 가 붙음
        pick("f.txt", false, &["+two"]);
        assert_eq!(git(&["show", ":f.txt"]), nums(&[(2, "2\ntwo"), (15, "fifteen")]));
        // 그 줄만 다시 unstage (앞 구간이 한 줄 늘어난 상태에서 뒤 구간은 그대로)
        pick("f.txt", true, &["+two"]);
        assert_eq!(git(&["show", ":f.txt"]), nums(&[(15, "fifteen")]));
        // 이어진 줄이 함께 바뀐 곳에서 한 쌍만: 남은 줄과 차례가 바뀌지 않음 (stage, unstage, 두 쪽의 줄 수가 다를 때)
        std::fs::write(dir.join("r.txt"), "1\n2\n3\n").unwrap();
        git(&["add", "r.txt"]);
        std::fs::write(dir.join("r.txt"), "a\nb\nc\n").unwrap();
        pick("r.txt", false, &["-1", "+a"]);
        assert_eq!(git(&["show", ":r.txt"]), "a\n2\n3\n");
        pick("r.txt", false, &["+b"]);
        assert_eq!(git(&["show", ":r.txt"]), "a\n2\nb\n3\n");
        git(&["add", "r.txt"]);
        git(&["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "r"]);
        std::fs::write(dir.join("r.txt"), "x\ny\nz\nw\n").unwrap();
        pick("r.txt", false, &["-b", "+y"]);
        assert_eq!(git(&["show", ":r.txt"]), "a\ny\nc\n");
        git(&["add", "r.txt"]);
        pick("r.txt", true, &["-c", "+z"]);
        assert_eq!(git(&["show", ":r.txt"]), "x\ny\nc\nw\n");
        // 새 파일을 통째로 stage 한 뒤 한 줄만 unstage: 파일은 index 에 남고 그 줄만 빠짐
        std::fs::write(dir.join("n.txt"), "x\ny\nz\n").unwrap();
        git(&["add", "n.txt"]);
        pick("n.txt", true, &["+y"]);
        assert_eq!(git(&["show", ":n.txt"]), "x\nz\n");
        // 지운 파일에서 한 줄만 stage: 파일은 index 에 남고 그 줄만 빠짐. 나머지를 모두 고르면 파일 삭제가 stage 됨
        std::fs::remove_file(dir.join("d.txt")).unwrap();
        pick("d.txt", false, &["-b"]);
        assert_eq!(git(&["show", ":d.txt"]), "a\nc\n");
        pick("d.txt", false, &["-a", "-c"]);
        assert_eq!(git(&["ls-files", "d.txt"]), "");
        // textconv 가 있어도 index 에는 파일 그대로의 줄이 들어감 (화면의 diff 는 바뀐 글로 보이고, 고른 줄의 번호는 같음)
        std::fs::write(dir.join(".git/info/attributes"), "*.cfg diff=up\n").unwrap();
        git(&["config", "diff.up.textconv", "tr a-z A-Z <"]);
        std::fs::write(dir.join("t.cfg"), "a\nb\n").unwrap();
        git(&["add", "t.cfg"]);
        std::fs::write(dir.join("t.cfg"), "a\nc\n").unwrap();
        pick("t.cfg", false, &["-B", "+C"]);
        assert_eq!(git(&["show", ":t.cfg"]), "a\nc\n");
        // 그사이 바뀐 diff (줄 수가 다름), 그대로인 줄을 고른 요청은 거부
        assert!(apply_lines(&d, "f.txt", false, false, vec![1], 3, vec![String::new()]).is_err());
        let total = git(&["diff", "--", "f.txt"]).lines().skip_while(|l| !l.starts_with("@@")).count();
        assert!(apply_lines(&d, "f.txt", false, false, vec![1], total, vec![String::new()]).is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn window_fits_small_screens() {
        assert_eq!(fit_size(NORMAL_SIZE, 1.0, (1920, 1032)), (1280, 820)); // 넉넉하면 원하는 크기 그대로
        assert_eq!(fit_size(NORMAL_SIZE, 1.5, (1920, 1008)), (1920, 1008)); // 150% 노트북
        assert_eq!(fit_size(NORMAL_SIZE, 1.0, (1366, 720)), (1280, 720));
        assert_eq!(fit_size(SIMPLE_SIZE, 1.5, (1920, 1008)), (1440, 773));
    }

    #[test]
    fn resolve_markers_keeps_picked_side() {
        // 충돌 둘: 첫째는 diff3 방식(원본 구간 있음)과 CRLF, 둘째는 보통. 충돌 밖의 ======= 줄은 보통 글자
        let src = b"top\r\n<<<<<<< HEAD\r\nA1\r\n||||||| base\r\nO\r\n=======\r\nB1\r\nB2\r\n>>>>>>> side\r\ntitle\n=======\n<<<<<<< HEAD\nA2\n=======\n>>>>>>> side\nend";
        let r = |p: &[u8]| resolve_markers(src, p).map(|v| String::from_utf8(v).unwrap());
        assert_eq!(r(&[0, 0]).unwrap(), "top\r\nA1\r\ntitle\n=======\nA2\nend");
        assert_eq!(r(&[1, 1]).unwrap(), "top\r\nB1\r\nB2\r\ntitle\n=======\nend");
        assert_eq!(r(&[2, 0]).unwrap(), "top\r\nA1\r\nB1\r\nB2\r\ntitle\n=======\nA2\nend");
        // 개수가 다르거나, 모르는 값이거나, 충돌이 없거나, 닫히지 않은 충돌은 거부
        assert!(r(&[0]).is_err());
        assert!(r(&[0, 0, 0]).is_err());
        assert!(r(&[0, 3]).is_err());
        assert!(resolve_markers(b"plain\n", &[]).is_err());
        let bom = b"<<<<<<< a\n\xEF\xBB\xBFA\n=======\n\xEF\xBB\xBFB\n>>>>>>> b\nz\n"; // BOM 은 파일 맨 앞에만
        assert_eq!(resolve_markers(bom, &[2]).unwrap(), b"\xEF\xBB\xBFA\nB\nz\n");
        assert_eq!(resolve_markers(bom, &[1]).unwrap(), b"\xEF\xBB\xBFB\nz\n");
        assert!(resolve_markers(b"<<<<<<< HEAD\nA\n=======\nB\n", &[0]).is_err());
        assert!(resolve_markers(b"<<<<<<< HEAD\nTitle\n=======\n=======\nB\n>>>>>>> side\n", &[0]).is_err());
        // 바이트 그대로: UTF-8 이 아닌 글자(CP949 '한' = C7 D1)도 손대지 않음
        assert_eq!(resolve_markers(b"<<<<<<< a\n\xC7\xD1\n=======\nx\n>>>>>>> b\n", &[0]).unwrap(), b"\xC7\xD1\n");
    }

    #[test]
    fn resolve_conflict_keeps_missing_final_newline() {
        // 양쪽 다 끝 줄바꿈이 없는 파일의 마지막 줄 충돌: 고른 쪽과 바이트까지 같아야 함 (git 이 표시 줄 때문에 넣은 줄바꿈을 남기지 않음)
        let dir = std::env::temp_dir().join(format!("ga_eofc_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let d = dir.to_string_lossy().to_string();
        let git = |args: &[&str]| git_in(&d, args).output().unwrap().status.success();
        let commit = |text: &str| {
            std::fs::write(dir.join("f.txt"), text).unwrap();
            assert!(git(&["add", "f.txt"]) && git(&["commit", "-q", "-m", text]));
        };
        assert!(git(&["init", "-q", "-b", "main"]));
        for (k, v) in [("user.name", "t"), ("user.email", "t@t"), ("core.autocrlf", "false")] { assert!(git(&["config", k, v])); }
        commit("a\nbase");
        assert!(git(&["switch", "-q", "-c", "side"]));
        commit("a\nSIDE");
        assert!(git(&["switch", "-q", "main"]));
        commit("a\nMAIN");
        for (pick, want) in [(0u8, "a\nMAIN"), (1, "a\nSIDE"), (2, "a\nMAIN\nSIDE")] {
            assert!(!git(&["merge", "side"])); // 충돌로 멈춤
            tauri::async_runtime::block_on(resolve_conflict(d.clone(), "f.txt".into(), vec![pick])).unwrap();
            assert_eq!(std::fs::read_to_string(dir.join("f.txt")).unwrap(), want);
            assert!(git(&["merge", "--abort"]));
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn discard_lines_with_real_git() {
        let dir = std::env::temp_dir().join(format!("ga_drop_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let d = dir.to_string_lossy().to_string();
        let git = |args: &[&str]| {
            let o = git_in(&d, args).output().unwrap();
            assert!(o.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&o.stderr));
            String::from_utf8(o.stdout).unwrap()
        };
        let nums = |eol: &str, skip: &[(u32, &str)]| (1..=20).map(|n| skip.iter().find(|s| s.0 == n).map(|s| s.1.to_string()).unwrap_or(n.to_string()) + eol).collect::<String>();
        let drop = |file: &str, want: &[&str]| {
            let out = git(&["diff", "--", file]);
            let body: Vec<&str> = out.lines().skip_while(|l| !l.starts_with("@@")).collect();
            let picked = want.iter().map(|w| body.iter().position(|l| l == w).unwrap()).collect();
            apply_lines(&d, file, false, true, picked, body.len(), want.iter().map(|w| w.to_string()).collect()).unwrap();
        };
        let read = |file: &str| std::fs::read_to_string(dir.join(file)).unwrap();
        git(&["init", "-q"]);
        // Windows 의 흔한 설정: 저장소에는 LF, 작업 폴더에는 CRLF
        git(&["config", "core.autocrlf", "true"]);
        std::fs::write(dir.join("f.txt"), nums("\r\n", &[])).unwrap();
        git(&["add", "."]);
        git(&["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "c"]);
        std::fs::write(dir.join("f.txt"), nums("\r\n", &[(2, "two"), (15, "fifteen")])).unwrap();
        // 둘째 구간만 폐기: 15 가 돌아오고 첫 구간의 변경과 CRLF 는 그대로. index 는 손대지 않음
        drop("f.txt", &["-15", "+fifteen"]);
        assert_eq!(read("f.txt"), nums("\r\n", &[(2, "two")]));
        assert_eq!(git(&["diff", "--cached", "--name-only"]), "");
        // 첫 구간에서 추가 줄만 폐기: 지운 줄(2)은 지운 채로 남고 two 만 빠짐
        drop("f.txt", &["+two"]);
        assert_eq!(read("f.txt"), nums("\r\n", &[(2, "")]).replacen("\r\n\r\n", "\r\n", 1));
        // 남은 삭제 줄까지 폐기하면 변경이 없어짐
        drop("f.txt", &["-2"]);
        assert_eq!(git(&["status", "--porcelain"]), "");
        // 본 뒤에 줄 수는 그대로 내용만 바뀌면 거부하고 파일은 그대로
        std::fs::write(dir.join("f.txt"), nums("\r\n", &[(2, "two")])).unwrap();
        let total = git(&["diff", "--", "f.txt"]).lines().skip_while(|l| !l.starts_with("@@")).count();
        let at = git(&["diff", "--", "f.txt"]).lines().skip_while(|l| !l.starts_with("@@")).position(|l| l == "+two").unwrap();
        std::fs::write(dir.join("f.txt"), nums("\r\n", &[(2, "other")])).unwrap();
        assert!(apply_lines(&d, "f.txt", false, true, vec![at], total, vec!["+two".into()]).is_err());
        assert_eq!(read("f.txt"), nums("\r\n", &[(2, "other")]));
        git(&["checkout", "-q", "--", "f.txt"]);
        // 이어진 세 줄 가운데 둘째 줄의 변경만 폐기: 둘째 자리로 돌아옴
        std::fs::write(dir.join("f.txt"), nums("\r\n", &[(5, "a"), (6, "b"), (7, "c")])).unwrap();
        drop("f.txt", &["-6", "+b"]);
        assert_eq!(read("f.txt"), nums("\r\n", &[(5, "a"), (7, "c")]));
        // 지운 파일은 고른 줄만 든 파일로 되살아나고, 나머지 줄은 지운 채로 남음
        std::fs::remove_file(dir.join("f.txt")).unwrap();
        drop("f.txt", &["-2", "-15"]);
        assert_eq!(read("f.txt"), "2\r\n15\r\n");
        assert_eq!(git(&["diff", "--numstat"]).trim(), "0\t18\tf.txt");
        git(&["checkout", "-q", "--", "f.txt"]);
        // LF 로 저장한 파일의 변경을 모두 폐기: 파일이 CRLF 로 돌아와도 고친 파일로 남지 않음
        std::fs::write(dir.join("f.txt"), nums("\n", &[])).unwrap();
        git(&["add", "."]);
        std::fs::write(dir.join("f.txt"), nums("\n", &[(3, "three")])).unwrap();
        drop("f.txt", &["-3", "+three"]);
        assert_eq!(git(&["status", "--porcelain"]), "");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn stopped_merge_continues_without_editor() {
        let dir = std::env::temp_dir().join(format!("ga_op_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let d = dir.to_string_lossy().to_string();
        let git = |args: &[&str]| git_in(&d, args).output().unwrap().status.success();
        let write = |text: &str| std::fs::write(dir.join("f.txt"), text).unwrap();
        assert!(git(&["init", "-q", "-b", "main"]));
        for (k, v) in [("user.name", "t"), ("user.email", "t@t"), ("core.autocrlf", "false")] { assert!(git(&["config", k, v])); }
        write("base\n");
        assert!(git(&["add", "."]) && git(&["commit", "-q", "-m", "base"]));
        assert!(git(&["switch", "-q", "--create", "side"]));
        write("side\n");
        assert!(git(&["commit", "-q", "-am", "side"]) && git(&["switch", "-q", "main"]));
        write("main\n");
        assert!(git(&["commit", "-q", "-am", "main"]));
        let state = || op_state(&resolve_git_dir(&dir));
        assert_eq!(state(), "");
        // merge --squash: git 이 준비한 메시지를 읽고, 취소(reset --merge)하면 없어짐
        assert_eq!(squash_msg(d.clone()), "");
        assert!(!git(&["merge", "--squash", "side"]));
        assert!(squash_msg(d.clone()).starts_with("Squashed commit of the following:"));
        assert!(git(&["reset", "--merge"]));
        assert_eq!(squash_msg(d.clone()), "");
        // 폐기한 squash 의 메시지가 남아 있을 때 stash 를 꺼내다 난 충돌은 squash 의 것이 아님. 변경이 없으면 남은 메시지를 지움
        write("stashed\n");
        assert!(git(&["stash", "push", "-q"]));
        write("mine\n");
        assert!(git(&["commit", "-q", "-am", "mine"]));
        std::fs::write(dir.join(".git/SQUASH_MSG"), format!("Squashed commit of the following:\n\ncommit {}\n", finish(git_in(&d, ["rev-parse", "side"])).unwrap().trim())).unwrap();
        assert!(!git(&["stash", "pop"]));
        assert_eq!(squash_msg(d.clone()), "");
        assert!(git(&["reset", "-q", "--merge"]) && git(&["stash", "drop", "-q"]) && git(&["reset", "-q", "--hard", "HEAD~1"]));
        std::fs::write(dir.join(".git/SQUASH_MSG"), "x").unwrap();
        assert_eq!(squash_msg(d.clone()), "");
        assert!(!dir.join(".git/SQUASH_MSG").exists());
        assert!(!git(&["merge", "side"])); // 충돌로 멈춤
        assert_eq!(state(), "merge");
        write("both\n");
        assert!(git(&["add", "f.txt"]));
        assert!(git(&["merge", "--continue"])); // 편집기를 기다리지 않고 끝남
        assert_eq!(state(), "");
        // rebase 도 같은 식: 멈추면 rebase, --abort 뒤에는 없음
        assert!(!git(&["rebase", "HEAD~1", "side"]) || state() == "");
        if state() == "rebase" { assert!(git(&["rebase", "--abort"])); }
        assert_eq!(state(), "");
        // git am 은 rebase 와 같은 폴더를 쓰지만 rebase 로는 잇거나 그만둘 수 없음
        assert!(git(&["switch", "-q", "main"]) && git(&["format-patch", "-1", "-q", "-o", "p", "side"]));
        let patch = std::fs::read_dir(dir.join("p")).unwrap().next().unwrap().unwrap().path();
        assert!(!git(&["am", "-3", &patch.to_string_lossy()]));
        assert_eq!(state(), "am");
        let args = |a: &[&str]| a.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert!(validate(&args(&["am", "x.patch"])).is_err() && validate(&args(&["am", "--abort", "x"])).is_err());
        assert!(run_git(&d, &args(&["am", "--abort"])).is_ok());
        assert_eq!(state(), "");
        // 여러 개를 cherry-pick 하다 멈춘 것을 commit 으로 마쳐도 남은 것이 있음
        assert!(git(&["branch", "-f", "two", "side"]) && git(&["switch", "-q", "two"]));
        std::fs::write(dir.join("g.txt"), "g\n").unwrap();
        assert!(git(&["add", "g.txt"]) && git(&["commit", "-q", "-m", "g"]) && git(&["switch", "-q", "main"]));
        assert!(!git(&["cherry-pick", "two~1", "two"]));
        write("picked\n");
        assert!(git(&["commit", "-q", "-am", "picked"]));
        assert_eq!(state(), "cherry-pick");
        // 옛 인코딩(CP949)의 제목이 섞여 UTF-8 이 아니어도 알아봄
        let todo = dir.join(".git/sequencer/todo");
        let was = std::fs::read(&todo).unwrap();
        std::fs::write(&todo, [&was[..], &b"# \xb0\xa1\n"[..]].concat()).unwrap();
        assert_eq!(state(), "cherry-pick");
        std::fs::write(&todo, was).unwrap();
        assert!(git(&["cherry-pick", "--continue"]) && dir.join("g.txt").is_file());
        assert_eq!(state(), "");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn continue_keeps_message_lines_starting_with_hash() {
        let dir = std::env::temp_dir().join(format!("ga_hash_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let d = dir.to_string_lossy().to_string();
        let git = |args: &[&str]| run_git(&d, &args.iter().map(|s| s.to_string()).collect::<Vec<_>>());
        let ok = |args: &[&str]| git(args).unwrap();
        let write = |s: &str| std::fs::write(dir.join("f.txt"), s).unwrap();
        let commit = |s: &str, m: &str| { write(s); ok(&["add", "f.txt"]); ok(&["commit", "-q", "-m", m]); };
        ok(&["init", "-q", "-b", "main"]);
        for (k, v) in [("user.name", "me"), ("user.email", "me@x")] { finish(git_in(&d, ["config", k, v])).unwrap(); }
        commit("a\nb\nc\n", "base");
        ok(&["switch", "-q", "-c", "side"]);
        finish(git_in(&d, ["config", "user.name", "you"])).unwrap();
        commit("a\nS1\nc\n", "#1 first");
        commit("a\nS2\nc\n", "#2 second\n\n# note\nbody");
        commit("a\nS3\nc\n", "third");
        finish(git_in(&d, ["config", "user.name", "me"])).unwrap();
        let theirs: Vec<String> = ["side~2", "side~1", "side"].iter().map(|r| ok(&["log", "-1", "--format=%an|%ad|%B", r])).collect();
        ok(&["switch", "-q", "main"]);
        commit("a\nM\nc\n", "main");
        // cherry-pick 여러 개, rebase: 충돌을 풀 때마다 제목, 본문, 작성자, 날짜가 그대로
        for op in ["cherry-pick", "rebase"] {
            ok(&["switch", "-q", "-C", "work", if op == "rebase" { "side" } else { "main" }]);
            assert!(if op == "rebase" { git(&["rebase", "main"]) } else { git(&["cherry-pick", "main..side"]) }.is_err());
            for i in 0..3 {
                write(&format!("a\nR{i}\nc\n"));
                ok(&["add", "f.txt"]);
                let r = git(&[op, "--continue"]);
                assert_eq!(r.is_ok(), i == 2, "{op} {i} {r:?}");
                assert_eq!(ok(&["log", "-1", "--format=%an|%ad|%B"]), theirs[i], "{op} {i}");
            }
            assert_eq!(op_state(&dir.join(".git")), "");
        }
        // 해결한 결과가 지금과 같으면 rebase 는 그 commit 을 넘어감
        ok(&["switch", "-q", "-C", "work", "side~2"]);
        assert!(git(&["rebase", "main"]).is_err());
        write("a\nM\nc\n");
        ok(&["add", "f.txt"]);
        ok(&["rebase", "--continue"]);
        assert_eq!(ok(&["log", "-1", "--format=%s"]).trim(), "main");
        // git 이 붙인 안내만 떼고, 사용자가 쓴 줄은 남김. '#' 줄이 없으면 git 에 맡김
        let g = dir.join(".git");
        let msg = |s: &str| { std::fs::write(g.join("MERGE_MSG"), s).unwrap(); (keep_hash_lines(&g, false), std::fs::read_to_string(g.join("MERGE_MSG")).unwrap()) };
        let kept = |c: &str, s: &str| (Some(format!("core.commentChar={c}")), s.to_string());
        assert_eq!(msg("#1 a\n\n# Conflicts:\n#\tf.txt\n"), kept(";", "#1 a\n\n"));
        assert_eq!(msg("a\n;b\n\n; Conflicts:\n;\tf.txt\n"), kept("@", "a\n;b\n\n"));
        assert_eq!(msg("#1 a\n# Conflicts:\nmine\n"), kept(";", "#1 a\n# Conflicts:\nmine\n"));
        assert_eq!(msg("#1 a\n\n# ------------------------ >8 ------------------------\n# Do not\n#\n# Conflicts:\n#\tf\n"), kept(";", "#1 a\n\n"));
        assert_eq!(msg("Merge branch 'x'\n\n# Conflicts:\n#\tf.txt\n").0, None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn init_makes_a_repo_only_in_an_existing_folder() {
        let dir = std::env::temp_dir().join(format!("ga_init_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let d = dir.to_string_lossy().to_string();
        use tauri::async_runtime::block_on as run;
        assert_eq!(run(repo_root(d.clone())).unwrap_err(), format!("폴더가 없습니다: {d}"));
        assert!(run(git_init(d.clone())).is_err());
        std::fs::create_dir_all(&dir).unwrap();
        // 임시 폴더가 다른 저장소 안에 있지 않을 때만 "저장소가 아님"이 나옴
        if let Err(e) = run(repo_root(d.clone())) { assert_eq!(e, format!("git 저장소가 아닙니다: {d}")); }
        let root = run(git_init(d.clone())).unwrap();
        assert_eq!(run(repo_root(d.clone())).unwrap(), root);
        assert!(dir.join(".git").is_dir());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn remove_files_only_inside_repo() {
        let dir = std::env::temp_dir().join(format!("ga_rm_{}", std::process::id()));
        std::fs::create_dir_all(dir.join(".git")).unwrap();
        std::fs::create_dir_all(dir.join("sub")).unwrap();
        std::fs::write(dir.join("a.txt"), "a").unwrap();
        std::fs::write(dir.join(".git/config"), "c").unwrap();
        let d = dir.to_string_lossy().to_string();
        // 있는 파일은 지우고, 이미 없는 파일은 넘어감
        remove_files(&d, &["a.txt".into(), "gone.txt".into()]).unwrap();
        assert!(!dir.join("a.txt").exists());
        // 장치 이름의 파일도 지움
        std::fs::write(repo_file(&d, "nul").unwrap(), "x").unwrap();
        remove_files(&d, &["nul".into()]).unwrap();
        assert!(!std::fs::read_dir(&dir).unwrap().any(|e| e.unwrap().file_name() == "nul"));
        // .git 안, 저장소 밖, 폴더는 거부
        assert!(remove_files(&d, &[".git/config".into()]).is_err());
        assert!(remove_files(&d, &["../x".into()]).is_err());
        std::fs::write(dir.join("keep.txt"), "x").unwrap();
        assert!(remove_files(&d, &["keep.txt".into(), "sub".into()]).is_err());
        assert!(dir.join("keep.txt").exists()); // 지울 수 없는 것이 섞이면 하나도 지우지 않음
        assert!(dir.join(".git/config").exists() && dir.join("sub").exists());
        // 바로가기 폴더 너머의 파일은 거부
        std::fs::write(dir.join("sub/real.txt"), "x").unwrap();
        junction(&dir.join("junc"), &dir.join("sub"));
        assert_eq!(behind_links(&d, &["keep.txt".into(), "junc/real.txt".into(), "junc".into()]), ["junc/real.txt"]);
        assert!(remove_files(&d, &["keep.txt".into(), "junc/real.txt".into()]).is_err());
        assert!(dir.join("keep.txt").exists() && dir.join("sub/real.txt").exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    fn junction(link: &Path, target: &Path) {
        let native = |p: &Path| p.to_string_lossy().replace('/', "\\");
        assert!(Command::new("cmd").args(["/c", "mklink", "/J", &native(link), &native(target)]).output().unwrap().status.success());
    }

    #[test]
    fn worktree_remove_keeps_what_links_point_to() {
        let dir = std::env::temp_dir().join(format!("ga_wtl_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let (main, wt, shared) = (dir.join("main"), dir.join("wt"), dir.join("shared"));
        for p in [&main, &shared] { std::fs::create_dir_all(p).unwrap(); }
        std::fs::write(shared.join("real.txt"), "x").unwrap();
        let (m, w) = (main.to_string_lossy().to_string(), wt.to_string_lossy().to_string());
        let run = |args: &[&str]| run_git(&m, &args.iter().map(|a| a.to_string()).collect::<Vec<_>>());
        run(&["init", "-q"]).unwrap();
        std::fs::write(main.join(".gitignore"), "node_modules\n").unwrap();
        run(&["add", "."]).unwrap();
        run(&["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "c"]).unwrap();
        run(&["worktree", "add", "-q", "-b", "wt", &w]).unwrap();
        junction(&wt.join("node_modules"), &shared);
        // 변경이 있어 git 이 거부하면 링크는 제자리로 돌아옴
        std::fs::write(wt.join("new.txt"), "x").unwrap();
        assert!(run(&["worktree", "remove", &w]).unwrap_err().contains("--force"));
        assert!(wt.join("node_modules/real.txt").exists() && !dir.join("wt.links").exists());
        junction(&wt.join("dead"), &dir.join("none"));
        run(&["worktree", "remove", "--force", &w]).unwrap();
        assert!(!wt.exists() && !dir.join("wt.links").exists() && shared.join("real.txt").exists());
        // 저장소가 담은 링크는 그대로 두어 바뀐 파일로 보이지 않음 (링크를 만들 권한이 없는 PC 에서는 건너뜀)
        run(&["worktree", "add", "-q", &w, "wt"]).unwrap();
        if std::os::windows::fs::symlink_dir(&shared, wt.join("link")).is_ok() {
            let at = |args: &[&str]| run_git(&w, &args.iter().map(|a| a.to_string()).collect::<Vec<_>>()).unwrap();
            at(&["-c", "core.symlinks=true", "add", "link"]);
            at(&["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "l"]);
            junction(&wt.join("node_modules"), &shared);
        }
        run(&["worktree", "remove", &w]).unwrap();
        assert!(!wt.exists() && shared.join("real.txt").exists());
        // 다른 프로그램이 쥔 폴더라 다 지우지 못했어도 worktree 는 없어진 것: 남은 폴더에 링크를 되돌리지 않음
        run(&["worktree", "add", "-q", &w, "wt"]).unwrap();
        junction(&wt.join("node_modules"), &shared);
        let mut hold = Command::new("ping").args(["-n", "30", "127.0.0.1"]).current_dir(&wt).stdout(Stdio::null()).spawn().unwrap();
        let e = run(&["worktree", "remove", &w]).unwrap_err();
        let _ = hold.kill().and_then(|_| hold.wait());
        assert!(e.contains("failed to delete") && !wt.join("node_modules").exists() && !dir.join("wt.links").exists() && shared.join("real.txt").exists(), "{e}");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn classify_paths() {
        let w = Path::new("C:\\r");
        let g = w.join(".git");
        let c = |p: &str| classify(&g, w, &w.join(p));
        assert_eq!(c(".git/HEAD"), Some(Kind::Git));
        assert_eq!(c(".git/refs/heads/main"), Some(Kind::Git));
        assert_eq!(c(".git/index"), Some(Kind::Git));
        assert_eq!(c(".git/objects/ab/cd"), None);
        assert_eq!(c(".git/index.lock"), None);
        assert_eq!(c(".git"), None);
        assert_eq!(c(".git/logs/HEAD"), None);
        assert_eq!(classify(Path::new("C:\\m\\.git\\worktrees\\r"), w, &w.join(".git")), Some(Kind::Git));
        assert_eq!(c("src/a.ts"), Some(Kind::Worktree));
        assert_eq!(c("node_modules/x/y.js"), None);
        assert!(shared(Path::new("refs/heads/x")) && shared(Path::new("packed-refs")) && shared(Path::new("config")));
        assert!(shared(Path::new("HEAD")) && shared(Path::new("worktrees/a/HEAD")));
        assert!(!shared(Path::new("index")) && !shared(Path::new("logs/HEAD")) && !shared(Path::new("worktrees/a/index")) && !shared(Path::new("worktrees/a/logs/HEAD")) && !shared(Path::new("refs/heads/x.lock")));
        assert_eq!(c(".git/worktrees/a/HEAD"), Some(Kind::Git));
        assert_eq!(c(".git/worktrees/a/index"), None);
        assert_eq!(c(".git/worktrees/a/fsmonitor--daemon/cookies/1-1"), None);
        assert_eq!(c(".git/fsmonitor--daemon/cookies/123-1"), None); // git status 마다 생겼다 지워짐: 변경으로 보면 새로고침이 끝없이 돎
        assert_eq!(c(".git/sharedindex.0123abcd"), None); // core.splitIndex: index 를 읽을 때마다 건드림
        // reftable 저장소: ref 는 reftable/ 에, 다른 worktree 의 HEAD 는 worktrees/<이름>/reftable/ 에
        assert_eq!(c(".git/reftable/tables.list"), Some(Kind::Git));
        assert_eq!(c(".git/reftable/tables.list.lock"), None);
        assert_eq!(c(".git/worktrees/a/reftable/tables.list"), Some(Kind::Git));
        assert_eq!(c(".git/worktrees/a/reftable/tables.list.lock"), None);
        assert_eq!(c(".git/worktrees/a/reftable/0x1.ref"), None);
        assert!(shared(Path::new("reftable/tables.list")) && shared(Path::new("worktrees/a/reftable/tables.list")));
        assert!(!shared(Path::new("reftable/tables.list.lock")) && !shared(Path::new("worktrees/a/reftable/tables.list.lock")));
        // submodule 의 상대 gitdir: 작업 폴더 밖으로 정리됨
        assert_eq!(tidy(&Path::new("C:/r/sub").join("../.git/modules/sub")), Path::new("C:/r/.git/modules/sub"));
        assert!(!tidy(&Path::new("C:/r/sub").join("../.git/modules/sub")).starts_with("C:/r/sub"));
    }

    #[test]
    fn repairs_moved_worktree_not_a_copy() {
        let dir = std::env::temp_dir().join(format!("ga_moved_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let at = |n: &str| dir.join(n).to_string_lossy().into_owned();
        std::fs::create_dir_all(at("m")).unwrap();
        let g = |d: &str, a: &[&str]| finish(git_in(&at(d), a)).unwrap();
        g("m", &["init", "-q"]);
        g("m", &["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "a"]);
        g("m", &["worktree", "add", "-q", "--lock", &at("w"), "-b", "topic"]);
        let listed = |n: &str| g("m", &["worktree", "list", "--porcelain"]).contains(&format!("/{n}\n"));
        // 복사한 폴더: 원래 worktree 의 기록을 가로채지 않음
        std::fs::create_dir_all(at("copy")).unwrap();
        std::fs::copy(dir.join("w/.git"), dir.join("copy/.git")).unwrap();
        assert!(!repair_moved(at("copy")) && !repair_moved(at("w")) && !repair_moved(at("m")));
        assert!(listed("w") && !listed("copy"));
        std::fs::remove_dir_all(at("copy")).unwrap();
        // 옮긴 폴더: 잠긴 worktree 라도 이음
        std::fs::rename(at("w"), at("moved")).unwrap();
        assert!(repair_moved(at("moved")));
        assert!(listed("moved") && !listed("w"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn remote_clean_rebase_guards() {
        let v = |s: &str| validate(&s.split(' ').map(String::from).collect::<Vec<_>>());
        assert!(v("update-index --cacheinfo 160000,abc,sub").is_ok());
        assert!(v("update-index --cacheinfo 100644,abc,a.txt").is_err() && v("update-index --force-remove a.txt").is_err());
        assert!(v("switch --create feat HEAD").is_ok()); // 새 브랜치 만들기 (-c 는 막혀 있음)
        assert!(v("switch -c feat").is_err());
        assert!(v("log --follow -c --name-only -- a").is_ok() && v("show -c HEAD").is_err());
        assert!(v("rm --sparse --cached -- a.txt").is_ok() && v("rm --sparse -- a.txt").is_err() && v("add --sparse -- a.txt").is_ok());
        assert!(v("remote -v").is_ok());
        assert!(v("remote add up https://x/y.git").is_ok());
        assert!(v("remote set-url origin git@x:y.git").is_ok());
        assert!(v("remote remove up").is_ok());
        assert!(v("remote add up ext::sh").is_err());
        assert!(v("remote add -x https://x").is_err());
        assert!(v("remote rename a b").is_err());
        assert!(v("remote set-url --push origin https://x").is_err());
        assert!(v("clean -f -- a.txt b.txt").is_ok());
        assert_eq!(v("clean -fdx").unwrap_err(), "clean 은 `clean -f -- <파일>` 형태만 허용됩니다"); // 프런트 번역 키와 같은 문장
        assert_eq!(v("rm -- a.txt").unwrap_err(), "rm 은 `rm --cached -- <파일>` 형태만 허용됩니다");
        assert!(v("clean -f --").is_err());
        assert!(v("clean -f -x -- a").is_err());
        assert!(v("rebase main").is_ok());
        assert!(v("rebase --abort").is_ok());
        assert!(v("rebase -i main").is_err());
        assert!(v("rebase -ri main").is_err());
        assert!(v("rebase --interactive main").is_err());
        assert!(v("rebase -x ls main").is_err());
        assert!(v("worktree list --porcelain").is_ok());
        assert!(v("worktree add C:/w/x feat/x").is_ok());
        assert!(v("worktree remove --force C:/w/x").is_ok());
        assert!(v("worktree prune").is_ok());
        assert!(v("worktree add -f C:/w/x main").is_err());
        assert!(v("worktree add --detach C:/w/x").is_err());
        assert!(v("worktree move a b").is_err() && v("worktree repair").is_err());
        assert!(v("rm --cached -- a.txt").is_ok());
        assert!(v("rm -- a.txt").is_err());
        assert!(v("rm -r --cached -- dir").is_err());
        assert!(v("rm --cached --").is_err());
        // 줄여 쓴 긴 옵션(git 은 겹치지 않는 앞부분만으로 받음), 저장소 밖 파일을 쓰고 읽는 옵션
        for bad in [
            "rebase --exe=calc HEAD~1", "fetch --upload-pa=calc .", "pull --upload-pack=calc", "push --rece=calc", "push --exec=calc", "log --conf", "log --output=.git/config", "log --out=x",
            "log -m --output=x", "pull -- --upload-pack=calc .", "fetch -o -- --upload-pack=calc .", "push -o -- --receive-pack=calc . main:refs/heads/x", "merge --into-name -- -F x side", "commit --trailer -- -F x",
            "log --author -- --output=x", "diff -- C:/a C:/b", "diff ../a ../b", "diff -- /etc/a /etc/b", "commit -aSm --file=../x", "merge -Sm --file=../x side", "diff --no-index -- a b", "diff --no-ind a b", "commit -F C:/x", "commit -aF C:/x", "commit -Fm x", "tag -F x v1", "blame --contents x f", "commit --template=x", "add --pathspec-from-file=x",
        ] {
            assert!(v(bad).is_err(), "{bad}");
        }
        // 화면이 실제로 쓰는 옵션은 그대로 통과
        for good in [
            "check-ignore -v --no-index -- a", "merge --no-ff side", "log --format=%H --follow -- a", "checkout --theirs -- a", "switch --track origin/x", "rebase --continue", "restore --source=HEAD --staged --worktree -- a",
            "ls-files -o --exclude-standard --directory --no-empty-directory", "push origin --delete x", "pull --no-rebase --autostash", "log -g --date=unix -n 5 HEAD", "tag --sort=-v:refname", "branch --unset-upstream",
            "log --topo-order --source --all", "stash push -u -- a", "stash push -u -- -F.txt", "diff HEAD~1..HEAD -- src/a.txt", "diff --cached --numstat -z", "fetch --prune --tags", "commit --amend -m --exec", "stash push -m --output -u", "tag -a -m -F v1",
        ] {
            assert!(v(good).is_ok(), "{good}");
        }
        assert!(validate(&["commit", "-m", "- Fix: 목록으로 시작하는 메시지"].map(String::from)).is_ok());
    }

    #[test]
    fn git_dir_paths() {
        for p in [".git", ".git/HEAD", "./.git/HEAD", ".git./HEAD", ".GIT /config", "GIT~1/HEAD", "sub\\.git\\x"] {
            assert!(in_git_dir(p), "{p}");
        }
        for p in [".gitignore", ".github/a.yml", "src/a.git.txt", "git/x"] {
            assert!(!in_git_dir(p), "{p}");
        }
        assert!(remove_files("C:\\r", &["./.git/HEAD".into()]).is_err());
    }

    #[test]
    fn utf16_files_are_text() {
        let le: Vec<u8> = [0xff, 0xfe].into_iter().chain("IDS_OK \"확인\"\r\n".encode_utf16().flat_map(u16::to_le_bytes)).collect();
        let be: Vec<u8> = [0xfe, 0xff].into_iter().chain("가".encode_utf16().flat_map(u16::to_be_bytes)).collect();
        assert_eq!(decode(&le), "IDS_OK \"확인\"\r\n");
        assert_eq!(utf16(&be).unwrap(), "가");
        assert_eq!(utf16(b"\x89PNG"), None);
        // 바꾸지 못하면(여기서는 시험 실행 파일이 --utf16 을 모름) 처음 결과 그대로. 바이너리가 아니면 다시 시키지 않음
        let dir = std::env::temp_dir().join(format!("ga_u16_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let d = dir.to_string_lossy().to_string();
        finish(git_in(&d, ["init", "-q"])).unwrap();
        std::fs::write(dir.join("a.rc"), &le).unwrap();
        finish(git_in(&d, ["add", "a.rc"])).unwrap();
        let out = run_git(&d, &["diff", "--cached", "--", "a.rc"].map(String::from)).unwrap();
        assert!(out.starts_with("diff --git") && out.contains("Binary files /dev/null and b/a.rc differ"), "{out}");
        assert_eq!(utf16_again("diff", "+Binary files a differ\n".into(), Command::new("없는 실행 파일")), "+Binary files a differ\n");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn literal_paths_and_many_paths() {
        let dir = std::env::temp_dir().join(format!("ga_many_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("d")).unwrap();
        let d = dir.to_string_lossy().to_string();
        finish(git_in(&d, ["init", "-q"])).unwrap();
        for (k, v) in [("user.name", "t"), ("user.email", "t@t")] { finish(git_in(&d, ["config", k, v])).unwrap(); }
        let staged = || finish(git_in(&d, ["diff", "--cached", "--name-only"])).unwrap().lines().map(String::from).collect::<Vec<_>>();
        let run = |head: &[&str], paths: &[String]| run_git(&d, &head.iter().map(|s| s.to_string()).chain(["--".to_string()]).chain(paths.iter().cloned()).collect::<Vec<_>>()).unwrap();
        // 대괄호가 든 이름은 패턴이 아니라 그 파일 하나
        for f in ["r1.txt", "r[1].txt"] { std::fs::write(dir.join(f), "x\n").unwrap(); }
        run(&["add"], &["r[1].txt".to_string()]);
        assert_eq!(staged(), ["r[1].txt"]);
        run(&["rm", "--cached"], &["r[1].txt".to_string()]);
        assert!(run_git(&d, &["check-ignore", "-v", "--no-index", "--", "r1.txt"].map(String::from)).is_err()); // 무시되지 않는 파일: 실행은 되고 종료 코드 1 (출력 없음)
        assert_eq!(run_git(&d, &["check-ignore", "-v", "--no-index", "--", "r1.txt"].map(String::from)).unwrap_err().trim(), "");
        // 명령줄 한도를 넘는 수의 파일: stage, stage 해제, 삭제가 모두 됨
        let files: Vec<String> = (0..500).map(|i| format!("d/{i:04}_{}.txt", "x".repeat(40))).collect();
        for f in &files { std::fs::write(dir.join(f), "x\n").unwrap(); }
        run(&["add"], &files);
        assert_eq!(staged().len(), 500);
        run(&["rm", "--cached"], &files);
        assert_eq!(staged().len(), 0);
        run(&["clean", "-f"], &files);
        assert_eq!(std::fs::read_dir(dir.join("d")).map(|r| r.count()).unwrap_or(0), 0);
        assert!(dir.join("r1.txt").exists());
        // 경로 없는 stash push -u: 새 파일까지 넣고 작업 폴더를 비움 (글자 그대로 설정이 걸리면 새 파일이 남아 나중에 꺼낼 때 실패함)
        finish(git_in(&d, ["commit", "-q", "--allow-empty", "-m", "c"])).unwrap();
        run_git(&d, &["stash", "push", "-u"].map(String::from)).unwrap();
        assert_eq!(finish(git_in(&d, ["status", "--porcelain"])).unwrap(), "");
        run_git(&d, &["stash", "pop"].map(String::from)).unwrap();
        assert!(dir.join("r[1].txt").exists());
        // 명령줄 한도를 넘는 commit 메시지도 됨 (표준 입력으로 넘김)
        let long = "가나다 abc\n".repeat(4000);
        run_git(&d, &["add", "-A"].map(String::from)).unwrap();
        run_git(&d, &["commit", "-q", "-m".into(), &long].map(String::from)).unwrap();
        assert_eq!(finish(git_in(&d, ["log", "-1", "--format=%B"])).unwrap().trim_end(), long.trim_end());
        // 경로는 글자 그대로, :(top,icase) 를 붙인 것만 패턴으로 (히스토리 파일 검색)
        let log = |p: &str| run_git(&d, &["log", "--format=%s", "--", p].map(String::from)).unwrap();
        assert_eq!(log("*.txt"), "");
        assert_ne!(log(":(top,icase)*.TXT"), "");
        assert_ne!(log("r[1].txt"), "");
        // 코드 검색: 넘긴 commit 가운데 그 글자를 넣거나 뺀 것만. 넘기는 글과 출력이 모두 길어도 멈추지 않음
        let head = finish(git_in(&d, ["rev-parse", "HEAD"])).unwrap();
        let all = finish(git_in(&d, ["rev-list", "HEAD"])).unwrap();
        std::fs::write(dir.join("code.txt"), "needle\n").unwrap();
        run_git(&d, &["add", "code.txt"].map(String::from)).unwrap();
        run_git(&d, &["commit", "-q", "-m", "code"].map(String::from)).unwrap();
        let hits = |s: &str, of: &str| {
            let a = ["diff-tree", "--stdin", "--root", "-r", "-s", "--format=%H", s, "--"].into_iter().chain(of.lines()).map(String::from).collect::<Vec<_>>();
            validate(&a).and_then(|_| run_git(&d, &a)).unwrap()
        };
        let new = finish(git_in(&d, ["rev-parse", "HEAD"])).unwrap();
        assert_eq!(hits("-Sneedle", &format!("{new}{all}")), new);
        assert_eq!(hits("-Sneedle", &all), "");
        // merge: 충돌을 손으로 풀며 넣은 글자는 나오고, 합친 branch 에서 온 글자는 그 branch 의 commit 만 나옴
        let run = |s: &str| run_git(&d, &s.split(' ').map(String::from).collect::<Vec<_>>()).unwrap();
        let write = |s: &str| { std::fs::write(dir.join("code.txt"), s).unwrap(); run("add code.txt"); };
        let main = finish(git_in(&d, ["branch", "--show-current"])).unwrap();
        run("switch -q -c side"); write("needle\nside\n"); run("commit -q -m side");
        run(&format!("switch -q {}", main.trim())); write("needle\nmine\n"); run("commit -q -m mine");
        let _ = run_git(&d, &["merge", "-q", "side"].map(String::from));
        write("needle\nmine\nside\nbyhand\n"); run("commit -q -m merged");
        let three = finish(git_in(&d, ["log", "-3", "--format=%H"])).unwrap();
        let of = |s: &str| finish(git_in(&d, ["log", "-1", "--format=%s", hits(s, &three).trim()])).unwrap();
        assert_eq!((of("-Sbyhand"), of("-Sside")), ("merged\n".into(), "side\n".into()));
        // 글자는 UTF-16, 시스템 코드 페이지(CP949)로 적힌 파일에서도 찾음. 인코딩만 바꾼 commit 은 개수가 같아 나오지 않음
        let put = |bytes: &[u8]| {
            std::fs::write(dir.join("res.rc"), bytes).unwrap();
            run_git(&d, &["add", "res.rc"].map(String::from)).unwrap();
            run_git(&d, &["commit", "-q", "-m", "rc"].map(String::from)).unwrap();
            finish(git_in(&d, ["rev-parse", "HEAD"])).unwrap()
        };
        let wide = |s: &str| [0xff, 0xfe].into_iter().chain(s.encode_utf16().flat_map(u16::to_le_bytes)).collect::<Vec<u8>>();
        let (a, b) = (put(&wide("IDS_OK 확인")), put("IDS_OK 확인".as_bytes()));
        assert_eq!(hits("-SIDS_OK", &format!("{b}{a}{all}")), a);
        assert_eq!(hits("-S확인", &format!("{b}{a}{all}")), a);
        if let Some(cp949) = string_to_ansi("확인") {
            assert_eq!(ansi_to_string(&cp949), "확인");
            assert_eq!(put(&cp949), hits("-SIDS_OK", &finish(git_in(&d, ["rev-list", "-n1", "HEAD"])).unwrap()));
            assert_eq!(hits("-S확인", &finish(git_in(&d, ["rev-list", "-n1", "HEAD"])).unwrap()), "");
        }
        assert_eq!(feed(&mut git_in(&d, ["cat-file", "--batch-check"]), head.repeat(20000).as_bytes()).unwrap().lines().count(), 20000);
        // log.decorate=full 이어도 ref 이름은 짧게 나옴 (화면이 branch, tag 이름으로 읽음)
        finish(git_in(&d, ["config", "log.decorate", "full"])).unwrap();
        assert!(!finish(git_in(&d, ["log", "-1", "--format=%D"])).unwrap().contains("refs/"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn error_text_drops_terminal_codes() {
        assert_eq!(plain("\x1b[31m✖\x1b[39m eslint\r\n  \x1b[1;4ma.ts\x1b[0m\x1b[K\n"), "✖ eslint\n  a.ts\n");
        assert_eq!(plain("Receiving:  1%\rReceiving: 50%\rfatal: early EOF\n끝"), "fatal: early EOF\n끝");
        assert_eq!(plain("a[1] [x] 그대로"), "a[1] [x] 그대로");
    }

    #[test]
    fn long_path_lists_are_packed_by_length() {
        let p: Vec<String> = ["aa", "bb", "cccccccccccc", "d"].map(String::from).to_vec();
        assert_eq!(by_length(&p, 10).iter().map(|c| c.len()).collect::<Vec<_>>(), [2, 1, 1]);
        assert_eq!(by_length(&p, 1000).len(), 1);
    }

    #[test]
    fn huge_diff_is_cut_off() {
        let dir = std::env::temp_dir().join(format!("ga_max_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let d = dir.to_string_lossy().to_string();
        for a in [vec!["init", "-q"], vec!["config", "core.autocrlf", "false"]] { finish(git_in(&d, a)).unwrap(); }
        std::fs::write(dir.join("a.txt"), "x\n".repeat(200_000)).unwrap();
        finish(git_in(&d, ["add", "a.txt"])).unwrap();
        let diff = || git_in(&d, ["diff", "--cached"]);
        let full = finish(diff()).unwrap();
        assert_eq!(finish_max(diff(), 100_000).unwrap(), TOO_BIG); // 통로(64KB)보다 많이 남아 있어도 기다리지 않고 끝남
        assert_eq!(finish_max(diff(), full.len() as u64 - 1).unwrap(), TOO_BIG);
        assert_eq!(finish_max(diff(), full.len() as u64).unwrap(), full);
        assert!(finish_max(git_in(&d, ["show", "nope"]), 100).unwrap_err().contains("nope"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn push_with_upstream_still_tells_up_to_date() {
        let dir = std::env::temp_dir().join(format!("ga_push_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let d = dir.to_string_lossy().to_string();
        for a in [vec!["init", "-q"], vec!["init", "-q", "--bare", "far.git"], vec!["remote", "add", "o", "./far.git"], vec!["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "a"], vec!["branch", "-M", "b"]] { finish(git_in(&d, a)).unwrap(); }
        let push = || run_git(&d, &["push", "-u", "o", "b"].map(String::from)).unwrap();
        assert!(!push().contains("Everything up-to-date"));
        assert!(push().lines().any(|l| l == "Everything up-to-date")); // 추적을 걸었다는 말(stdout)에 가려지지 않음
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn stash_only_the_picked_files() {
        let dir = std::env::temp_dir().join(format!("ga_stash_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let d = dir.to_string_lossy().to_string();
        let git = |args: &[&str]| run_git(&d, &args.iter().map(|s| s.to_string()).collect::<Vec<_>>()).unwrap();
        let write = |f: &str, text: &str| std::fs::write(dir.join(f), text).unwrap();
        for a in [vec!["init", "-q"], vec!["config", "user.name", "t"], vec!["config", "user.email", "t@t"], vec!["config", "core.autocrlf", "false"]] { finish(git_in(&d, a)).unwrap(); }
        for f in ["other", "part", "gone", "old", "[p]"] { write(f, &format!("1 {f}\n")); }
        git(&["add", "-A"]);
        git(&["commit", "-q", "-m", "base"]);
        for f in ["other", "part", "[p]"] { write(f, "2\n"); }
        write("새 파일", "n\n");
        git(&["add", "-A"]);
        git(&["rm", "-q", "--cached", "--", "gone"]);
        std::fs::remove_file(dir.join("gone")).unwrap();
        std::fs::rename(dir.join("old"), dir.join("renamed")).unwrap();
        git(&["add", "-A"]);
        write("part", "3\n"); // stage 한 뒤 또 고침
        git(&["stash", "push", "-m", "--", "-u"]); // 메시지가 `--`
        assert_eq!(git(&["status", "--porcelain"]), "");
        assert!(git(&["stash", "list"]).trim_end().ends_with(": --"));
        git(&["stash", "pop", "--index"]);
        git(&["stash", "push", "-u", "--", "part", "gone", "old", "renamed", "[p]", "새 파일"]);
        assert_eq!(git(&["status", "--porcelain"]), "M  other\n");
        let names = finish(git_in(&d, ["stash", "show", "--include-untracked", "--no-renames", "--name-only"])).unwrap();
        assert!(!names.contains("other") && ["part", "gone", "old", "renamed", "[p]", "새 파일"].iter().all(|f| names.contains(f)), "{names}");
        git(&["stash", "pop"]);
        assert_eq!(std::fs::read_to_string(dir.join("part")).unwrap(), "3\n");
        assert!(!dir.join("gone").exists() && !dir.join("old").exists() && dir.join("renamed").exists());
        // 한꺼번에 부른 stage 도 index.lock 에 걸리지 않고 모두 됨
        git(&["reset", "-q", "--", "."]);
        for i in 0..12 { write(&format!("n{i}"), "x\n"); }
        std::thread::scope(|s| {
            let jobs: Vec<_> = (0..12).map(|i| { let d = &d; s.spawn(move || run_git(d, &["add".into(), "--".into(), format!("n{i}")])) }).collect();
            for j in jobs { j.join().unwrap().unwrap(); }
        });
        assert_eq!(finish(git_in(&d, ["diff", "--cached", "--name-only"])).unwrap().lines().filter(|l| l.starts_with('n')).count(), 12);
        // 다른 git 이 잠깐 잡은 index.lock 은 풀리기를 기다림
        write(".git/index.lock", "");
        std::thread::scope(|s| {
            s.spawn(|| { std::thread::sleep(Duration::from_millis(300)); std::fs::remove_file(dir.join(".git/index.lock")).unwrap(); });
            run_git(&d, &["reset".into(), "-q".into()]).unwrap();
        });
        // autocrlf 인데 LF 로 저장한 파일: stash 한 뒤 고친 파일로 남지 않아 다시 꺼낼 수 있음
        git(&["add", "-A"]);
        git(&["-c", "core.safecrlf=false", "commit", "-q", "-m", "all"]);
        git(&["config", "core.autocrlf", "true"]);
        write("part", "4\n");
        git(&["stash", "push", "-u", "--", "part"]);
        assert_eq!(git(&["status", "--porcelain"]), "");
        git(&["stash", "pop"]);
        assert_eq!(git(&["diff", "--name-only"]), "part\n");
        // 대소문자만 바꾼 이름 변경을 stash 해도 파일이 남음
        #[cfg(windows)]
        {
            write("Case.txt", "c\n");
            git(&["add", "-A"]);
            git(&["commit", "-q", "-m", "case"]);
            finish(git_in(&d, ["mv", "Case.txt", "case.txt"])).unwrap();
            git(&["stash", "push", "-u", "--", "case.txt", "Case.txt"]);
            assert_eq!(git(&["status", "--porcelain"]), "");
            assert!(dir.join("Case.txt").exists());
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn pick_lines_at_missing_final_newline() {
        let dir = std::env::temp_dir().join(format!("ga_eol_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let d = dir.to_string_lossy().to_string();
        let git = |args: &[&str]| {
            let o = git_in(&d, args).output().unwrap();
            assert!(o.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&o.stderr));
            String::from_utf8(o.stdout).unwrap()
        };
        let write = |text: &str| std::fs::write(dir.join("f.txt"), text).unwrap();
        let pick = |staged: bool, want: &str| {
            let out = git(if staged { &["diff", "--cached", "--", "f.txt"] } else { &["diff", "--", "f.txt"] });
            let body: Vec<&str> = out.lines().skip_while(|l| !l.starts_with("@@")).collect();
            apply_lines(&d, "f.txt", staged, false, vec![body.iter().position(|l| *l == want).unwrap()], body.len(), vec![want.to_string()]).unwrap();
        };
        git(&["init", "-q"]);
        git(&["config", "core.autocrlf", "false"]);
        // 출력 형식을 바꾸는 사용자 설정이 있어도 됨 (호출마다 고정)
        for (k, v) in [("color.ui", "always"), ("color.diff", "always"), ("diff.noprefix", "true"), ("log.showSignature", "true"), ("diff.external", "echo EXT"), ("i18n.commitEncoding", "cp949"), ("diff.srcPrefix", ""), ("diff.dstPrefix", "y/z/"), ("log.diffMerges", "dense-combined"), ("revert.reference", "true")] { git(&["config", k, v]); }
        // index 의 마지막 줄 b 에 줄바꿈이 없음: 그 뒤의 c 만 stage 하면 b 에 줄바꿈이 붙고 c 가 따로 들어감 (bc 로 이어 붙지 않음)
        write("a\nb");
        git(&["add", "f.txt"]);
        write("a\nb\nc\nd");
        pick(false, "+c");
        assert_eq!(git(&["show", ":f.txt"]), "a\nb\nc\n");
        // 마지막 줄을 old 에서 new 로 바꾸고 new 만 stage: old 아래에 new 가 들어감
        write("a\nold");
        git(&["add", "f.txt"]);
        git(&["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "c"]);
        assert!(!git(&["cat-file", "-p", "HEAD"]).contains("encoding "));
        write("a\nnew");
        pick(false, "+new");
        assert_eq!(git(&["show", ":f.txt"]), "a\nold\nnew");
        // 같은 변경을 모두 stage 한 뒤 old 를 지운 것만 stage 해제: 역시 old 아래에 new
        git(&["add", "f.txt"]);
        pick(true, "-old");
        assert_eq!(git(&["show", ":f.txt"]), "a\nold\nnew");
        // merge commit 의 파일 목록: log.diffMerges 가 combined 여도 첫 부모와 견줌
        git(&["reset", "-q", "--hard"]);
        git(&["switch", "-q", "-c", "side"]);
        std::fs::write(dir.join("s.txt"), "s\n").unwrap();
        git(&["add", "s.txt"]);
        git(&["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "s"]);
        git(&["switch", "-q", "-"]);
        git(&["-c", "user.name=t", "-c", "user.email=t@t", "merge", "-q", "--no-ff", "-m", "m", "side"]);
        assert_eq!(git(&["show", "-m", "--first-parent", "--name-only", "--format=", "HEAD"]), "s.txt\n");
        git(&["-c", "user.name=t", "-c", "user.email=t@t", "revert", "--no-edit", "HEAD^2"]);
        assert_eq!(git(&["log", "-1", "--format=%s"]), "Revert \"s\"\n");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn repo_file_and_gitignore() {
        assert!(repo_file("C:\\r", "src/a.txt").is_ok());
        assert!(repo_file("C:\\r", "../x").is_err());
        assert!(repo_file("C:\\r", "a/..\\x").is_err());
        assert!(repo_file("C:\\r", "app/[...slug]/a..b.tsx").is_ok()); // 이름 안의 .. 은 상위 경로가 아님
        assert!(repo_file("C:\\r", "C:\\x").is_err());
        assert!(repo_file("C:\\r", "/x").is_err());
        assert!(repo_file("C:\\r", "C:x").is_err()); // 드라이브 상대 경로
        assert!(repo_file("C:\\r", "a.txt:s").is_err());
        for (rel, want) in [("nul", "\\\\?\\C:\\r\\nul"), ("a/AUX.txt", "\\\\?\\C:\\r\\a\\AUX.txt"), ("com1", "\\\\?\\C:\\r\\com1")] { assert_eq!(repo_file("C:/r", rel).unwrap().to_string_lossy(), want); }
        for rel in ["null", "com", "com10", "console.log", "a/nul_x"] { assert!(!repo_file("C:/r", rel).unwrap().to_string_lossy().starts_with("\\\\?")); }
        assert_eq!(verbatim(Path::new("//srv/share/r/nul")).to_string_lossy(), "\\\\?\\UNC\\srv\\share\\r\\nul");
        let dir = std::env::temp_dir().join(format!("ga_ignore_{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let d = dir.to_string_lossy().to_string();
        std::fs::write(dir.join(".gitignore"), "a.log").unwrap(); // 끝 줄바꿈 없음
        add_gitignore(d.clone(), "*.rej".into()).unwrap();
        add_gitignore(d.clone(), "*.rej".into()).unwrap(); // 중복은 그대로
        assert_eq!(std::fs::read_to_string(dir.join(".gitignore")).unwrap(), "a.log\n*.rej\n");
        assert!(add_gitignore(d.clone(), "a\nb".into()).is_err());
        assert!(add_gitignore(d.clone(), " ".into()).is_err());
        assert!(add_gitignore(d.clone(), "../x".into()).is_err());
        add_gitignore(d.clone(), "a..b.txt".into()).unwrap(); // 이름 안의 .. 은 경로 조각이 아님
        // 편집 창 저장: CRLF 와 BOM 은 원래 파일 그대로, 바깥에서 바뀐 파일은 덮어쓰지 않음
        let file = dir.join(".gitignore");
        let g = ".gitignore".to_string();
        std::fs::write(&file, "\u{feff}a.log\r\nb.log\r\n").unwrap();
        assert_eq!(read_gitignore(d.clone(), g.clone()).unwrap(), "a.log\nb.log\n");
        write_gitignore(d.clone(), g.clone(), "a.log\nb.log\n".into(), "a.log\nc.log".into()).unwrap();
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "\u{feff}a.log\r\nc.log\r\n");
        assert!(write_gitignore(d.clone(), g.clone(), "옛 내용\n".into(), "x\n".into()).is_err());
        add_gitignore(d.clone(), "d.log".into()).unwrap();
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "\u{feff}a.log\r\nc.log\r\nd.log\r\n");
        // UTF-8 이 아닌 파일(CP949 "한글")은 읽기, 쓰기, 추가 모두 거부하고 내용은 그대로
        std::fs::write(&file, [b'#', 0xC7, 0xD1, 0xB1, 0xDB, b'\n']).unwrap();
        assert!(read_gitignore(d.clone(), g.clone()).is_err());
        assert!(write_gitignore(d.clone(), g.clone(), "".into(), "x\n".into()).is_err());
        assert!(add_gitignore(d.clone(), "e.log".into()).is_err());
        assert_eq!(std::fs::read(&file).unwrap(), [b'#', 0xC7, 0xD1, 0xB1, 0xDB, b'\n']);
        // 파일이 없으면 빈 글로 열리고 저장하면 새로 만듦
        std::fs::remove_file(&file).unwrap();
        assert_eq!(read_gitignore(d.clone(), g.clone()).unwrap(), "");
        write_gitignore(d.clone(), g.clone(), "".into(), "*.tmp".into()).unwrap();
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "*.tmp\n");
        // 고칠 수 있는 파일: .gitignore 들과 .git/info/exclude 만
        assert!(ignore_file(&d, "sub/.gitignore").is_ok());
        assert!(ignore_file(&d, "src/main.rs").is_err());
        assert!(ignore_file(&d, ".git/config").is_err());
        assert!(ignore_file(&d, ".git/.gitignore").is_err());
        assert!(ignore_file(&d, "../.gitignore").is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn ignore_hits_by_line() {
        let dir = std::env::temp_dir().join(format!("ga_hits_{}", std::process::id()));
        std::fs::create_dir_all(dir.join("build")).unwrap();
        let d = dir.to_string_lossy().to_string();
        let run = |args: &[&str]| assert!(git_in(&d, args).output().unwrap().status.success(), "{args:?}");
        run(&["init", "-q"]);
        for (f, text) in [("a.log", ""), ("kept.log", ""), ("build/x.o", ""), ("src.txt", ""), (".gitignore", "# 주석\n*.log\n/build/\n*.never\n")] {
            std::fs::write(dir.join(f), text).unwrap();
        }
        run(&["add", "-f", "kept.log"]); // 추적 중인데 패턴에 걸리는 파일
        let mut hits = tauri::async_runtime::block_on(ignore_hits(d.clone())).unwrap();
        hits.sort();
        let want = [(".gitignore", 2, "a.log"), (".gitignore", 2, "kept.log"), (".gitignore", 3, "build/")];
        assert_eq!(hits, want.map(|(f, n, p)| (f.to_string(), n, p.to_string())));
        // 나만 무시: .git/info/exclude 를 읽고 씀
        let ex = ".git/info/exclude".to_string();
        let base = read_gitignore(d.clone(), ex.clone()).unwrap();
        write_gitignore(d.clone(), ex.clone(), base.clone(), format!("{base}src.txt\n")).unwrap();
        let hits = tauri::async_runtime::block_on(ignore_hits(d.clone())).unwrap();
        assert!(hits.iter().any(|h| h.0 == ".git/info/exclude" && h.2 == "src.txt"), "{hits:?}");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn commit_does_not_wait_for_a_hooks_background_process() {
        let dir = std::env::temp_dir().join(format!("ga_hook_bg_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let d = dir.to_string_lossy().to_string();
        for a in [vec!["init", "-q"], vec!["config", "user.name", "t"], vec!["config", "user.email", "t@t"], vec!["config", "commit.gpgsign", "false"], vec!["config", "core.hooksPath", ".git/hooks"]] { finish(git_in(&d, a)).unwrap(); }
        std::fs::write(dir.join(".git/hooks/pre-commit"), "#!/bin/sh\nsleep 20 &\necho hi\n").unwrap();
        let from = std::time::Instant::now();
        run_git(&d, &["commit", "--allow-empty", "-m", "x"].map(String::from)).unwrap();
        assert!(from.elapsed() < Duration::from_secs(10), "{:?}", from.elapsed());
        let _ = std::fs::remove_dir_all(&dir); // 남은 sleep 이 폴더를 쥐고 있으면 지워지지 않을 수 있음
    }

    #[test]
    fn git_does_not_inherit_the_repo_location() {
        let mut cmd = git_in("x", ["status"]);
        let removed = |c: &Command, k: &str| c.get_envs().any(|(n, v)| n == k && v.is_none());
        assert!(["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_PREFIX"].iter().all(|k| removed(&cmd, k)));
        assert!(["GIT_GLOB_PATHSPECS", "GIT_DIFF_OPTS", "GIT_REDIRECT_STDERR"].iter().all(|k| removed(&cmd, k)));
        assert!(cmd.get_envs().any(|(n, v)| n == "LANGUAGE" && v.is_some_and(|v| v == "en")));
        cmd.env("GIT_INDEX_FILE", "tmp"); // 임시 index 를 쓰는 호출은 뒤에 정한 값이 남음
        assert!(cmd.get_envs().any(|(n, v)| n == "GIT_INDEX_FILE" && v.is_some_and(|v| v == "tmp")));
    }

    #[test]
    #[cfg(windows)]
    fn switch_tells_files_it_could_not_replace() {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = std::env::temp_dir().join(format!("ga_held_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let d = dir.to_string_lossy().to_string();
        let git = |args: &[&str]| run_git(&d, &args.iter().map(|s| s.to_string()).collect::<Vec<_>>()).unwrap();
        for a in [vec!["init", "-q"], vec!["config", "user.name", "t"], vec!["config", "user.email", "t@t"], vec!["config", "commit.gpgsign", "false"]] { finish(git_in(&d, a)).unwrap(); }
        std::fs::write(dir.join("b.txt"), "1\n").unwrap();
        git(&["add", "-A"]);
        git(&["commit", "-q", "-m", "1"]);
        git(&["switch", "-q", "-c", "other"]);
        std::fs::write(dir.join("b.txt"), "2\n").unwrap();
        git(&["commit", "-q", "-a", "-m", "2"]);
        let held = std::fs::OpenOptions::new().read(true).share_mode(1).open(dir.join("b.txt")).unwrap(); // 읽기 공유만
        let out = git(&["switch", "-q", "-"]);
        drop(held);
        assert!(out.contains("unable to unlink old 'b.txt'"), "{out}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn failed_post_checkout_hook_is_not_a_failure() {
        let dir = std::env::temp_dir().join(format!("ga_hook_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("r")).unwrap();
        let d = dir.join("r").to_string_lossy().to_string();
        let git = |args: &[&str]| run_git(&d, &args.iter().map(|s| s.to_string()).collect::<Vec<_>>());
        for a in [vec!["init", "-q", "-b", "main"], vec!["config", "user.name", "t"], vec!["config", "user.email", "t@t"], vec!["config", "commit.gpgsign", "false"]] { finish(git_in(&d, a)).unwrap(); }
        let file = dir.join("r/a.txt");
        for (branch, text) in [("main", "1\n"), ("other", "2\n")] {
            if branch != "main" { git(&["switch", "-q", "--create", branch]).unwrap(); }
            std::fs::write(&file, text).unwrap();
            git(&["add", "-A"]).unwrap();
            git(&["commit", "-q", "-m", branch]).unwrap();
        }
        // hook 이 부른 git 의 오류와 hook 이 쓴 "error:" 도 git 의 실패로 보지 않음
        std::fs::write(dir.join("r/.git/hooks/post-checkout"), "#!/bin/sh\ngit rev-parse --verify nothing\necho 'error: no lfs' >&2\nexit 1\n").unwrap();
        let told = |r: Result<String, String>| assert!(r.as_ref().is_ok_and(|o| o.contains("post-checkout hook:") && o.contains("no lfs")), "{r:?}");
        told(git(&["switch", "main"]));
        assert_eq!(std::fs::read_to_string(&file).unwrap().trim(), "1");
        std::fs::write(&file, "mine\n").unwrap();
        assert!(git(&["switch", "other"]).unwrap_err().contains("would be overwritten")); // git 이 거부한 것은 그대로 실패
        told(git(&["restore", "--", "a.txt"]));
        assert!(git(&["restore", "--", "gone.txt"]).is_err());
        told(git(&["worktree", "add", &dir.join("w").to_string_lossy(), "other"]));
        assert!(git(&["worktree", "add", &dir.join("w2").to_string_lossy(), "other"]).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn line_counts_never_download_missing_contents() {
        let dir = std::env::temp_dir().join(format!("ga_lazy_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("r")).unwrap();
        let (r, c) = (dir.join("r").to_string_lossy().to_string(), dir.join("c").to_string_lossy().to_string());
        let sizes = |d: &str| run_git(d, &["log", "--no-walk", "--format=@%H", "--numstat", "-M", "-m", "--first-parent", "HEAD", "--"].map(String::from));
        for a in [vec!["init", "-q", "-b", "main"], vec!["config", "user.name", "t"], vec!["config", "user.email", "t@t"], vec!["config", "commit.gpgsign", "false"], vec!["config", "uploadpack.allowFilter", "true"]] { finish(git_in(&r, a)).unwrap(); }
        std::fs::write(dir.join("r/a.txt"), "1
2
").unwrap();
        finish(git_in(&r, ["add", "-A"])).unwrap();
        finish(git_in(&r, ["commit", "-q", "-m", "a"])).unwrap();
        assert!(sizes(&r).unwrap().contains("2	0	a.txt"));
        let url = format!("file:///{}", r.replace('\\', "/"));
        finish(git_in(&dir.to_string_lossy(), ["clone", "-q", "--filter=blob:none", "--no-checkout", url.as_str(), "c"])).unwrap();
        assert!(sizes(&c).is_err());
        let blob = finish(git_in(&r, ["rev-parse", "HEAD:a.txt"])).unwrap();
        let mut has = git_in(&c, ["cat-file", "-e", blob.trim()]);
        has.env("GIT_NO_LAZY_FETCH", "1");
        assert!(finish(has).is_err()); // 받지 않았음
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn image_signature() {
        assert!(is_image(b"GIF89a\x01\x00"));
        assert!(is_image(b"GIF87a"));
        assert!(is_image(b"\x89PNG\r\n\x1a\n\x00"));
        assert!(is_image(b"\xFF\xD8\xFF\xE0"));
        assert!(is_image(b"RIFF\x10\x00\x00\x00WEBPVP8 "));
        assert!(!is_image(b"RIFF\x10\x00\x00\x00WAVEfmt ")); // RIFF 이지만 소리 파일
        assert!(!is_image(b"\x89PNG\r\n")); // 서명이 잘린 것
        assert!(!is_image(b"GIF"));
        assert!(!is_image(b"<svg xmlns"));
    }

    #[test]
    fn clone_url_validation() {
        assert!(validate_clone_url("https://github.com/a/b.git").is_ok());
        assert!(validate_clone_url("git@github.com:a/b.git").is_ok());
        assert!(validate_clone_url("-uhack").is_err());
        assert!(validate_clone_url("ext::sh -c x").is_err());
        assert!(validate_clone_url("FD::3").is_err());
        assert!(validate_clone_url("  ").is_err());
        // 저장소를 열거나 만들 폴더는 상대 경로를 받지 않음
        assert!(full_path("..").is_err() && full_path("C:repo").is_err() && full_path("C:\\repo").is_ok());
    }
}
