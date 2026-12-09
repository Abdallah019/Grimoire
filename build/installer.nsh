; Grimoire's NSIS hooks. electron-builder includes build/installer.nsh automatically.

; Remove File Explorer's "Open in Grimoire" right-click entries (added from
; Settings, see src/main/explorerMenu.ts) when Grimoire is really uninstalled —
; not when an update runs the old uninstaller first, which would silently turn
; the option off on every update.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegKey HKCU "Software\Classes\Directory\shell\Grimoire"
    DeleteRegKey HKCU "Software\Classes\Directory\Background\shell\Grimoire"
    DeleteRegKey HKCU "Software\Classes\Drive\shell\Grimoire"
  ${endIf}
!macroend
