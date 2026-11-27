; Runs after every install (fresh install, reinstall, upgrade): put the view settings back to their first values.
; - View mode: the app reads ui-mode.txt and falls back to "simple" when it is missing, so deleting it is enough.
; - Background transparency lives in the webview's localStorage, which the installer cannot edit.
;   Leave an empty marker file; the app sees it on next start (take_install_reset in lib.rs), resets to 20% and deletes it.
; Except auto-update: the Tauri updater runs the installer with /UPDATE, and then the user's settings are kept.
; Comments are ASCII on purpose: makensis may read this file in the system code page.
!include "FileFunc.nsh"
!macro NSIS_HOOK_POSTINSTALL
  Push $0
  ClearErrors
  ${GetOptions} $CMDLINE "/UPDATE" $0
  IfErrors 0 bonsai_keep_settings
  CreateDirectory "$APPDATA\com.bogoomi010.gitassist"
  Delete "$APPDATA\com.bogoomi010.gitassist\ui-mode.txt"
  FileOpen $0 "$APPDATA\com.bogoomi010.gitassist\install-reset.txt" w
  FileClose $0
  bonsai_keep_settings:
  Pop $0
!macroend
