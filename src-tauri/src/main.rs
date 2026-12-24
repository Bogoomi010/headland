// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // git 이 UTF-16 파일을 글자로 바꾸려고 실행한 경우 (lib.rs 의 utf16_again). git 이 물려준 askpass 환경도 있으므로 이것부터 봄
    // ssh 가 입력 창 대신 실행한 경우: 켜져 있는 Headland 에 묻고 끝 (창 없음)
    if let Some(code) = headland_lib::utf16_client().or_else(headland_lib::askpass_client) {
        std::process::exit(code);
    }
    headland_lib::run()
}
