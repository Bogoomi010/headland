//! SSH 키 등록 도우미: 이 PC 의 공개 키 목록, 새 키 만들기, 서버의 키 등록 페이지 열기.
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[derive(serde::Serialize)]
pub struct SshKey {
    name: String,   // 파일 이름 (id_ed25519.pub)
    public: String, // 공개 키 한 줄 (서버에 붙여넣는 내용)
}

/// 홈 폴더의 .ssh (ssh 가 키를 찾는 곳). Windows 의 git 은 HOME, HOMEDRIVE + HOMEPATH(있는 폴더일 때), USERPROFILE 순서로 홈을 정하고 함께 들어 있는 ssh 도 그것을 따름:
/// 회사 PC 처럼 홈이 네트워크 드라이브로 정해져 있으면 USERPROFILE 에 만든 키를 찾지 못함
fn ssh_dir() -> Result<PathBuf, String> {
    let var = |k| std::env::var_os(k).filter(|v| !v.is_empty());
    let drive = || { let mut d = var("HOMEDRIVE")?; d.push(var("HOMEPATH")?); Some(d).filter(|d| Path::new(d).is_dir()) };
    let home = var("HOME").or_else(drive).or_else(|| var("USERPROFILE")).ok_or("사용자 폴더를 찾지 못했습니다")?;
    Ok(PathBuf::from(home).join(".ssh"))
}

/// 이 PC 의 공개 키(~/.ssh/*.pub). 폴더가 없으면 빈 목록. 서버에 등록하는 것이 아닌 SSH 인증서(이름-cert.pub)는 뺌
#[tauri::command]
pub async fn ssh_keys() -> Result<Vec<SshKey>, String> {
    super::blocking(|| Ok(list(&ssh_dir()?))).await
}

fn list(dir: &Path) -> Vec<SshKey> {
    let Ok(dir) = std::fs::read_dir(dir) else { return Vec::new() };
    let mut keys: Vec<SshKey> = dir
        .flatten()
        .filter(|e| { let n = e.file_name().to_string_lossy().into_owned(); n.ends_with(".pub") && !n.ends_with("-cert.pub") })
        .filter_map(|e| {
            let public = std::fs::read_to_string(e.path()).ok()?.trim().to_string();
            (!public.is_empty()).then(|| SshKey { name: e.file_name().to_string_lossy().into_owned(), public })
        })
        .collect();
    keys.sort_by(|a, b| a.name.cmp(&b.name));
    keys
}

/// 새 키 만들기: ssh 가 따로 설정 없이 찾는 이름(~/.ssh/id_ed25519)으로만. 이미 있으면 덮어쓰지 않음
#[tauri::command]
pub async fn ssh_keygen(passphrase: String) -> Result<(), String> {
    super::blocking(move || keygen(&ssh_dir()?, &passphrase)).await
}

fn keygen(dir: &Path, passphrase: &str) -> Result<(), String> {
    let key = dir.join("id_ed25519");
    if key.exists() || dir.join("id_ed25519.pub").exists() {
        return Err("이미 id_ed25519 키가 있습니다".into());
    }
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let run = |exe: PathBuf| {
        let mut cmd = Command::new(exe);
        // ponytail: passphrase 를 인자(-N)로 넘김. 실행되는 잠깐 동안 같은 사용자의 다른 프로그램이 볼 수 있음. 막으려면 askpass 통로로 넘기기
        cmd.args(["-q", "-t", "ed25519", "-f"]).arg(&key).arg("-N").arg(passphrase).stdin(Stdio::null());
        #[cfg(windows)]
        cmd.creation_flags(0x08000000);
        cmd.output()
    };
    // Windows 에 들어 있는 ssh-keygen, 없으면 Git for Windows 것(<git>/usr/bin)
    let out = match run("ssh-keygen".into()) {
        Ok(o) => o,
        Err(_) => {
            let mut git = super::git_command();
            git.arg("--exec-path");
            let exec = super::finish(git)?; // <git>/mingw64/libexec/git-core
            let root = Path::new(exec.trim()).ancestors().nth(3).ok_or("ssh-keygen 을 찾지 못했습니다")?.to_path_buf();
            run(root.join("usr").join("bin").join("ssh-keygen.exe")).map_err(|e| format!("ssh-keygen 실행 실패: {e}"))?
        }
    };
    if out.status.success() {
        Ok(())
    } else {
        Err(super::decode(&out.stderr).trim().to_string())
    }
}

/// 서버의 키 등록 페이지를 기본 브라우저로 열기 (https 주소만)
#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://") || url.chars().any(|c| c.is_whitespace() || c == '"') {
        return Err(format!("열 수 없는 주소: {url}"));
    }
    // explorer.exe 에 넘기면 이미 떠 있는 탐색기가 대신 열어서 브라우저가 다른 창 뒤에 뜸. 우리가 띄운 프로세스가 직접 열어야 앞으로 나옴
    Command::new("rundll32.exe").arg("url.dll,FileProtocolHandler").arg(&url).spawn().map_err(|e| format!("브라우저 실행 실패: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keygen_then_list() {
        let dir = std::env::temp_dir().join(format!("ga_sshkey_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        assert!(list(&dir).is_empty()); // 폴더가 없어도 빈 목록
        keygen(&dir, "pw").unwrap();
        std::fs::write(dir.join("id_ed25519-cert.pub"), "ssh-ed25519-cert-v01@openssh.com AAAA").unwrap();
        let keys = list(&dir);
        assert_eq!(keys.len(), 1);
        assert_eq!(keys[0].name, "id_ed25519.pub");
        assert!(keys[0].public.starts_with("ssh-ed25519 "));
        assert!(std::fs::read_to_string(dir.join("id_ed25519")).unwrap().contains("PRIVATE KEY"));
        assert!(keygen(&dir, "").is_err()); // 이미 있으면 덮어쓰지 않음
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn open_url_https_only() {
        assert!(open_url("http://example.com".into()).is_err());
        assert!(open_url("file:///C:/x".into()).is_err());
        assert!(open_url("https://a.b/ c".into()).is_err());
    }
}
