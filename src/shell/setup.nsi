Unicode true
!include "MUI2.nsh"
Name "Kosto Importi"
OutFile "/tmp/inst/KostoImport-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\KostoImport"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "/tmp/inst/kosto.ico"
!define MUI_UNICON "/tmp/inst/kosto.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\KostoImport.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Hap Kosto Importi tani"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Albanian"
VIProductVersion "1.1.0.0"
VIAddVersionKey /LANG=${LANG_ALBANIAN} "ProductName" "Kosto Importi"
VIAddVersionKey /LANG=${LANG_ALBANIAN} "FileVersion" "1.1.0"
VIAddVersionKey /LANG=${LANG_ALBANIAN} "FileDescription" "Kosto Importi - instalimi"
VIAddVersionKey /LANG=${LANG_ALBANIAN} "LegalCopyright" ""

Section "Install"
  nsExec::Exec 'taskkill /F /IM KostoImport.exe'
  Sleep 800
  RMDir /r "$INSTDIR\resources"
  SetOutPath "$INSTDIR"
  File /r "/tmp/el/KostoImport/*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\Kosto Importi.lnk" "$INSTDIR\KostoImport.exe" "" "$INSTDIR\kosto.ico" 0
  CreateDirectory "$SMPROGRAMS\Kosto Importi"
  CreateShortcut "$SMPROGRAMS\Kosto Importi\Kosto Importi.lnk" "$INSTDIR\KostoImport.exe" "" "$INSTDIR\kosto.ico" 0
  CreateShortcut "$SMPROGRAMS\Kosto Importi\Çinstalo.lnk" "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KostoImporti" "DisplayName" "Kosto Importi"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KostoImporti" "DisplayIcon" "$INSTDIR\kosto.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KostoImporti" "DisplayVersion" "1.1.0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KostoImporti" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KostoImporti" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KostoImporti" "NoRepair" 1
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /F /IM KostoImport.exe'
  Sleep 500
  Delete "$DESKTOP\Kosto Importi.lnk"
  RMDir /r "$SMPROGRAMS\Kosto Importi"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KostoImporti"
SectionEnd
