//! 오래 갈라져 사는 branch 여러 개를 다루는 명령: 같은 변경이 든 commit 찾기, 두 branch 의 차이 세기, commit 을 다른 branch 에 옮기기.
//! cherry-pick 으로 옮긴 commit 은 해시가 달라 `branch --contains` 로는 찾지 못하므로, 변경 내용(patch-id)으로 견줌.
use super::{blocking, decode, finish, git_in, literal};
use std::collections::{HashMap, HashSet};
use std::io::Write;
use std::process::Stdio;

fn out<S: AsRef<std::ffi::OsStr>>(repo: &str, args: impl IntoIterator<Item = S>) -> Result<String, String> {
    finish(git_in(repo, args))
}

/// 이름(branch, 해시)을 commit 해시로. 옵션으로 읽힐 이름은 거부.
fn oid(repo: &str, rev: &str) -> Result<String, String> {
    let miss = || format!("commit 을 찾지 못했습니다: {rev}");
    if rev.is_empty() || rev.starts_with('-') {
        return Err(miss());
    }
    Ok(out(repo, ["rev-parse", "--verify", "--quiet", &format!("{rev}^{{commit}}")]).map_err(|_| miss())?.trim().to_string())
}

/// `git log -p <revs> | git patch-id --stable` : commit 해시 → 변경 내용의 지문.
/// -U0: 앞뒤 줄(context)을 빼고 바뀐 줄만 견줌. branch 마다 주변 줄이 달라도 같은 수정이면 같은 지문이 됨 (context 를 넣으면 고객사별로 주변이 조금만 달라도 다른 변경으로 나옴).
/// --full-index: 바이너리 파일은 내용 대신 blob 해시로 견줌 (없으면 같은 파일의 서로 다른 바이너리 변경이 같은 지문이 됨).
/// path 를 주면 그 파일을 건드린 commit 만 보되(--full-diff) 지문은 commit 전체의 변경으로 계산.
/// 변경이 없는 commit 과 merge commit 은 결과에 없음.
fn patch_ids(repo: &str, revs: &[&str], path: Option<&str>) -> Result<HashMap<String, String>, String> {
    let run = |e: std::io::Error| format!("git 실행 실패: {e}");
    let mut args = vec!["log", "--no-merges", "--full-index", "-U0", "-p", "--format=commit %H"];
    if path.is_some() {
        args.push("--full-diff");
    }
    args.extend(revs);
    let mut log = git_in(repo, &args);
    if let Some(p) = path {
        literal(&mut log).arg("--").arg(p);
    }
    let mut log = log.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(run)?;
    let pipe = log.stdout.take().ok_or("git 실행 실패: stdout")?;
    let ids = git_in(repo, ["patch-id", "--stable"]).stdin(pipe).stderr(Stdio::null()).output().map_err(run)?;
    let _ = log.wait();
    Ok(decode(&ids.stdout).lines().filter_map(|l| l.split_once(' ')).map(|(p, c)| (c.trim().to_string(), p.to_string())).collect())
}

#[derive(serde::Serialize, Debug, PartialEq)]
pub struct Hit {
    hash: String,
    subject: String,
    time: i64,
    /// true = 변경 내용이 같음. false = 같은 commit 을 옮긴 흔적(작성 시각, 작성자, 제목이 같거나 `cherry picked from commit` 줄)은 있지만 내용이 다름 (충돌을 풀며 고친 경우)
    same: bool,
}

/// `(cherry picked from commit <해시>)` 줄(cherry-pick -x)이 가리키는 해시들.
fn picked_from(body: &str) -> Vec<&str> {
    body.lines().filter_map(|l| l.trim().strip_prefix("(cherry picked from commit ")?.strip_suffix(')')).filter(|h| h.len() >= 7 && h.bytes().all(|b| b.is_ascii_hexdigit())).collect()
}

