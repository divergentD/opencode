Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma

!include MUI2.nsh
!include FileFunc.nsh
!include LogicLib.nsh
!include StrFunc.nsh
${StrStr}
!include WinMessages.nsh
!include x64.nsh

!define PRODUCTNAME "OpenCode"
!define MAINBINARYNAME "OpenCode"
!define MANUFACTURER "opencode"
!define BUNDLEID "ai.opencode.desktop"
!define INSTALLMODE "currentUser"

Name "${PRODUCTNAME}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\${PRODUCTNAME}"
RequestExecutionLevel user

Var AddToPathCheckbox
Var AddToPathCheckboxState

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
Page custom AddToPathPage AddToPathPageLeave
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\${MAINBINARYNAME}.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function AddToPathPage
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}

  ${NSD_CreateLabel} 0 0 100% 24u "Add OpenCode to the system PATH environment variable. This allows you to run 'opencode' from any terminal."
  Pop $0

  ${NSD_CreateCheckbox} 0 30u 100% 12u "Add to PATH"
  Pop $AddToPathCheckbox
  ${NSD_SetState} $AddToPathCheckbox ${BST_CHECKED}

  nsDialogs::Show
FunctionEnd

Function AddToPathPageLeave
  ${NSD_GetState} $AddToPathCheckbox $AddToPathCheckboxState
FunctionEnd

Function AddToPath
  ReadRegStr $0 HKCU "Environment" "Path"
  ${If} $0 == ""
    ReadRegStr $0 HKCU "Environment" "PATH"
  ${EndIf}
  ${If} $0 == ""
    WriteRegExpandStr HKCU "Environment" "Path" "$INSTDIR"
    Goto done
  ${EndIf}
  StrCpy $1 $0
  StrCpy $2 $1 1
  ${If} $2 != ";"
    StrCpy $1 ";$1"
  ${EndIf}
  StrLen $3 $1
  IntOp $3 $3 - 1
  StrCpy $2 $1 1 $3
  ${If} $2 != ";"
    StrCpy $1 "$1;"
  ${EndIf}
  ${StrStr} $2 $1 ";$INSTDIR;"
  ${If} $2 != ""
    Goto done
  ${EndIf}
  StrLen $3 $0
  IntOp $3 $3 - 1
  StrCpy $2 $0 1 $3
  ${If} $2 == ";"
    WriteRegExpandStr HKCU "Environment" "Path" "$0$INSTDIR"
    Goto done
  ${EndIf}
  WriteRegExpandStr HKCU "Environment" "Path" "$0;$INSTDIR"
  done:
  System::Call 'user32::SendMessageTimeoutW(p 0xffff, i ${WM_SETTINGCHANGE}, p 0, w "Environment", i 0, i 5000, *p .r4)'
FunctionEnd

Function un.RemoveFromPath
  ; Read current PATH
  ReadRegStr $0 HKCU "Environment" "Path"
  ${If} $0 == ""
    ReadRegStr $0 HKCU "Environment" "PATH"
  ${EndIf}
  ${If} $0 == ""
    Goto un_rp_done
  ${EndIf}

  ; Use the System plugin to call a helper that removes $INSTDIR from PATH
  ; Strategy: scan character by character using NSIS string ops
  ; We build a new PATH ($4) by splitting on semicolons and skipping $INSTDIR
  StrCpy $4 "" ; result
  StrCpy $5 "" ; current segment
  StrLen $6 $0 ; total length
  StrCpy $7 0  ; index

  un_rp_scan:
    IntCmp $7 $6 un_rp_flush un_rp_next un_rp_flush
  un_rp_next:
    StrCpy $8 $0 1 $7 ; char at index
    IntOp $7 $7 + 1
    StrCmp $8 ";" un_rp_emit 0
    StrCpy $5 "$5$8"
    Goto un_rp_scan

  un_rp_emit:
    ; $5 holds a segment between semicolons
    StrCmp $5 "" un_rp_scan_cont 0
    StrCmp $5 $INSTDIR un_rp_skip 0
    ; Keep this segment
    StrCmp $4 "" 0 un_rp_append_semi
      StrCpy $4 $5
      Goto un_rp_scan_cont
    un_rp_append_semi:
      StrCpy $4 "$4;$5"
      Goto un_rp_scan_cont
  un_rp_skip:
    ; Skip this segment (it matches $INSTDIR)
  un_rp_scan_cont:
    StrCpy $5 ""
    Goto un_rp_scan

  un_rp_flush:
    ; Handle last segment (no trailing semicolon)
    StrCmp $5 "" un_rp_write 0
    StrCmp $5 $INSTDIR un_rp_write 0
    StrCmp $4 "" 0 un_rp_flush_semi
      StrCpy $4 $5
      Goto un_rp_write
    un_rp_flush_semi:
      StrCpy $4 "$4;$5"

  un_rp_write:
    StrCmp $4 "" 0 un_rp_set
      DeleteRegValue HKCU "Environment" "Path"
      Goto un_rp_done
    un_rp_set:
      WriteRegExpandStr HKCU "Environment" "Path" "$4"

  un_rp_done:
  System::Call 'user32::SendMessageTimeoutW(p 0xffff, i ${WM_SETTINGCHANGE}, p 0, w "Environment", i 0, i 5000, *p .r5)'
FunctionEnd

Section "Install"
  SetOutPath $INSTDIR
  File "${MAINBINARYSRCPATH}"
  File "${WEBVIEW2LOADERSRCPATH}"
  File /oname=opencode-cli.exe "${SIDECARSRCPATH}"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  WriteRegStr SHCTX "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCTNAME}" "DisplayName" "${PRODUCTNAME}"
  WriteRegStr SHCTX "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCTNAME}" "DisplayVersion" "${VERSION}"
  WriteRegStr SHCTX "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCTNAME}" "Publisher" "${MANUFACTURER}"
  WriteRegStr SHCTX "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCTNAME}" "UninstallString" "$\"$INSTDIR\uninstall.exe$\""
  WriteRegStr SHCTX "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCTNAME}" "DisplayIcon" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\""
  WriteRegDWORD SHCTX "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCTNAME}" "NoModify" 1
  WriteRegDWORD SHCTX "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCTNAME}" "NoRepair" 1
  CreateShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
  CreateShortcut "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
  ${If} $AddToPathCheckboxState == ${BST_CHECKED}
    Call AddToPath
  ${EndIf}
SectionEnd

Section "Uninstall"
  Delete "$INSTDIR\${MAINBINARYNAME}.exe"
  Delete "$INSTDIR\WebView2Loader.dll"
  Delete "$INSTDIR\opencode-cli.exe"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\${PRODUCTNAME}.lnk"
  Delete "$DESKTOP\${PRODUCTNAME}.lnk"
  DeleteRegKey SHCTX "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCTNAME}"
  Call un.RemoveFromPath
SectionEnd
