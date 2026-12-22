; electron-builder accepts one nsis.include; keep every customInstall/customUnInstall hook here.

!include "${__FILEDIR__}\orca-process-check.nsh"
!include "${__FILEDIR__}\orca-other-install-check.nsh"

!define YANG_PROTOCOL_KEY "Software\Classes\yang-office"
!define YANG_PROTOCOL_COMMAND '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'

; #10138/#23225: electron-builder’s APP_ASSOCIATE overwrites the extension’s default without backup,
; and APP_UNASSOCIATE never restores it. Register only additive ProgID/OpenWithProgids/SupportedTypes
; entries; never write the extension’s default handler. Sync extensions with isOsOpenedDocumentName().
!define MARKDOWN_PROGID "YangOffice.Markdown"
!define TABULAR_PROGID "YangOffice.Tabular"

!macro ORCA_REGISTER_DOCUMENT_OPEN_WITH EXT PROGID
  WriteRegNone SHELL_CONTEXT "Software\Classes\${EXT}\OpenWithProgids" "${PROGID}"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\SupportedTypes" "${EXT}" ""
!macroend

!macro ORCA_UNREGISTER_DOCUMENT_OPEN_WITH EXT PROGID
  DeleteRegValue SHELL_CONTEXT "Software\Classes\${EXT}\OpenWithProgids" "${PROGID}"
  DeleteRegValue SHELL_CONTEXT "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\SupportedTypes" "${EXT}"
!macroend

!macro ORCA_REGISTER_DOCUMENT_PROGID PROGID NAME
  WriteRegStr SHELL_CONTEXT "Software\Classes\${PROGID}" "" "${NAME}"
  WriteRegStr SHELL_CONTEXT "Software\Classes\${PROGID}\DefaultIcon" "" "$appExe,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\${PROGID}\shell\open" "" "Open with ${PRODUCT_NAME}"
  WriteRegStr SHELL_CONTEXT "Software\Classes\${PROGID}\shell\open\command" "" '"$appExe" "%1"'
!macroend

; keepShortcuts leaves the first install's .lnk untouched on update. If the shell resolved it while the
; old uninstaller had moved Yang Office.exe to $PLUGINSDIR\old-install, link tracking retargeted it there.
; Rewrite only a shortcut whose stored target is that moved copy, with the same args and AUMI as
; electron-builder's addStartMenuLink/addDesktopLink, so pins, taskbar grouping and any user
; customization (args, icon, hotkey, working dir) on a healthy shortcut are kept.
!macro ORCA_REWRITE_SHORTCUT LINK
  CreateShortCut "${LINK}" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
  ClearErrors
  WinShell::SetLnkAUMI "${LINK}" "${APP_ID}"
!macroend

!define ORCA_CLSID_SHELL_LINK "{00021401-0000-0000-C000-000000000046}"
!define ORCA_IID_SHELL_LINK_W "{000214F9-0000-0000-C000-000000000046}"
!define ORCA_IID_PERSIST_FILE "{0000010b-0000-0000-C000-000000000046}"

; OUT: the link's stored target path (read without resolving), or "" if it can't be read.
!macro ORCA_READ_SHORTCUT_TARGET LINK OUT
  StrCpy ${OUT} ""
  System::Call 'ole32::CoCreateInstance(g "${ORCA_CLSID_SHELL_LINK}", p 0, i 1, g "${ORCA_IID_SHELL_LINK_W}", *p .R1) i .R0'
  ${if} $R0 == 0
    System::Call '$R1->0(g "${ORCA_IID_PERSIST_FILE}", *p .R2) i .R0'
    ${if} $R0 == 0
      ; IPersistFile::Load, then IShellLinkW::GetPath.
      System::Call '$R2->5(w "${LINK}", i 0) i .R0'
      ${if} $R0 == 0
        System::Call '$R1->3(w .R3, i ${NSIS_MAX_STRLEN}, p 0, i 0) i .R0'
        ${if} $R0 == 0
          StrCpy ${OUT} $R3
        ${endIf}
      ${endIf}
      System::Call '$R2->2()'
    ${endIf}
    System::Call '$R1->2()'
  ${endIf}
!macroend

