; Runs after every install (fresh install, reinstall, upgrade): put the view settings back to their first values.
; - View mode: the app reads ui-mode.txt and falls back to "simple" when it is missing, so deleting it is enough.
; - Background transparency lives in the webview's localStorage, which the installer cannot edit.
;   Leave an empty marker file; the app sees it on next start (take_install_reset in lib.rs), resets to 20% and deletes it.
; Comments are ASCII on purpose: makensis may read this file in the system code page.
!macro NSIS_HOOK_POSTINSTALL
  Push $0
  CreateDirectory "$APPDATA\com.bogoomi010.gitassist"
  Delete "$APPDATA\com.bogoomi010.gitassist\ui-mode.txt"
  FileOpen $0 "$APPDATA\com.bogoomi010.gitassist\install-reset.txt" w
  FileClose $0
  Pop $0
!macroend
