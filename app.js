/* RETRO CODER: app logic. Lessons live in /lessons as JSON. You never need to edit this file to add lessons. */
'use strict';
const $ = s => document.querySelector(s);
const SAVE_KEY = 'retroCoderSave';
const PHASES = ['WATCH', 'FILL', 'SOLO'];
const PY_TIMEOUT_MS = 8000;

/* ---------- save data (stays in this browser only) ---------- */
const save = Object.assign({ xp: 0, done: {}, phase: {}, sound: true, geminiKey: '', model: 'gemini-2.5-flash-lite' },
  JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'));
const persist = () => localStorage.setItem(SAVE_KEY, JSON.stringify(save));

/* ---------- sound (tiny chiptune beeps) ---------- */
let actx;
function beep(notes, type = 'square') {
  if (!save.sound) return;
  actx = actx || new (window.AudioContext || window.webkitAudioContext)();
  let t = actx.currentTime;
  notes.forEach(([f, d]) => {
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.value = f; g.gain.value = 0.06;
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + d); t += d;
  });
}
const sfx = {
  click: () => beep([[660, .05]]),
  win: () => beep([[523, .08], [659, .08], [784, .08], [1047, .2]]),
  lose: () => beep([[200, .15], [140, .25]], 'sawtooth'),
  level: () => beep([[523, .1], [784, .1], [1047, .1], [1568, .3]]),
};

/* ---------- lessons ---------- */
let stages = [];
async function loadLessons() {
  const man = await (await fetch('lessons/manifest.json', { cache: 'no-cache' })).json();
  for (const f of man.files) {
    try { stages.push(...await (await fetch('lessons/' + f, { cache: 'no-cache' })).json()); }
    catch (e) { console.error('Could not load lesson file', f, e); toast('LESSON FILE BROKEN: ' + f); }
  }
}

/* ---------- Python engine (runs in a worker so loops can be stopped) ---------- */
let worker, jobId = 0, pending = {};
function newWorker() {
  worker = new Worker('py-worker.js'); worker.fresh = true;
  worker.onmessage = e => { const p = pending[e.data.id]; if (p) { delete pending[e.data.id]; p(e.data); } };
}
function runPython(code) {
  if (!worker) newWorker();
  const id = ++jobId;
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      delete pending[id]; worker.terminate(); worker = null;
      resolve({ ok: false, out: '', err: 'TIMEOUT: your code ran for over 8 seconds.\nThis is usually a loop that never ends (a while loop whose condition never becomes False).' });
    }, PY_TIMEOUT_MS + (worker.fresh ? 30000 : 0)); // a fresh engine needs time to load Python
    worker.fresh = false;
    pending[id] = r => { clearTimeout(timer); resolve(r); };
    worker.postMessage({ id, code });
  });
}