/// 이 commit 과 같은 변경을 담은 다른 commit 들 (모든 로컬, 원격 branch 에서). merge commit 과 변경이 없는 commit 은 빈 목록.
// ponytail: 후보를 이 commit 이 건드린 첫 파일의 기록으로 좁힘 (같은 변경이면 그 파일도 건드렸을 것). 파일 이름이 바뀐 branch 로 옮긴 변경은 못 찾음
fn same_change_in(repo: &str, hash: &str) -> Result<Vec<Hit>, String> {
    let h = oid(repo, hash)?;
    if out(repo, ["rev-list", "--parents", "-n", "1", &h])?.split_whitespace().count() > 2 {
        return Ok(vec![]);
    }
    let files = out(repo, ["diff-tree", "--no-commit-id", "--name-only", "-r", "-z", "--root", &h])?;
    let Some(file) = files.split('\0').find(|f| !f.is_empty()) else {
        return Ok(vec![]);
    };
    let ids = patch_ids(repo, &["--branches", "--remotes", &h], Some(file))?;
    let mine = ids.get(&h);
    let mut found: Vec<(String, bool)> = ids.iter().filter(|(c, p)| **c != h && Some(*p) == mine).map(|(c, _)| (c.clone(), true)).collect();

    // 옮긴 흔적: 작성 시각, 작성자, 제목이 모두 같은 commit (cherry-pick, rebase 는 작성 정보를 그대로 둠) 또는 -x 가 남긴 줄
    let meta = out(repo, ["log", "-1", "--format=%at%x1f%ae%x1f%s%x1f%B", &h])?;
    let m: Vec<&str> = meta.splitn(4, '\x1f').collect();
    let (key, body) = (m[..m.len().min(3)].join("\x1f"), m.get(3).copied().unwrap_or(""));
    let subject = m.get(2).copied().unwrap_or("");
    let mut args = vec!["log".to_string(), "--branches".into(), "--remotes".into(), "--no-merges".into(), "-F".into(), format!("--grep={h}"), "--format=%H%x1f%at%x1f%ae%x1f%s%x1f%B%x1e".into()];
    if !subject.is_empty() {
        args.push(format!("--grep={subject}"));
    }
    let mut moved: Vec<String> = picked_from(body).into_iter().filter_map(|x| oid(repo, x).ok()).collect();
    for rec in out(repo, &args)?.split('\x1e') {
        let p: Vec<&str> = rec.trim_start_matches(['\n', '\r']).splitn(5, '\x1f').collect();
        if p.len() == 5 && (p[1..4].join("\x1f") == key || picked_from(p[4]).iter().any(|x| h.starts_with(x))) {
            moved.push(p[0].to_string());
        }
    }
    for c in moved {
        if c != h && !found.iter().any(|(f, _)| *f == c) {
            found.push((c, false));
        }
    }
    if found.is_empty() {
        return Ok(vec![]);
    }
    let mut show = vec!["show".to_string(), "-s".into(), "--format=%H%x1f%ct%x1f%s".into()];
    show.extend(found.iter().map(|(c, _)| c.clone()));
    let info: HashMap<String, (i64, String)> = out(repo, &show)?.lines().filter_map(|l| { let mut p = l.splitn(3, '\x1f'); Some((p.next()?.to_string(), (p.next()?.parse().ok()?, p.next()?.to_string()))) }).collect();
    let mut hits: Vec<Hit> = found.into_iter().map(|(c, same)| { let (time, subject) = info.get(&c).cloned().unwrap_or_default(); Hit { hash: c, subject, time, same } }).collect();
    hits.sort_by(|a, b| b.same.cmp(&a.same).then(b.time.cmp(&a.time)));
    Ok(hits)
}

#[tauri::command]
pub async fn same_change(repo: String, hash: String) -> Result<Vec<Hit>, String> {
    blocking(move || same_change_in(&repo, &hash)).await
}

#[derive(serde::Serialize, Debug, PartialEq)]
pub struct Gap {
    /// other 에만 있는 commit 수, base 에만 있는 commit 수
    ahead: usize,
    behind: usize,
    /// 그중 반대쪽에 같은 변경이 없는 commit 수 (merge commit 제외). 양쪽 commit 이 너무 많으면 세지 않음
    ahead_new: Option<usize>,
    behind_new: Option<usize>,
    /// 갈라진 commit 의 시각. 공통 조상이 없으면 None
    fork: Option<i64>,
}

// ponytail: 양쪽에만 있는 commit 이 이 수를 넘으면 변경 내용 비교를 건너뜀 (commit 마다 diff 를 계산함). 필요해지면 지문을 저장소별로 캐시할 것
const GAP_MAX: usize = 3000;

