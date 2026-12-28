; Runs after every install (fresh install, reinstall, upgrade): put the view settings back to their first values.
; - View mode: the app reads ui-mode.txt and falls back to "simple" when it is missing, so deleting it is enough.
; - Background transparency lives in the webview's localStorage, which the installer cannot edit.
;   Leave an empty marker file; the app sees it on next start (take_install_reset in lib.rs), resets to 20% and deletes it.
; Except auto-update: the Tauri updater runs the installer with /UPDATE, and then the user's settings are kept.
; Comments are ASCII on purpose: makensis may read this file in the system code page.
!include "FileFunc.nsh"

; The app was called Bonsai up to v0.1.72. The installer template keys everything on the product name, so without this
; an update would land in a new folder next to the old app and leave no shortcut (update mode never creates one).
; The identifier (com.bogoomi010.gitassist) did not change, so settings carry over by themselves.
!define OLD_KEY "Software\bogoomi010\Bonsai"
!define OLD_UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\Bonsai"
!macro NSIS_HOOK_PREINSTALL
  ReadRegStr $R8 HKCU "${OLD_KEY}" ""
  ${If} $R8 != ""
  ${AndIf} ${FileExists} "$R8\bonsai.exe"
    !insertmacro CheckIfAppIsRunning "$R8\bonsai.exe" "Bonsai"
  ${EndIf}
!macroend
; Replace an old shortcut only where the user still had one
!macro MOVE_OLD_SHORTCUT dir
  ${If} ${FileExists} "${dir}\Bonsai.lnk"
    Delete "${dir}\Bonsai.lnk"
    CreateShortcut "${dir}\Headland.lnk" "$INSTDIR\headland.exe"
    !insertmacro SetLnkAppUserModelId "${dir}\Headland.lnk"
  ${EndIf}
!macroend
!macro REMOVE_OLD_APP
  ReadRegStr $R8 HKCU "${OLD_KEY}" ""
  ${If} $R8 != ""
    !insertmacro MOVE_OLD_SHORTCUT "$SMPROGRAMS"
    !insertmacro MOVE_OLD_SHORTCUT "$DESKTOP"
    ; A taskbar pin is tied to its file name: keep the file, point it at the new exe
    StrCpy $R9 "$APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\Bonsai.lnk"
    ${If} ${FileExists} "$R9"
      !insertmacro SetShortcutTarget "$R9" "$INSTDIR\headland.exe"
    ${EndIf}
    ; Only the two files the old installer wrote; the folder goes away only if nothing else is in it
    Delete "$R8\bonsai.exe"
    ${If} $R8 != $INSTDIR
      Delete "$R8\uninstall.exe"
      RMDir "$R8"
    ${EndIf}
    ${IfNot} ${FileExists} "$R8\bonsai.exe"
      DeleteRegKey HKCU "${OLD_UNINST}"
      DeleteRegKey HKCU "${OLD_KEY}"
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Shown in the Windows app list. The template would write "bogoomi010", which must stay as the registry key name (see build.rs)
  WriteRegStr SHCTX "${UNINSTKEY}" "Publisher" "Bogoomi010"
  !insertmacro REMOVE_OLD_APP
  Push $0
  ClearErrors
  ${GetOptions} $CMDLINE "/UPDATE" $0
  IfErrors 0 headland_keep_settings
  CreateDirectory "$APPDATA\com.bogoomi010.gitassist"
  Delete "$APPDATA\com.bogoomi010.gitassist\ui-mode.txt"
  FileOpen $0 "$APPDATA\com.bogoomi010.gitassist\install-reset.txt" w
  FileClose $0
  headland_keep_settings:
  Pop $0
!macroend