/* ---------- SQL engine (sql.js = SQLite compiled to WebAssembly) ---------- */
let SQL;
async function loadSQL() {
  if (SQL) return SQL;
  await new Promise((ok, bad) => { const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/sql.js@1.17.0/dist/sql-wasm.js'; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
  SQL = await initSqlJs({ locateFile: f => 'https://cdn.jsdelivr.net/npm/sql.js@1.17.0/dist/' + f });
  return SQL;
}
async function runSQL(setup, code) {
  try {
    const S = await loadSQL(); const db = new S.Database();
    try { db.run(setup || ''); const res = db.exec(code); return { ok: true, res }; }
    finally { db.close(); }
  } catch (e) { return { ok: false, err: String(e.message || e) }; }
}

/* ---------- plain-English error helper ---------- */
const ERR_HELP = [
  [/IndentationError|unexpected indent|expected an indented block/, 'Python uses spaces at the start of a line to group code. Lines inside an if/for/def need 4 spaces more than the line with the colon.'],
  [/SyntaxError.*(never closed|EOL|unterminated)/, 'A quote or bracket was opened but never closed. Count your ( ) and " " pairs.'],
  [/SyntaxError.*expected ':'/, 'Lines starting with if, elif, else, for, while, def and try must end with a colon :'],
  [/SyntaxError/, 'Python could not read this line. Check spelling, colons, quotes and brackets on the line it names.'],
  [/NameError: name '(\w+)'/, m => `Python does not know the name "${m[1]}". Either it is misspelled, it needs quotes because it is text, or you used it before creating it.`],
  [/TypeError.*can only concatenate str/, 'You tried to + text and a number together. Convert the number with str(), or use an f-string.'],
  [/TypeError/, 'You used a value of the wrong type, for example doing maths with text. Check what type each value is.'],
  [/ZeroDivisionError/, 'You divided by zero.'],
  [/IndexError/, 'You asked for a position in a list that does not exist. Remember positions start at 0.'],
  [/KeyError/, 'You asked a dictionary for a key it does not have. Check spelling and capital letters.'],
  [/no such column: (\w+)/, m => `The table has no column called "${m[1]}". Text values need single quotes, like 'Paris'.`],
  [/no such table: (\w+)/, m => `There is no table called "${m[1]}". Check the table names in the lesson.`],
  [/syntax error/, 'SQLite could not read the query. Check commas between columns, quotes around text, and keyword order: SELECT, FROM, WHERE, GROUP BY, ORDER BY, LIMIT.'],
];
function explainError(msg) {
  for (const [re, help] of ERR_HELP) { const m = msg.match(re); if (m) return typeof help === 'function' ? help(m) : help; }
  return '';
}

/* ---------- helpers ---------- */
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const md = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
const norm = s => String(s).replace(/\r/g, '').split('\n').map(l => l.trimEnd()).join('\n').trim();
function toast(t, ms = 1800) { const el = $('#toast'); el.textContent = t; el.classList.remove('hidden'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.add('hidden'), ms); }
const level = () => Math.floor(save.xp / 100) + 1;
function drawHud() {
  $('#lvl').textContent = 'LV ' + level(); $('#xp').textContent = save.xp + ' XP';
  $('#xpfill').style.width = (save.xp % 100) + '%'; $('#soundBtn').classList.toggle('on', save.sound);
}
function addXP(n) { const before = level(); save.xp += n; persist(); drawHud(); if (level() > before) { sfx.level(); toast('LEVEL UP! LV ' + level(), 2500); } }
function show(id) { ['#map', '#stage'].forEach(s => $(s).classList.toggle('hidden', s !== id)); window.scrollTo(0, 0); }

/* ---------- map screen ---------- */
function nextStage() { return stages.find(s => !save.done[s.id]); }
function drawMap() {
  const nx = nextStage();
  $('#nextInfo').textContent = nx ? `NEXT: ${nx.title}` : 'ALL STAGES CLEARED. NEW BATCH NEEDED!';
  $('#continueBtn').classList.toggle('hidden', !nx);
  const tracks = {};
  stages.forEach(s => (tracks[s.track] = tracks[s.track] || []).push(s));
  $('#tracks').innerHTML = '';
  for (const [name, list] of Object.entries(tracks)) {
    const done = list.filter(s => save.done[s.id]).length;
    const wrap = document.createElement('div'); wrap.className = 'track';
    wrap.innerHTML = `<h3>${esc(name.toUpperCase())} WORLD  ${done}/${list.length}</h3><div class="tiles"></div>`;
    list.forEach((s, i) => {
      const b = document.createElement('button');
      b.className = 'tile' + (save.done[s.id] ? ' done' : '') + (nx && nx.id === s.id ? ' next' : '');
      b.innerHTML = `${save.done[s.id] ? '★' : '☆'} ${i + 1}<br>${esc(s.title)}`;
      b.onclick = () => { sfx.click(); openStage(s.id); };
      wrap.querySelector('.tiles').appendChild(b);
    });
    $('#tracks').appendChild(wrap);
  }
  show('#map');
}

/* ---------- stage screen ---------- */
let cur, phase, hintStep, expectedCache = {};
function openStage(id, ph) {
  cur = stages.find(s => s.id === id);
  phase = ph ?? Math.min(save.phase[id] || 0, 2);
  hintStep = 0;
  $('#stTitle').textContent = cur.title;
  $('#learnBox').innerHTML = `<h3>${cur.track === 'sql' ? '🗄 SQL' : '🐍 PYTHON'}</h3>${md(cur.learn)}` +
    (cur.track === 'sql' && cur.tables ? `<p class="sub">TABLES: ${md(cur.tables)}</p>` : '');
  drawSymbar();
  setPhase(phase);
  show('#stage');
}
function blanked(code, blanks) {
  let c = code;
  (blanks || []).forEach(b => { c = c.replace(b, '___'); });
  return c;
}
function setPhase(p) {
  phase = p; hintStep = 0;
  document.querySelectorAll('.phase').forEach(b => {
    const n = +b.dataset.phase;
    b.classList.toggle('cur', n === p); b.classList.toggle('passed', n < (save.phase[cur.id] || 0) || !!save.done[cur.id]);
  });
  const ed = $('#editor');
  ed.readOnly = p === 0;
  $('#hintBox').hidden = true; $('#output').innerHTML = '';
  $('#nextPhaseBtn').classList.add('hidden');
  $('#checkBtn').classList.toggle('hidden', p === 0);
  $('#hintBtn').classList.toggle('hidden', p === 0);
  if (p === 0) {
    $('#taskBox').innerHTML = `<b>STEP 1: WATCH.</b> Here is the finished answer. Press ▶ RUN, then read the line-by-line notes below. Try to predict the output before you run it.`;
    ed.value = cur.answer; $('#edLabel').textContent = 'FINISHED ANSWER (READ ONLY)';
    drawWhy(cur.answer, cur.why, true);
    $('#nextPhaseBtn').classList.remove('hidden'); $('#nextPhaseBtn').textContent = 'I GET IT ▶ STEP 2';
  } else if (p === 1) {
    $('#taskBox').innerHTML = `<b>STEP 2: FILL.</b> Some pieces are gone. Replace every <code>___</code> so the code works the same as before, then press ✔ CHECK.`;
    ed.value = blanked(cur.answer, cur.blanks); $('#edLabel').textContent = 'FILL THE BLANKS';
    drawWhy(cur.answer, cur.why, false);
  } else {
    $('#taskBox').innerHTML = `<b>STEP 3: SOLO.</b> ${md(cur.soloTask)}`;
    ed.value = cur.soloStarter || ''; $('#edLabel').textContent = 'YOUR CODE (EMPTY EDITOR)';
    $('#whyBox').innerHTML = `<h3>WHY IT WORKS</h3><p class="sub">Hidden in SOLO. Use ? HINT if you get stuck: nudge, then bigger hint, then the answer.</p>`;
  }
}
function drawWhy(code, why, open) {
  const lines = code.split('\n');
  const items = lines.map((l, i) => why && why[i] ? `<li><span class="ln">${esc(l)}</span>${md(why[i])}</li>` : '').join('');
  $('#whyBox').innerHTML = `<details ${open ? 'open' : ''}><summary><h3 style="display:inline">WHY IT WORKS (LINE BY LINE)</h3></summary><ol>${items}</ol></details>`;
}
function drawSymbar() {
  const syms = cur.track === 'sql' ? ['*', ',', "'", '(', ')', '=', ';', '<', '>'] : ['TAB', '(', ')', ':', '"', '=', '[', ']', '{', '}', '+', '_'];
  $('#symbar').innerHTML = '';
  syms.forEach(s => { const b = document.createElement('button'); b.textContent = s;
    b.onclick = () => insertAt(s === 'TAB' ? '    ' : s); $('#symbar').appendChild(b); });
}
function insertAt(t) {
  const ed = $('#editor'); if (ed.readOnly) return;
  const a = ed.selectionStart, b = ed.selectionEnd;
  ed.setRangeText(t, a, b, 'end'); ed.focus();
}
// Tab inserts 4 spaces; Enter keeps indentation (and adds 4 after a colon)
$('#editor').addEventListener('keydown', e => {
  const ed = e.target; if (ed.readOnly) return;
  if (e.key === 'Tab') { e.preventDefault(); insertAt('    '); }
  if (e.key === 'Enter' && cur && cur.track !== 'sql') {
    const before = ed.value.slice(0, ed.selectionStart);
    const line = before.split('\n').pop();
    let ind = line.match(/^\s*/)[0]; if (/:\s*$/.test(line)) ind += '    ';
    e.preventDefault(); insertAt('\n' + ind);
  }
});

/* ---------- run & check ---------- */
function renderTable(res) {
  if (!res.length) return '<span class="sub">(no rows)</span>';
  return res.map(r => `<table class="res"><tr>${r.columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr>` +
    r.values.map(v => `<tr>${v.map(x => `<td>${esc(x === null ? 'NULL' : x)}</td>`).join('')}</tr>`).join('') + '</table>').join('');
}
async function execute(code) {
  if (cur.track === 'sql') {
    const r = await runSQL(cur.setup, code);
    return r.ok ? { ok: true, html: renderTable(r.res), value: JSON.stringify(r.res.map(x => x.values)) }
                : { ok: false, html: '', err: r.err };
  }
  const r = await runPython(code);
  return { ok: r.ok, html: esc(r.out || ''), value: norm(r.out || ''), err: r.err };
}
function showResult(r) {
  let h = r.html || '';
  if (!r.ok) { const help = explainError(r.err); h += `<span class="err">${esc(r.err)}</span>` + (help ? `\n<span class="ok">💡 ${esc(help)}</span>` : ''); }
  $('#output').innerHTML = h || '<span class="sub">(no output: did you forget print?)</span>';
}
let lastError = '';
async function run() {
  sfx.click();
  $('#output').innerHTML = `<span class="sub">RUNNING...${worker || SQL ? '' : ' (first run loads the engine, about 10 seconds)'}</span>`;
  const r = await execute($('#editor').value);
  lastError = r.ok ? '' : r.err; showResult(r); return r;
}
async function expected(code) {
  const k = cur.id + '|' + code;
  if (!(k in expectedCache)) expectedCache[k] = (await execute(code)).value;
  return expectedCache[k];
}
async function check() {
  const code = $('#editor').value;
  if (code.includes('___')) { sfx.lose(); toast('FILL EVERY ___ FIRST'); return; }
  const r = await run(); if (!r.ok) { sfx.lose(); return; }
  const target = phase === 1 ? cur.answer : cur.soloAnswer;
  const want = await expected(target);
  const low = cur.track === 'sql' ? (x => x.toLowerCase()) : (x => x);
  const missing = phase === 2 ? (cur.mustUse || []).filter(w => !low(code).includes(low(w))) : [];
  if (r.value === want && !missing.length) {
    sfx.win();
    $('#output').innerHTML += `\n<span class="ok">✔ CORRECT!</span>`;
    if (phase === 1) { save.phase[cur.id] = Math.max(save.phase[cur.id] || 0, 2); persist(); addXP(5);
      $('#nextPhaseBtn').textContent = 'STEP 3: SOLO ▶'; }
    else { if (!save.done[cur.id]) { save.done[cur.id] = true; persist(); addXP(cur.xp || 20); toast('STAGE CLEAR! +' + (cur.xp || 20) + ' XP', 2200); }
      $('#nextPhaseBtn').textContent = nextStage() ? 'NEXT STAGE ▶' : 'BACK TO MAP'; }
    $('#nextPhaseBtn').classList.remove('hidden');
  } else {
    sfx.lose();
    const why = missing.length ? `It works, but this stage wants you to use: ${missing.join(', ')}` :
      cur.track === 'sql' ? 'Your query ran, but the rows are not the ones asked for (check columns, filter and order).' :
      'Your code ran, but the output is not what was asked for. Compare it with the task, letter by letter.';
    $('#output').innerHTML += `\n<span class="err">✖ NOT YET. ${esc(why)}</span>`;
  }
}
function hint() {
  sfx.click();
  const box = $('#hintBox'); box.hidden = false;
  const ladder = phase === 1
    ? ['The missing pieces are, in some order: ' + (cur.blanks || []).map(b => '`' + b + '`').join('  '), 'FULL ANSWER:\n```' + cur.answer]
    : [...(cur.hints || []), 'FULL ANSWER:\n```' + cur.soloAnswer];
  const step = Math.min(hintStep, ladder.length - 1);
  const label = ['NUDGE', 'BIGGER HINT', 'ANSWER'][Math.min(step + (3 - ladder.length), 2)];
  const txt = ladder[step];
  box.innerHTML = `<h3>HINT ${step + 1}/${ladder.length}: ${label}</h3>` + (txt.includes('```')
    ? `${md(txt.split('```')[0])}<pre class="answer">${esc(txt.split('```')[1])}</pre><p class="sub">Read it, understand each line, then RESET and type it yourself.</p>`
    : md(txt));
  hintStep++;
}

/* ---------- ask (copy for Claude, or free Gemini) ---------- */
function buildContext(q) {
  return `I'm a beginner learning ${cur.track === 'sql' ? 'SQL (SQLite)' : 'Python'} in my practice app.
Stage: ${cur.title} (step ${phase + 1} of 3: ${PHASES[phase]})
Lesson summary: ${cur.learn}
Task: ${phase === 2 ? cur.soloTask : 'Make the code work like the example answer.'}

My code:
${$('#editor').value}

${lastError ? 'Error I got:\n' + lastError + '\n\n' : ''}My question: ${q || '(explain what I am doing wrong)'}

Please explain the logic simply, step by step. Give me a hint first instead of the full answer, unless I ask for it.`;
}
function ask() {
  sfx.click();
  $('#modalCard').innerHTML = `<h2>💬 ASK</h2><p>What is confusing you? Your code and error are added for you.</p>
    <textarea id="askQ" placeholder="e.g. why does the loop stop at 4 and not 5?"></textarea>
    <button id="askGem" class="go">ASK FREE AI (GEMINI)</button><button id="askCopy">COPY FOR CLAUDE</button><button id="askClose" class="small">CLOSE</button>
    <div id="askOut"></div>`;
  $('#modal').classList.remove('hidden');
  $('#askClose').onclick = () => $('#modal').classList.add('hidden');
  $('#askCopy').onclick = async () => {
    const t = buildContext($('#askQ').value);
    try { await navigator.clipboard.writeText(t); toast('COPIED! PASTE INTO CLAUDE'); }
    catch { $('#askOut').innerHTML = `<p>Copy this text:</p><textarea>${esc(t)}</textarea>`; }
  };
  $('#askGem').onclick = async () => {
    const out = $('#askOut');
    if (!save.geminiKey) { out.innerHTML = '<p class="err">No Gemini key yet. Open ⚙ SETTINGS and paste your free key, or use COPY FOR CLAUDE.</p>'; return; }
    out.innerHTML = '<p class="sub">THINKING...</p>';
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(save.model)}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': save.geminiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: 'You are a patient coding tutor for a true beginner. Explain the logic in plain words, short paragraphs, small examples. Prefer hints over full solutions unless asked. Keep answers under 200 words.' }] },
          contents: [{ role: 'user', parts: [{ text: buildContext($('#askQ').value) }] }] }) });
      if (res.status === 429) { out.innerHTML = '<p class="err">Free daily limit reached (or too many questions in a minute). Wait a bit, or press COPY FOR CLAUDE.</p>'; return; }
      const data = await res.json();
      if (!res.ok) { out.innerHTML = `<p class="err">Gemini error: ${esc(data.error?.message || res.status)}</p>`; return; }
      const txt = data.candidates?.[0]?.content?.parts?.map(p => p.text).join('') || '(empty answer)';
      out.innerHTML = `<div class="answer">${md(txt)}</div>`;
    } catch (e) { out.innerHTML = `<p class="err">Could not reach Gemini (offline?). Use COPY FOR CLAUDE.</p>`; }
  };
}

