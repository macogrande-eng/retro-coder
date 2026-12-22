# How to add a new batch of lessons

Lessons are plain JSON files in `lessons/`. The app code never changes.

## Steps (about 10 minutes, no Claude needed)
1. **You:** open `GEMINI-LESSON-PROMPT.txt`, fill in the `{...}` parts (how many stages, next id, topics) and paste in `LESSON-TEMPLATE.json`.
2. **You:** give that prompt to your free Gemini helper (`RUN FREE JOB.bat`) or Antigravity.
3. **You:** save the JSON it returns as a new file, e.g. `lessons/python-02.json`.
4. **You:** add the file name to `lessons/manifest.json`, e.g. `{"files": ["python-01.json", "sql-01.json", "python-02.json"]}`. Order in this list = order on the map.
5. **You:** double-click `CHECK LESSONS.bat`. Fix anything it lists (or paste the problem list back to Gemini and ask it to fix the file).
6. **You:** double-click `START APP.bat` and play one stage to check it feels right.
7. **You:** double-click `DEPLOY TO GITHUB.bat` to publish. Your phone picks it up next time you open the app.

## Suggested next batches
- python-02: tuples, sets, nested lists, `enumerate`/`zip`, sorting with `key=`, `*args`, scope, modules (`import random`, `math`), reading a traceback.
- python-03: classes and objects, methods, `__init__`, inheritance, JSON with `json`, small "real tool" projects.
- sql-02: `INSERT`, `UPDATE`, `DELETE`, `HAVING`, `LEFT JOIN`, subqueries, `CREATE TABLE`, then using SQLite from Python (`sqlite3`).

## Rules
- Never put keys or passwords in lesson files. They are public on GitHub.
- Each `answer` must print something, because the app checks output.
