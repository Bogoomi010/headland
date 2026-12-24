//! 로그인으로 SSH 공개 키 등록 (GitHub, gitlab.com). 브라우저에서 코드를 승인받는 방식(OAuth device flow)이라 비밀번호를 받지 않음.
//! 토큰은 키 등록 한 번에 쓰고 버림: 저장하지 않고 화면 쪽으로도 넘기지 않음
use serde_json::Value;
use std::time::Duration;

struct Provider {
    name: &'static str,
    /// 서비스에 등록한 Headland 앱의 ID (비밀 아님). 비어 있으면 그 서비스는 로그인 등록을 보이지 않음
    client_id: &'static str,
    code_url: &'static str,
    token_url: &'static str,
    keys_url: &'static str,
    /// 키 등록이 되는 가장 좁은 권한 (GitLab 은 키만 쓰는 권한이 없어 api)
    scope: &'static str,
}

static GITHUB: Provider = Provider {
    name: "GitHub",
    client_id: "",
    code_url: "https://github.com/login/device/code",
    token_url: "https://github.com/login/oauth/access_token",
    keys_url: "https://api.github.com/user/keys",
    scope: "write:public_key",
};

static GITLAB: Provider = Provider {
    name: "GitLab",
    client_id: "",
    code_url: "https://gitlab.com/oauth/authorize_device",
    token_url: "https://gitlab.com/oauth/token",
    keys_url: "https://gitlab.com/api/v4/user/keys",
    scope: "api",
};

/// 서버 이름 → 서비스 (ssh.github.com, altssh.gitlab.com 같은 하위 이름 포함). 설치형 서버는 앱 ID 가 서버마다 달라 없음
fn find(host: &str) -> Option<&'static Provider> {
    let on = |d: &str| host == d || host.ends_with(&format!(".{d}"));
    if on("github.com") {
        Some(&GITHUB)
    } else if on("gitlab.com") {
        Some(&GITLAB)
    } else {
        None
    }
}

fn provider(host: &str) -> Result<&'static Provider, String> {
    find(host).filter(|p| !p.client_id.is_empty()).ok_or_else(|| "로그인 등록을 지원하지 않는 서버입니다".into())
}

#[derive(serde::Serialize)]
pub struct LoginCode {
    device_code: String, // 승인 확인에 쓰는 값 (화면에 보이지 않음)
    user_code: String,   // 사용자가 승인 페이지에 입력하는 코드
    uri: String,         // 승인 페이지
    interval: u64,       // 확인 간격(초)
}

/// 이 서버가 로그인 등록이 되면 서비스 이름 (등록 창이 버튼을 보일지 정함)
#[tauri::command]
pub fn key_login_name(host: String) -> Option<&'static str> {
    provider(&host).ok().map(|p| p.name)
}

/// 로그인 시작: 사용자가 승인 페이지에 입력할 코드를 받음
#[tauri::command]
pub async fn key_login_start(host: String) -> Result<LoginCode, String> {
    let p = provider(&host)?;
    let v = form_post(p.code_url, &[("client_id", p.client_id), ("scope", p.scope)]).await?;
    let s = |k: &str| v[k].as_str().map(str::to_string);
    match (s("device_code"), s("user_code"), s("verification_uri")) {
        (Some(device_code), Some(user_code), Some(uri)) => Ok(LoginCode { device_code, user_code, uri, interval: v["interval"].as_u64().unwrap_or(5) }),
        _ => Err(format!("로그인 시작 실패: {msg}", msg = oauth_msg(&v))),
    }
}

/// 승인됐는지 한 번 확인. 승인됐으면 그 자리에서 키를 등록. 반환: "pending"(아직) | "slow"(간격을 늘려 다시) | "done"(등록 끝)
#[tauri::command]
pub async fn key_login_poll(host: String, device_code: String, key: String) -> Result<&'static str, String> {
    let p = provider(&host)?;
    let v = form_post(p.token_url, &[("client_id", p.client_id), ("device_code", &device_code), ("grant_type", "urn:ietf:params:oauth:grant-type:device_code")]).await?;
    let token = match token_or_wait(&v)? {
        Ok(token) => token,
        Err(wait) => return Ok(wait),
    };
    // 키 이름: 공개 키의 설명 칸(보통 사용자@PC), 없으면 Headland
    let title = key.split_whitespace().nth(2).unwrap_or("Headland");
    let res = client()?.post(p.keys_url).bearer_auth(&token).header("Accept", "application/json").json(&serde_json::json!({ "title": title, "key": key })).send().await.map_err(net)?;
    let status = res.status();
    if status.is_success() {
        return Ok("done");
    }
    Err(key_err(status.as_u16(), &res.json().await.unwrap_or_default()))
}