/* ---------- settings ---------- */
function settings() {
  sfx.click();
  $('#modalCard').innerHTML = `<h2>⚙ SETTINGS</h2>
    <p><b>Free Gemini key</b> (for the ASK button). Stored only in this browser, never uploaded anywhere except to Google when you ask.</p>
    <input id="gKey" type="password" value="${esc(save.geminiKey)}" placeholder="paste key">
    <p><b>Gemini model</b></p><input id="gModel" value="${esc(save.model)}">
    <button id="sSave" class="go">SAVE</button>
    <h3>MOVE PROGRESS (PC ⇄ PHONE)</h3>
    <p class="sub">Progress lives in each browser. Copy the code on one device, paste it on the other. Your key is not included.</p>
    <button id="sExport">COPY PROGRESS CODE</button><button id="sImport">PASTE PROGRESS CODE</button>
    <textarea id="sCode" placeholder="progress code"></textarea>
    <button id="sReset" class="small">RESET ALL PROGRESS</button><button id="sClose" class="small">CLOSE</button>`;
  $('#modal').classList.remove('hidden');
  $('#sClose').onclick = () => $('#modal').classList.add('hidden');
  $('#sSave').onclick = () => { save.geminiKey = $('#gKey').value.trim(); save.model = $('#gModel').value.trim() || 'gemini-2.5-flash-lite'; persist(); toast('SAVED'); };
  $('#sExport').onclick = () => { const c = btoa(JSON.stringify({ xp: save.xp, done: save.done, phase: save.phase }));
    $('#sCode').value = c; navigator.clipboard?.writeText(c).then(() => toast('COPIED')).catch(() => {}); };
  $('#sImport').onclick = () => { try { Object.assign(save, JSON.parse(atob($('#sCode').value.trim()))); persist(); drawHud(); drawMap(); $('#modal').classList.add('hidden'); toast('PROGRESS LOADED'); }
    catch { toast('THAT CODE IS NOT VALID'); } };
  $('#sReset').onclick = () => { if ($('#sCode').value.trim().toUpperCase() !== 'RESET') { toast('TYPE RESET IN THE BOX FIRST', 2500); return; }
    save.xp = 0; save.done = {}; save.phase = {}; persist(); drawHud(); drawMap(); $('#modal').classList.add('hidden'); };
}

