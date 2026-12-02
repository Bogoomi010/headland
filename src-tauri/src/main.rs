// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // ssh 가 입력 창 대신 실행한 경우: 켜져 있는 Bonsai 에 묻고 끝 (창 없음)
    if let Some(code) = bonsai_lib::askpass_client() {
        std::process::exit(code);
    }
    bonsai_lib::run()
}
