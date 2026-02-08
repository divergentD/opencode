; NSIS installer hooks for OpenCode
; Adds option to add/remove install directory to/from user PATH
;
; StrFunc.nsh is already included by Tauri's installer.nsi template
; with ${StrCase} and ${StrLoc} registered. We register ${StrStr} for install use.
; For uninstall, we use manual string scanning to avoid ${un.StrStr} issues.
${StrStr}

!macro NSIS_HOOK_POSTINSTALL
  ; In silent/passive mode, always add to PATH
  ${If} $PassiveMode = 1
  ${OrIf} ${Silent}
    Call AddToPath
  ${Else}
    MessageBox MB_YESNO "Add OpenCode to the system PATH environment variable?$\nThis allows you to run 'opencode' from any terminal." IDNO _oc_skippath
      Call AddToPath
    _oc_skippath:
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  Call un.RemoveFromPath
!macroend

; --- Install-time: add $INSTDIR to user PATH ---

Function AddToPath
  ReadRegStr $0 HKCU "Environment" "Path"
  ${If} $0 == ""
    ReadRegStr $0 HKCU "Environment" "PATH"
  ${EndIf}
  ${If} $0 == ""
    WriteRegExpandStr HKCU "Environment" "Path" "$INSTDIR"
    Goto _oc_addpath_done
  ${EndIf}
  ; Normalize: wrap with semicolons for safe substring search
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
  ; Skip if already in PATH
  ${StrStr} $2 $1 ";$INSTDIR;"
  ${If} $2 != ""
    Goto _oc_addpath_done
  ${EndIf}
  ; Append
  StrLen $3 $0
  IntOp $3 $3 - 1
  StrCpy $2 $0 1 $3
  ${If} $2 == ";"
    WriteRegExpandStr HKCU "Environment" "Path" "$0$INSTDIR"
    Goto _oc_addpath_done
  ${EndIf}
  WriteRegExpandStr HKCU "Environment" "Path" "$0;$INSTDIR"
  _oc_addpath_done:
  System::Call 'user32::SendMessageTimeoutW(p 0xffff, i ${WM_SETTINGCHANGE}, p 0, w "Environment", i 0, i 5000, *p .r4)'
FunctionEnd

; --- Uninstall-time: remove $INSTDIR from user PATH ---
; Uses manual character-by-character scanning to avoid StrFunc uninstall variant issues.

Function un.RemoveFromPath
  ReadRegStr $0 HKCU "Environment" "Path"
  ${If} $0 == ""
    ReadRegStr $0 HKCU "Environment" "PATH"
  ${EndIf}
  ${If} $0 == ""
    Goto _oc_urp_done
  ${EndIf}

  ; Build new PATH ($4) by splitting $0 on semicolons, skipping $INSTDIR
  StrCpy $4 "" ; result
  StrCpy $5 "" ; current segment
  StrLen $6 $0 ; total length
  StrCpy $7 0  ; index

  _oc_urp_scan:
    IntCmp $7 $6 _oc_urp_flush _oc_urp_next _oc_urp_flush
  _oc_urp_next:
    StrCpy $8 $0 1 $7 ; char at index
    IntOp $7 $7 + 1
    StrCmp $8 ";" _oc_urp_emit 0
    StrCpy $5 "$5$8"
    Goto _oc_urp_scan

  _oc_urp_emit:
    ; $5 holds a segment between semicolons
    StrCmp $5 "" _oc_urp_cont 0
    StrCmp $5 $INSTDIR _oc_urp_skip 0
    ; Keep this segment
    StrCmp $4 "" 0 _oc_urp_append
      StrCpy $4 $5
      Goto _oc_urp_cont
    _oc_urp_append:
      StrCpy $4 "$4;$5"
      Goto _oc_urp_cont
  _oc_urp_skip:
  _oc_urp_cont:
    StrCpy $5 ""
    Goto _oc_urp_scan

  _oc_urp_flush:
    ; Handle last segment (no trailing semicolon)
    StrCmp $5 "" _oc_urp_write 0
    StrCmp $5 $INSTDIR _oc_urp_write 0
    StrCmp $4 "" 0 _oc_urp_flush_semi
      StrCpy $4 $5
      Goto _oc_urp_write
    _oc_urp_flush_semi:
      StrCpy $4 "$4;$5"

  _oc_urp_write:
    StrCmp $4 "" 0 _oc_urp_set
      DeleteRegValue HKCU "Environment" "Path"
      Goto _oc_urp_done
    _oc_urp_set:
      WriteRegExpandStr HKCU "Environment" "Path" "$4"

  _oc_urp_done:
  System::Call 'user32::SendMessageTimeoutW(p 0xffff, i ${WM_SETTINGCHANGE}, p 0, w "Environment", i 0, i 5000, *p .r5)'
FunctionEnd