/* ---------- wiring ---------- */
$('#runBtn').onclick = run;
$('#checkBtn').onclick = check;
$('#hintBtn').onclick = hint;
$('#askBtn').onclick = ask;
$('#setBtn').onclick = settings;
$('#resetBtn').onclick = () => setPhase(phase);
$('#homeBtn').onclick = $('#backBtn').onclick = () => { sfx.click(); drawMap(); };
$('#soundBtn').onclick = () => { save.sound = !save.sound; persist(); drawHud(); sfx.click(); };
$('#continueBtn').onclick = () => { sfx.click(); const n = nextStage(); if (n) openStage(n.id); };
document.querySelectorAll('.phase').forEach(b => b.onclick = () => { sfx.click(); setPhase(+b.dataset.phase); });
$('#nextPhaseBtn').onclick = () => {
  sfx.click();
  if (phase === 0) { save.phase[cur.id] = Math.max(save.phase[cur.id] || 0, 1); persist(); setPhase(1); }
  else if (phase === 1) setPhase(2);
  else { const n = nextStage(); n ? openStage(n.id, 0) : drawMap(); }
};

(async () => {
  drawHud();
  try { await loadLessons(); } catch (e) { $('#tracks').innerHTML = '<p class="err">Could not load lessons. Open the app with START APP.bat, not by double-clicking index.html.</p>'; return; }
  drawMap();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