fn gap_in(repo: &str, base: &str, other: &str) -> Result<Gap, String> {
    // 줄마다 부르므로 프로세스를 아낌: 해시로 바꾸지 않고 옵션으로 읽힐 이름만 거름
    let (a, b) = (base, other);
    if [a, b].iter().any(|r| r.is_empty() || r.starts_with('-') || r.contains("..")) {
        return Err(format!("commit 을 찾지 못했습니다: {a} {b}"));
    }
    let range = format!("{a}...{b}");
    let lr = out(repo, ["rev-list", "--left-right", &range])?;
    let (left, right): (Vec<&str>, Vec<&str>) = lr.lines().partition(|l| l.starts_with('<'));
    let fork = out(repo, ["merge-base", a, b]).ok().and_then(|m| out(repo, ["log", "-1", "--format=%ct", m.trim()]).ok()).and_then(|t| t.trim().parse().ok());
    let mut gap = Gap { ahead: right.len(), behind: left.len(), ahead_new: None, behind_new: None, fork };
    if left.len() + right.len() <= GAP_MAX {
        let ids = patch_ids(repo, &[&range], None)?;
        let side = |cs: &[&str]| -> Vec<&String> { cs.iter().filter_map(|c| ids.get(&c[1..])).collect() };
        let (lp, rp) = (side(&left), side(&right));
        let (ls, rs): (HashSet<_>, HashSet<_>) = (lp.iter().collect(), rp.iter().collect());
        gap.ahead_new = Some(rp.iter().filter(|p| !ls.contains(p)).count());
        gap.behind_new = Some(lp.iter().filter(|p| !rs.contains(p)).count());
    }
    Ok(gap)
}

/// 두 branch(또는 commit)의 차이: 한쪽에만 있는 commit 수, 그중 반대쪽에 같은 변경이 없는 수, 갈라진 때.
#[tauri::command]
pub async fn branch_gap(repo: String, base: String, other: String) -> Result<Gap, String> {
    blocking(move || gap_in(&repo, &base, &other)).await
}

#[derive(serde::Serialize, Debug, PartialEq)]
pub struct Port {
    /// clean = 충돌 없이 옮길 수 있음(옮김). conflict = 충돌. empty = 그 변경이 이미 들어 있음. dirty = 그 branch 를 checkout 한 worktree 에 commit 하지 않은 변경이 있어 옮기지 않음
    state: &'static str,
    /// 충돌하는 파일
    files: Vec<String>,
    /// 옮겨서 생긴 commit
    new: Option<String>,
}

