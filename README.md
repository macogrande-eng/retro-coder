# RETRO CODER
An 8-bit style app for learning Python and SQL. Runs fully in the browser (Pyodide + SQLite WASM), no server, no Claude needed while you learn.

Each stage takes ~5 minutes: **1 WATCH** the finished answer with line-by-line notes, **2 FILL** the blanks, **3 SOLO** write a similar task from an empty editor. Hints go nudge, bigger hint, answer. **ASK** copies a ready-made question for Claude, or asks your free Gemini key.

## Play on your PC
Double-click `START APP.bat` (needs Python). It opens http://localhost:8000.

## Publish once so it works on your phone (one-time setup)
1. Install Git if you do not have it: https://git-scm.com/download/win (default options).
2. On github.com, click **New repository**, name it `retro-coder`, set it to **Public**, and do NOT add a README. Click Create.
3. Double-click `DEPLOY TO GITHUB.bat`. The first time, a GitHub sign-in window pops up.
4. On github.com open the repo, then **Settings > Pages > Branch: main / (root) > Save**.
5. After 1-2 minutes, open https://macogrande-eng.github.io/retro-coder/ on your phone. In Chrome use the menu > **Add to Home screen** for an app icon.

After that, run `DEPLOY TO GITHUB.bat` whenever lessons change.

## Ask button (optional)
Settings ⚙ > paste your free Gemini key. It is saved only in that browser. Each device needs it pasted once. If the model name stops working, change it in Settings.

## Files
- `index.html`, `style.css`, `app.js`, `py-worker.js`, `sw.js`: the app (no need to touch)
- `lessons/`: lesson data. See `HOW-TO-ADD-LESSONS.md`
- `check_lessons.py` / `CHECK LESSONS.bat`: validates lessons before publishing