/// 토큰 응답 → 토큰, 또는 기다리라는 뜻("pending" | "slow"), 또는 끝난 오류
fn token_or_wait(v: &Value) -> Result<Result<String, &'static str>, String> {
    if let Some(token) = v["access_token"].as_str() {
        return Ok(Ok(token.to_string()));
    }
    match v["error"].as_str() {
        Some("authorization_pending") => Ok(Err("pending")),
        Some("slow_down") => Ok(Err("slow")),
        Some("access_denied") => Err("로그인을 승인하지 않았습니다".into()),
        Some("expired_token") => Err("코드가 만료되었습니다. 다시 시작하세요".into()),
        _ => Err(format!("로그인 실패: {msg}", msg = oauth_msg(v))),
    }
}

/// 서버가 준 오류 설명 (없으면 응답 그대로)
fn oauth_msg(v: &Value) -> String {
    v["error_description"].as_str().or(v["error"].as_str()).map(str::to_string).unwrap_or_else(|| v.to_string())
}

/// 키 등록 실패 문장. 이미 등록된 키는 두 서비스의 응답이 달라 따로 알아봄
fn key_err(status: u16, body: &Value) -> String {
    let text = body.to_string();
    if text.contains("already in use") || text.contains("already been taken") {
        return "이미 서버에 등록된 키입니다".into();
    }
    format!("키 등록 실패 ({status}): {msg}", msg = body["message"].as_str().map(str::to_string).unwrap_or(text))
}

fn client() -> Result<reqwest::Client, String> {
    // 업데이터와 같은 TLS 준비. 업데이트 확인보다 먼저 불릴 수 있어 여기서도 함
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    reqwest::Client::builder().user_agent("Headland").timeout(Duration::from_secs(20)).build().map_err(net)
}

fn net(e: reqwest::Error) -> String {
    format!("서버에 연결하지 못했습니다: {e}")
}

/// 폼으로 보내고 JSON 으로 받음 (두 서비스의 로그인 주소가 공통으로 받는 형식)
async fn form_post(url: &str, fields: &[(&str, &str)]) -> Result<Value, String> {
    let body = fields.iter().map(|(k, v)| format!("{k}={}", enc(v))).collect::<Vec<_>>().join("&");
    let res = client()?.post(url).header("Accept", "application/json").header("Content-Type", "application/x-www-form-urlencoded").body(body).send().await.map_err(net)?;
    let status = res.status().as_u16();
    serde_json::from_str(&res.text().await.map_err(net)?).map_err(|_| format!("서버 응답을 읽지 못했습니다 ({status})"))
}

/// 폼 값 인코딩: 영문, 숫자, -_.~ 만 그대로
fn enc(s: &str) -> String {
    s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn hosts() {
        assert_eq!(find("github.com").unwrap().name, "GitHub");
        assert_eq!(find("ssh.github.com").unwrap().name, "GitHub");
        assert_eq!(find("altssh.gitlab.com").unwrap().name, "GitLab");
        assert!(find("notgithub.com").is_none());
        assert!(find("gitlab.example.com").is_none()); // 설치형 서버
    }

    #[test]
    fn token_states() {
        assert_eq!(token_or_wait(&json!({ "access_token": "t" })), Ok(Ok("t".into())));
        assert_eq!(token_or_wait(&json!({ "error": "authorization_pending" })), Ok(Err("pending")));
        assert_eq!(token_or_wait(&json!({ "error": "slow_down" })), Ok(Err("slow")));
        assert!(token_or_wait(&json!({ "error": "access_denied" })).is_err());
        assert!(token_or_wait(&json!({ "error": "expired_token" })).is_err());
        assert_eq!(token_or_wait(&json!({ "error": "x", "error_description": "why" })), Err("로그인 실패: why".into()));
    }

    #[test]
    fn key_errors() {
        let github = json!({ "message": "Validation Failed", "errors": [{ "field": "key", "message": "key is already in use" }] });
        let gitlab = json!({ "message": { "fingerprint": ["has already been taken"] } });
        assert_eq!(key_err(422, &github), "이미 서버에 등록된 키입니다");
        assert_eq!(key_err(400, &gitlab), "이미 서버에 등록된 키입니다");
        assert_eq!(key_err(401, &json!({ "message": "Bad credentials" })), "키 등록 실패 (401): Bad credentials");
    }

    #[test]
    fn form_encoding() {
        assert_eq!(enc("write:public_key"), "write%3Apublic_key");
        assert_eq!(enc("a b&c=d"), "a%20b%26c%3Dd");
    }
}