; A shortcut that starts another install (the taskbar pin is shared by per-user and per-machine
; installs), this install, or an unreadable target is left alone.
!macro ORCA_REPAIR_MOVED_SHORTCUT LINK
  Push $R0
  Push $R1
  Push $R2
  Push $R3
  Push $R4
  Push $R5
  StrCpy $R5 "${LINK}"
  ${if} ${FileExists} $R5
    !insertmacro ORCA_READ_SHORTCUT_TARGET $R5 $R4
    StrCpy $R1 "\old-install\${APP_EXECUTABLE_FILENAME}"
    StrLen $R2 $R1
    IntOp $R2 0 - $R2
    StrCpy $R0 $R4 "" $R2
    ${if} $R0 == $R1
      !insertmacro ORCA_REWRITE_SHORTCUT $R5
    ${endIf}
  ${endIf}
  Pop $R5
  Pop $R4
  Pop $R3
  Pop $R2
  Pop $R1
  Pop $R0
!macroend

!macro customInstall
  !insertmacro ORCA_REGISTER_DOCUMENT_PROGID "${MARKDOWN_PROGID}" "Markdown Document"
  !insertmacro ORCA_REGISTER_DOCUMENT_PROGID "${TABULAR_PROGID}" "Tabular Document"
  !insertmacro ORCA_REGISTER_DOCUMENT_OPEN_WITH ".md" "${MARKDOWN_PROGID}"
  !insertmacro ORCA_REGISTER_DOCUMENT_OPEN_WITH ".markdown" "${MARKDOWN_PROGID}"
  !insertmacro ORCA_REGISTER_DOCUMENT_OPEN_WITH ".mdx" "${MARKDOWN_PROGID}"
  !insertmacro ORCA_REGISTER_DOCUMENT_OPEN_WITH ".csv" "${TABULAR_PROGID}"
  !insertmacro ORCA_REGISTER_DOCUMENT_OPEN_WITH ".tsv" "${TABULAR_PROGID}"
  !insertmacro ORCA_REPAIR_MOVED_SHORTCUT "$newStartMenuLink"
  !insertmacro ORCA_REPAIR_MOVED_SHORTCUT "$newDesktopLink"
  !insertmacro ORCA_REPAIR_MOVED_SHORTCUT "$QUICKLAUNCH\User Pinned\TaskBar\${SHORTCUT_NAME}.lnk"
  ; Why: Explorer caches the association list until told otherwise.
  System::Call "shell32::SHChangeNotify(i,i,i,i) (0x08000000, 0x1000, 0, 0)"
  WriteRegStr HKCU "${YANG_PROTOCOL_KEY}" "" "URL:Yang Office"
  WriteRegStr HKCU "${YANG_PROTOCOL_KEY}" "URL Protocol" ""
  WriteRegStr HKCU "${YANG_PROTOCOL_KEY}\DefaultIcon" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
  WriteRegStr HKCU "${YANG_PROTOCOL_KEY}\shell\open\command" "" '${YANG_PROTOCOL_COMMAND}'
  !insertmacro ORCA_REMOVE_INSTALL_LOCK
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    Push $R0
    !insertmacro ORCA_OTHER_INSTALL_STATE $R0
    ${if} $R0 == "none"
      RMDir /r "$LOCALAPPDATA\Yang Office\daemon-host"
      RMDir /r "$LOCALAPPDATA\Yang Office\daemon-host-profiles"
    ${endIf}
    ; Keep the registration if a newer installation has claimed the protocol.
    ReadRegStr $R0 HKCU "${YANG_PROTOCOL_KEY}\shell\open\command" ""
    ${if} $R0 == '${YANG_PROTOCOL_COMMAND}'
      DeleteRegKey HKCU "${YANG_PROTOCOL_KEY}"
    ${endIf}
    Pop $R0
  ${endIf}
  !insertmacro ORCA_RELEASE_OWNED_INSTALL_LOCK
  ; customInstall rewrites associations on every update, so remove them during uninstallOldVersion too.
  DeleteRegKey SHELL_CONTEXT "Software\Classes\${MARKDOWN_PROGID}"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\${TABULAR_PROGID}"
  !insertmacro ORCA_UNREGISTER_DOCUMENT_OPEN_WITH ".md" "${MARKDOWN_PROGID}"
  !insertmacro ORCA_UNREGISTER_DOCUMENT_OPEN_WITH ".markdown" "${MARKDOWN_PROGID}"
  !insertmacro ORCA_UNREGISTER_DOCUMENT_OPEN_WITH ".mdx" "${MARKDOWN_PROGID}"
  !insertmacro ORCA_UNREGISTER_DOCUMENT_OPEN_WITH ".csv" "${TABULAR_PROGID}"
  !insertmacro ORCA_UNREGISTER_DOCUMENT_OPEN_WITH ".tsv" "${TABULAR_PROGID}"
  System::Call "shell32::SHChangeNotify(i,i,i,i) (0x08000000, 0x1000, 0, 0)"
!macroend