/// commit 하나를 로컬 branch 여러 개에 옮김 (cherry-pick). apply = false 면 옮기지 않고 결과만 알아봄. 결과는 branches 와 같은 순서 (없는 branch 는 Err 글).
/// 작업 폴더를 쓰지 않고 git 안에서 합침(`merge-tree --write-tree`): 그 branch 를 checkout 하지 않아도 되고, 충돌하면 아무것도 바뀌지 않음.
/// branch 는 옮기기 전의 commit 을 확인한 뒤에만 옮김(update-ref 의 옛 값): 그사이 다른 commit 이 올라갔으면 실패.
/// 그 branch 를 checkout 한 worktree 가 있으면 branch 만 옮길 수 없으므로(파일과 어긋남) 그 worktree 에서 cherry-pick 을 실행. commit 하지 않은 변경이 있으면 하지 않음.
/// 함께 쓰는 값은 한 번만 구하고, branch 마다 merge-tree 와 commit-tree 만 띄움 (네 개씩 함께). branch 는 끝에 한 번에 옮기고(update-ref --stdin), worktree 의 cherry-pick 은 차례로.
// ponytail: commit hook 은 돌지 않고(작업 폴더가 없음), 서명은 commit.gpgsign 이 켜져 있을 때만. 메시지는 UTF-8 로 다시 씀
fn plan_in(repo: &str, hash: &str, branches: &[String], apply: bool) -> Result<Vec<Result<Port, String>>, String> {
    let h = oid(repo, hash)?;
    if out(repo, ["rev-list", "--parents", "-n", "1", &h])?.split_whitespace().count() != 2 {
        return Err("merge commit 과 첫 commit 은 옮길 수 없습니다".into());
    }
    let parent = oid(repo, &format!("{h}^"))?;
    let run = |e: std::io::Error| format!("git 실행 실패: {e}");
    let refs = out(repo, ["for-each-ref", "--format=%(refname:lstrip=2)%09%(objectname)%09%(tree)", "refs/heads"])?;
    let tips: HashMap<&str, (&str, &str)> = refs.lines().filter_map(|l| { let mut p = l.trim_end().splitn(3, '\t'); Some((p.next()?, (p.next()?, p.next()?))) }).collect();
    // branch → 그 branch 를 checkout 한 worktree
    let list = out(repo, ["worktree", "list", "--porcelain"])?;
    let held: HashMap<&str, &str> = list.split("\n\n").filter_map(|b| Some((b.lines().find_map(|l| l.trim_end().strip_prefix("branch refs/heads/"))?, b.lines().find_map(|l| l.strip_prefix("worktree "))?.trim_end()))).collect();
    let who = out(repo, ["log", "-1", "--date=raw", "--format=%an%x1f%ae%x1f%ad%x1f%s", &h])?;
    let w: Vec<&str> = who.trim_end_matches(['\n', '\r']).splitn(4, '\x1f').collect();
    if w.len() < 4 {
        return Err("commit 정보를 읽지 못했습니다".into());
    }
    let mut msg = git_in(repo, ["log", "-1", "--format=%B", &h]).output().map_err(run)?.stdout;
    while msg.last().is_some_and(|b| *b == b'\n' || *b == b'\r') {
        msg.pop();
    }
    msg.push(b'\n');
    // 메시지는 파일로 넘김: 여러 스레드가 함께 띄운 git 끼리 stdin 파이프를 물려받아, stdin 으로 주면 서로 끝나기를 기다림 (Windows)
    let note = std::env::temp_dir().join(format!("bonsai_msg_{}_{h}", std::process::id()));
    if apply {
        std::fs::write(&note, &msg).map_err(run)?;
    }
    let sign = apply && out(repo, ["config", "--bool", "commit.gpgsign"]).is_ok_and(|v| v.trim() == "true");
    // 합쳐 보고, 옮길 것이면 commit 까지 만듦 (아직 어느 branch 에도 없는 객체). worktree 가 잡은 branch 는 뒤에서 cherry-pick
    let one = |b: &String| -> Result<(Port, Option<String>), String> {
        let (old, old_tree) = tips.get(b.as_str()).ok_or_else(|| format!("commit 을 찾지 못했습니다: {b}"))?;
        let (port, tree) = merged(repo, &h, &parent, old, old_tree)?;
        if !apply || port.state != "clean" || held.contains_key(b.as_str()) {
            return Ok((port, None));
        }
        let mut cmd = git_in(repo, ["commit-tree", &tree, "-p", old]);
        if sign {
            cmd.arg("-S");
        }
        let c = cmd.arg("-F").arg(&note).env("GIT_AUTHOR_NAME", w[0]).env("GIT_AUTHOR_EMAIL", w[1]).env("GIT_AUTHOR_DATE", w[2]).stdin(Stdio::null()).output().map_err(run)?;
        if !c.status.success() {
            return Err(decode(&c.stderr));
        }
        Ok((port, Some(decode(&c.stdout).trim().to_string())))
    };
    let mut res: Vec<Option<Result<(Port, Option<String>), String>>> = branches.iter().map(|_| None).collect();
    let step = branches.len().div_ceil(4).max(1);
    std::thread::scope(|s| {
        for (bs, rs) in branches.chunks(step).zip(res.chunks_mut(step)) {
            s.spawn(|| { for (b, r) in bs.iter().zip(rs.iter_mut()) { *r = Some(one(b)); } });
        }
    });
    let _ = std::fs::remove_file(&note);
    let log = format!("cherry-pick: {}", w[3]);
    let moves: Vec<(&str, &str, &str)> = branches.iter().zip(&res).filter_map(|(b, r)| match r { Some(Ok((_, Some(new)))) => Some((b.as_str(), new.as_str(), tips[b.as_str()].0)), _ => None }).collect();
    let mut moved: HashMap<&str, Result<(), String>> = moves.iter().map(|m| m.0).zip(move_refs(repo, &log, &moves)).collect();
    let mut land = |b: &String, port: Port, new: Option<String>| -> Result<Port, String> {
        if !apply || port.state != "clean" {
            return Ok(port);
        }
        let refname = format!("refs/heads/{b}");
        if let Some(new) = new {
            moved.remove(b.as_str()).unwrap_or(Ok(()))?;
            return Ok(Port { new: Some(new), ..port });
        }
        let dir = held[b.as_str()];
        if !out(dir, ["status", "--porcelain", "-uno"])?.trim().is_empty() {
            return Ok(Port { state: "dirty", ..port });
        }
        if let Err(e) = out(dir, ["cherry-pick", &h]) {
            let _ = out(dir, ["cherry-pick", "--abort"]);
            return Err(e);
        }
        Ok(Port { new: Some(oid(repo, &refname)?), ..port })
    };
    Ok(branches.iter().zip(res).map(|(b, r)| r.unwrap_or_else(|| Err("작업 실행 실패: thread".into())).and_then(|(port, new)| land(b, port, new))).collect())
}

