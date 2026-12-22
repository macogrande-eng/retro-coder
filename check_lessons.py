"""Checks every lesson file before you publish. Run it with CHECK LESSONS.bat.
It catches broken JSON, missing fields, wrong 'why' counts, blanks that are not
in the answer, and answers that crash. Standard library only."""
import json
import sqlite3
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).parent
NEED = ["id", "track", "title", "learn", "answer", "why", "blanks", "soloTask", "soloAnswer", "hints"]
problems = []
seen = set()


def run_python(code):
    r = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, timeout=10)
    return r.returncode == 0, (r.stderr.strip().splitlines() or [""])[-1]


def run_sql(setup, code):
    db = sqlite3.connect(":memory:")
    try:
        db.executescript(setup or "")
        db.execute(code).fetchall()
        return True, ""
    except Exception as e:
        return False, str(e)


manifest = json.loads((HERE / "lessons" / "manifest.json").read_text(encoding="utf-8"))
count = 0
for name in manifest["files"]:
    path = HERE / "lessons" / name
    try:
        stages = json.loads(path.read_text(encoding="utf-8"))
    except Exception as e:
        problems.append(f"{name}: cannot read JSON ({e})")
        continue
    for s in stages:
        count += 1
        sid = s.get("id", "?")
        tag = f"{name} / {sid}"
        for f in NEED:
            if f not in s:
                problems.append(f"{tag}: missing field '{f}'")
        if sid in seen:
            problems.append(f"{tag}: duplicate id")
        seen.add(sid)
        answer = s.get("answer", "")
        if len(answer.split("\n")) != len(s.get("why", [])):
            problems.append(f"{tag}: answer has {len(answer.splitlines())} lines but 'why' has {len(s.get('why', []))} entries")
        for b in s.get("blanks", []):
            if b not in answer:
                problems.append(f"{tag}: blank {b!r} is not in the answer")
        for key in ("answer", "soloAnswer"):
            code = s.get(key, "")
            if s.get("track") == "sql":
                ok, err = run_sql(s.get("setup"), code)
            else:
                ok, err = run_python(code)
            if not ok:
                problems.append(f"{tag}: {key} fails: {err}")

print(f"Checked {count} stages in {len(manifest['files'])} files.")
if problems:
    print(f"\n{len(problems)} PROBLEM(S):")
    for p in problems:
        print(" -", p)
    sys.exit(1)
print("ALL GOOD. Safe to publish.")
