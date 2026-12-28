fn main() {
    // exe 에 적히는 회사 이름. bundle.publisher 로 정하면 설치 프로그램의 레지스트리 키(Software\bogoomi010\Headland)까지 바뀌어 업데이트가 예전 설치 폴더를 못 찾음.
    // `tauri build --config` 로 만드는 시험용 앱은 CLI 가 이 변수를 쓰므로 그대로 둠
    if std::env::var_os("TAURI_CONFIG").is_none() {
        unsafe { std::env::set_var("TAURI_CONFIG", r#"{"bundle":{"publisher":"Bogoomi010"}}"#) }
    }
    tauri_build::build()
}