/// branch 여러 개를 (이름, 새 commit, 옮기기 전 commit) 대로 옮김. 결과는 moves 와 같은 순서.
/// 먼저 git 한 번으로 모두 옮겨 봄(update-ref --stdin). 하나라도 그사이 바뀌었으면 git 이 모두 안 옮기므로, 그때는 하나씩 옮겨 바뀐 branch 만 실패로 남김.
fn move_refs(repo: &str, log: &str, moves: &[(&str, &str, &str)]) -> Vec<Result<(), String>> {
    let all = !moves.is_empty() && (|| -> std::io::Result<bool> {
        let mut child = git_in(repo, ["update-ref", "-m", log, "--stdin", "-z"]).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).spawn()?;
        let text: String = moves.iter().map(|(b, new, old)| format!("update refs/heads/{b}\0{new}\0{old}\0")).collect();
        child.stdin.take().ok_or(std::io::ErrorKind::BrokenPipe)?.write_all(text.as_bytes())?;
        Ok(child.wait()?.success())
    })().unwrap_or(false);
    moves.iter().map(|(b, new, old)| if all { Ok(()) } else { out(repo, ["update-ref", "-m", log, &format!("refs/heads/{b}"), new, old]).map(|_| ()) }).collect()
}

/// commit h(부모 parent)의 변경을 commit old(그 tree 는 old_tree) 위에 합쳐 봄. 아무것도 바꾸지 않음 (합친 tree 객체만 저장소에 남음). 결과와 합친 tree.
fn merged(repo: &str, h: &str, parent: &str, old: &str, old_tree: &str) -> Result<(Port, String), String> {
    let o = git_in(repo, ["merge-tree", "--write-tree", "--name-only", "--no-messages", "-z", &format!("--merge-base={parent}"), old, h]).output().map_err(|e| format!("git 실행 실패: {e}"))?;
    let code = o.status.code().unwrap_or(-1);
    if code != 0 && code != 1 {
        let err = decode(&o.stderr);
        return Err(if err.contains("unknown option") || err.contains("usage:") { "git 2.40 이상이 필요합니다".into() } else { err });
    }
    let text = decode(&o.stdout);
    let mut parts = text.split('\0').filter(|s| !s.is_empty());
    let tree = parts.next().unwrap_or("").trim().to_string();
    let files: Vec<String> = parts.map(str::to_string).collect();
    let state = if code == 1 { "conflict" } else if tree == old_tree { "empty" } else { "clean" };
    Ok((Port { state, files: if code == 1 { files } else { vec![] }, new: None }, tree))
}

#[derive(serde::Serialize)]
pub struct Plan {
    #[serde(flatten)]
    port: Option<Port>,
    err: Option<String>,
}

