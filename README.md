# Kosto Importi

App për PC (Windows) për llogaritjen e kostos së mallrave të importit nga deklarata doganore (ASYCUDA) dhe faturat e eksportuesve.

- `update/` – skedarët që app-i i instaluar shkarkon vetë për përditësim (`version.json` + `index.html`).
- `src/` – kodi burim i ndërfaqes (`body2.html`, `style.css`, lexuesit e PDF-ve) dhe `build.py`.
- `src/shell/` – guaska Electron (`main.js`, `preload.js`) dhe instaluesi NSIS (`setup.nsi`).

Të dhënat (deklaratat, faturat) ruhen vetëm në PC, te `OneDrive\KostoImport`, dhe nuk vendosen kurrë këtu.

## Publikimi i një përditësimi
1. Ndrysho `src/body2.html` / `src/style.css`.
2. `python3 src/build.py 1.0.X` ndërton `update/index.html` dhe `update/version.json` (me sha256).
3. Commit dhe push në `main`. App-i e gjen në hapjen e radhës ose brenda 2 orësh dhe kërkon "Rihap".

## Shkarko

Instaluesi për Windows: **[KostoImport-Setup.exe](https://github.com/enidkraja91-ux/kosto-import/raw/main/shkarko/KostoImport-Setup.exe)**. Hape, kliko Next, pastaj Finish dhe ikona "Kosto Importi" del në Desktop.