#[tauri::command]
pub async fn port_commit(repo: String, hash: String, branches: Vec<String>, apply: bool) -> Result<Vec<Plan>, String> {
    blocking(move || Ok(plan_in(&repo, &hash, &branches, apply)?.into_iter().map(|r| match r { Ok(p) => Plan { port: Some(p), err: None }, Err(e) => Plan { port: None, err: Some(e) } }).collect())).await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn port_in(repo: &str, hash: &str, branch: &str, apply: bool) -> Result<Port, String> {
        plan_in(repo, hash, &[branch.to_string()], apply)?.remove(0)
    }

    fn sh(repo: &str, args: &[&str]) -> String {
        out(repo, args).unwrap_or_else(|e| panic!("git {args:?}: {e}")).trim().to_string()
    }
    fn commit(repo: &str, file: &str, text: &str, msg: &str) -> String {
        std::fs::write(std::path::Path::new(repo).join(file), text).unwrap();
        sh(repo, &["add", "-A"]);
        sh(repo, &["commit", "-q", "-m", msg]);
        sh(repo, &["rev-parse", "HEAD"])
    }

    #[test]
    fn picked_from_lines() {
        assert_eq!(picked_from("fix\n\n(cherry picked from commit 0123456789abcdef)\n"), vec!["0123456789abcdef"]);
        assert!(picked_from("(cherry picked from commit zzzzzzz)\ncherry picked from commit 0123456").is_empty());
    }

    /// a, b, c 세 branch: 수정을 a 에서 만들고 b 에는 그대로, c 에는 충돌을 풀며 다르게 옮김. d 는 손대지 않음
    #[test]
    fn spread_of_a_fix() {
        let dir = std::env::temp_dir().join(format!("ga_spread_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let r = dir.to_string_lossy().into_owned();
        let r = r.as_str();
        sh(r, &["init", "-q", "-b", "a"]);
        for (k, v) in [("user.name", "T"), ("user.email", "t@example.com"), ("core.autocrlf", "false"), ("commit.gpgsign", "false")] {
            sh(r, &["config", k, v]);
        }
        commit(r, "core.txt", "1\n2\n3\n4\n5\n", "init");
        for b in ["b", "c", "d"] {
            sh(r, &["branch", b]);
        }
        sh(r, &["switch", "-q", "b"]);
        commit(r, "core.txt", "1\n2 B\n3\n4\n5\n", "b only"); // 수정할 줄의 주변이 다름
        sh(r, &["switch", "-q", "c"]);
        commit(r, "core.txt", "1\n2\n3\n4 C\n5\n", "c only"); // 수정할 줄 자체가 다름: 충돌
        sh(r, &["switch", "-q", "a"]);
        let fix = commit(r, "core.txt", "1\n2\n3\n4 fixed\n5\n", "fix: line 4");

        // 옮기기 전: 어디에도 없음. b, d 는 충돌 없이, c 는 충돌
        assert_eq!(same_change_in(r, &fix), Ok(vec![]));
        assert_eq!(port_in(r, &fix, "b", false).unwrap().state, "clean");
        let c = port_in(r, &fix, "c", false).unwrap();
        assert_eq!((c.state, c.files), ("conflict", vec!["core.txt".to_string()]));
        assert_eq!(gap_in(r, "a", "b"), Ok(Gap { ahead: 1, behind: 1, ahead_new: Some(1), behind_new: Some(1), fork: gap_in(r, "a", "b").unwrap().fork }));

        // b 로 옮김: checkout 하지 않은 branch 는 작업 폴더 없이. 작성 정보는 그대로, 부모는 옛 b
        let old_b = sh(r, &["rev-parse", "b"]);
        let done = port_in(r, &fix, "b", true).unwrap();
        let new_b = done.new.clone().unwrap();
        assert_eq!((done.state, sh(r, &["rev-parse", "b"]), sh(r, &["rev-parse", "b^"])), ("clean", new_b.clone(), old_b));
        assert_eq!(sh(r, &["show", "-s", "--format=%an %ae %at %s", &new_b]), sh(r, &["show", "-s", "--format=%an %ae %at %s", &fix]));
        assert_eq!(sh(r, &["show", "b:core.txt"]), "1\n2 B\n3\n4 fixed\n5");
        assert_eq!(sh(r, &["status", "--porcelain"]), ""); // 지금 작업 폴더(a)는 그대로
        // 주변 줄이 달라도 같은 변경으로 찾음. 다시 옮기려 하면 이미 들어 있음. a 와 b 의 차이에서 그 변경은 빠짐
        let hits = same_change_in(r, &fix).unwrap();
        assert_eq!(hits.iter().map(|h| (h.hash.as_str(), h.same)).collect::<Vec<_>>(), vec![(new_b.as_str(), true)]);
        assert_eq!(port_in(r, &fix, "b", true).unwrap().state, "empty");
        let g = gap_in(r, "a", "b").unwrap();
        assert_eq!((g.ahead, g.behind, g.ahead_new, g.behind_new), (2, 1, Some(1), Some(0)));

        // c 에는 충돌을 풀며 다르게 옮김: 내용은 다르지만 옮긴 흔적으로 찾음
        sh(r, &["switch", "-q", "c"]);
        assert!(out(r, ["cherry-pick", &fix]).is_err());
        std::fs::write(dir.join("core.txt"), "1\n2\n3\n4 fixed C\n5\n").unwrap();
        sh(r, &["add", "-A"]);
        sh(r, &["cherry-pick", "--continue"]);
        let new_c = sh(r, &["rev-parse", "HEAD"]);
        let hits = same_change_in(r, &fix).unwrap();
        assert_eq!(hits.iter().map(|h| (h.hash.as_str(), h.same)).collect::<Vec<_>>(), vec![(new_b.as_str(), true), (new_c.as_str(), false)]);

        // checkout 중인 branch(c)로 옮기기: 그 worktree 에서 cherry-pick. commit 하지 않은 변경이 있으면 하지 않음
        sh(r, &["switch", "-q", "a"]);
        let extra = commit(r, "extra.txt", "x\n", "extra");
        sh(r, &["switch", "-q", "c"]);
        std::fs::write(dir.join("core.txt"), "dirty\n").unwrap();
        assert_eq!(port_in(r, &extra, "c", true).unwrap().state, "dirty");
        sh(r, &["checkout", "--", "core.txt"]);
        let p = port_in(r, &extra, "c", true).unwrap();
        assert_eq!((p.state, p.new), ("clean", Some(sh(r, &["rev-parse", "c"]))));
        assert!(dir.join("extra.txt").exists());

        // 여러 branch 를 한 번에 알아보기: 하나씩 알아본 것과 같고, 없는 branch 는 그 자리만 오류
        let names: Vec<String> = ["a", "b", "c", "d", "nope"].iter().map(|s| s.to_string()).collect();
        let plan = plan_in(r, &fix, &names, false).unwrap();
        assert_eq!(plan.iter().map(|p| p.as_ref().map(|x| x.state).unwrap_or("err")).collect::<Vec<_>>(), vec!["empty", "empty", "conflict", "clean", "err"] /* c 는 다르게 옮겨 둔 줄과 충돌 */);
        assert_eq!(plan[3].as_ref().unwrap(), &port_in(r, &fix, "d", false).unwrap());
        // 여러 branch 에 한 번에 옮기기 (지금 checkout 한 것은 c): a 에는 이미 있고, b 와 d 는 작업 폴더 없이 옮겨지고, 없는 branch 는 그 자리만 오류
        let (old_b, old_d) = (sh(r, &["rev-parse", "b"]), sh(r, &["rev-parse", "d"]));
        let names: Vec<String> = ["a", "b", "nope", "d"].iter().map(|s| s.to_string()).collect();
        let done = plan_in(r, &extra, &names, true).unwrap();
        assert_eq!(done.iter().map(|p| p.as_ref().map(|x| x.state).unwrap_or("err")).collect::<Vec<_>>(), vec!["empty", "clean", "err", "clean"]);
        assert_eq!(done[1].as_ref().unwrap().new, Some(sh(r, &["rev-parse", "b"])));
        assert_eq!((sh(r, &["rev-parse", "b^"]), sh(r, &["rev-parse", "d^"]), sh(r, &["show", "d:extra.txt"])), (old_b, old_d, "x".to_string()));
        assert_eq!(sh(r, &["reflog", "-1", "--format=%gs", "d"]), "cherry-pick: extra");
        // 옮기는 사이 다른 곳에서 바뀐 branch(옮기기 전 commit 이 맞지 않음)만 실패하고 나머지는 옮겨짐
        let (tip_a, tip_b, tip_d) = (sh(r, &["rev-parse", "a"]), sh(r, &["rev-parse", "b"]), sh(r, &["rev-parse", "d"]));
        let got = move_refs(r, "test", &[("b", &tip_a, &tip_b), ("d", &tip_a, &tip_b /* 틀린 옛 값 */)]);
        assert!(got[0].is_ok() && got[1].is_err());
        assert_eq!((sh(r, &["rev-parse", "b"]), sh(r, &["rev-parse", "d"])), (tip_a.clone(), tip_d.clone()));
        assert_eq!(move_refs(r, "test", &[("b", &tip_b, &tip_a)]), vec![Ok(())]);
        // 거부: 없는 branch, 옵션처럼 생긴 이름, 첫 commit
        assert!(port_in(r, &fix, "nope", false).is_err() && port_in(r, "--all", "b", false).is_err());
        assert!(port_in(r, &sh(r, &["rev-list", "--max-parents=0", "a"]), "b", false).is_err());
        // 공통 조상이 없는 branch
        sh(r, &["switch", "-q", "--orphan", "x"]);
        commit(r, "x.txt", "x\n", "x start");
        assert_eq!(gap_in(r, "a", "x").unwrap().fork, None);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
