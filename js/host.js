"use strict";
/* ============================== HOST ============================== */
const LS_KEY = 'buzzr.quizzes.v1';
const SETTINGS_KEY = 'buzzr.settings.v1';
const SESSION_KEY = 'buzzr.session.v1';
const STORAGE_LIMIT = 5 * 1024 * 1024;    // ~5 MB of characters per origin in most browsers
const STORAGE_WARN = 4 * 1024 * 1024;
const DEFAULT_SETTINGS = { v: 2, powerups: true, teams: 0, showOnPhones: true, music: true, autoAdvance: 10, volume: 0.7, muted: false };
let quizzes = [];
let game = null;
let settings = loadSettings();

function loadSettings() {
  let s = {}; try { s = JSON.parse(lsGet(SETTINGS_KEY)) || {}; } catch {}
  if (!(s.v >= 2)) { delete s.autoAdvance; s.v = 2; }   // v2 turned auto-advance on (10 s) by default
  return Object.assign({}, DEFAULT_SETTINGS, s);
}
function saveSettings() { lsSet(SETTINGS_KEY, JSON.stringify(settings)); applyAudioSettings(); }
function applyAudioSettings() {
  Sound.setVolume(settings.volume); Sound.setMuted(settings.muted);
  document.querySelectorAll('[data-mute]').forEach(b => { b.textContent = settings.muted ? '🔇' : '🔊'; b.title = (settings.muted ? 'Unmute' : 'Mute') + ' (M)'; });
}
function toggleMute() { settings.muted = !settings.muted; saveSettings(); toast(settings.muted ? '🔇 Sound off' : '🔊 Sound on', 1200); }
function toggleFullscreen() {
  const d = document;
  if (d.fullscreenElement) { if (d.exitFullscreen) d.exitFullscreen(); }
  else if (d.documentElement.requestFullscreen) d.documentElement.requestFullscreen().catch(() => {});
}

/* ---------- storage ---------- */
function loadQuizzes() {
  try { const v = JSON.parse(lsGet(LS_KEY)); if (Array.isArray(v)) return v.filter(x => x && typeof x === 'object').map(q => normalizeQuiz(q, true)); } catch {}
  return null;
}
function saveQuizzes() {
  if (lsSet(LS_KEY, JSON.stringify(quizzes))) { if (storageChars() > STORAGE_WARN) toast('⚠️ Browser storage is nearly full (' + mb(storageChars()) + ' of 5 MB). Remove some images or export a backup.', 5000); return true; }
  modal({ title: 'Storage is full', body: 'This browser could not save your quizzes. Remove some images or old quizzes, and use Export to keep a backup.' });
  return false;
}
function storageChars() {
  let n = 0;
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } } catch {}
  return n;
}
function mb(n) { return (n / 1048576).toFixed(n < 1048576 ? 2 : 1) + ' MB'; }

function hostWarnings() {
  const out = [];
  if (location.protocol === 'file:') out.push(h('div', { class: 'warn' }, '⚠️ You opened this page as a local file. Players can\'t reach a file on your computer — serve it over http(s) (see the README) so the QR code works.'));
  if (typeof Peer === 'undefined') out.push(h('div', { class: 'warn' }, '⚠️ The live-connection library didn\'t load. Check your internet connection or ad blocker, then reload.'));
  return out;
}

function hostMain() {
  if (!accessGranted()) return showAccessGate(hostMain);
  quizzes = loadQuizzes();
  if (!quizzes) { quizzes = [templateQuiz('crypto')]; saveQuizzes(); }
  applyAudioSettings();
  window.addEventListener('beforeunload', e => { if (game && game.phase !== 'final') { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('keydown', onHostKey);
  renderLibrary();
}

/* ============================== LIBRARY ============================== */
function loadSession() { try { const s = JSON.parse(ssGet(SESSION_KEY)); return s && s.code && s.quiz ? s : null; } catch { return null; } }
function renderLibrary() {
  const saved = !game && loadSession();
  const fileIn = h('input', { type: 'file', accept: '.json,.csv,application/json,text/csv', style: 'display:none', onchange: e => { importFile(e.target.files[0]); e.target.value = ''; } });
  const used = storageChars();
  const list = quizzes.length ? quizzes.map(q => {
    const types = [...new Set(q.questions.map(x => TYPES[x.type]))];
    const imgs = q.questions.filter(x => x.image).length;
    return h('div', { class: 'card quiz-card' },
      h('div', { class: 'grow' },
        h('div', { class: 'qc-title' }, q.title || 'Untitled quiz'),
        h('div', { class: 'muted' }, q.questions.length + ' question' + (q.questions.length === 1 ? '' : 's') + (imgs ? ' · ' + imgs + ' image' + (imgs === 1 ? '' : 's') : '') + (q.shuffle ? ' · shuffled' : '')),
        h('div', { class: 'badges' }, types.map(t => h('span', { class: 'badge' }, t)))),
      h('div', { class: 'row' },
        h('button', { class: 'btn yellow', onclick: () => launch(q.id) }, '▶ Launch'),
        h('button', { class: 'btn soft', onclick: () => renderEditor(clone(q)) }, 'Edit'),
        h('button', { class: 'btn soft', onclick: () => { const c = clone(q); c.id = uid(); c.title = (c.title || 'Untitled quiz') + ' (copy)'; quizzes.push(c); saveQuizzes(); renderLibrary(); } }, 'Duplicate'),
        h('button', { class: 'btn danger', onclick: async () => { if (await confirmBox('Delete quiz?', '"' + (q.title || 'Untitled quiz') + '" will be removed from this browser.', 'Delete', true)) { quizzes = quizzes.filter(x => x.id !== q.id); saveQuizzes(); renderLibrary(); } } }, 'Delete')));
  }) : [h('div', { class: 'card muted' }, 'No quizzes yet. Create one or start from a template.')];

  mount(h('div', { class: 'wrap' },
    h('header', { class: 'top' },
      brand(),
      h('div', { class: 'row' },
        h('button', { class: 'btn yellow', onclick: () => renderEditor(normalizeQuiz({ title: '', questions: [blankQ()] })) }, '+ New quiz'),
        h('button', { class: 'btn ghost', onclick: openTemplates }, '✨ Templates'),
        h('button', { class: 'btn ghost', onclick: () => fileIn.click(), title: 'JSON export or CSV (question, a1, a2, a3, a4, correct, time)' }, 'Import'),
        h('button', { class: 'btn ghost', onclick: exportAll, disabled: !quizzes.length }, 'Export'),
        accessLocked() ? h('button', { class: 'btn ghost icon', title: 'Lock: ask for the access code again on this browser', onclick: lockHost }, '🔒') : null,
        fileIn)),
    hostWarnings(),
    saved ? h('div', { class: 'card resume-card' },
      h('div', { class: 'grow' },
        h('div', { class: 'qc-title' }, '⏯ Resume session ' + saved.code + '?'),
        h('div', { class: 'muted' }, '"' + saved.quiz.title + '" was still running in this tab · ' + (saved.players || []).length + ' players · ' + phaseLabel(saved))),
      h('div', { class: 'row' },
        h('button', { class: 'btn yellow', onclick: () => resumeSession(saved) }, 'Resume'),
        h('button', { class: 'btn soft', onclick: () => { ssDel(SESSION_KEY); renderLibrary(); } }, 'Discard'))) : null,
    h('h2', { class: 'section' }, 'Your quizzes'),
    list,
    h('div', { class: 'foot' },
      h('div', { class: 'meter' + (used > STORAGE_WARN ? ' hot' : '') }, h('i', { style: 'width:' + Math.min(100, used / STORAGE_LIMIT * 100).toFixed(1) + '%' })),
      'Storage: ' + mb(used) + ' of ~5 MB. Quizzes are saved in this browser only — use Export to back them up.',
      h('div', { class: 'keys' }, 'Shortcuts while hosting: ', h('kbd', {}, 'Space'), ' next · ', h('kbd', {}, 'S'), ' skip timer · ', h('kbd', {}, 'P'), ' pause · ', h('kbd', {}, 'F'), ' fullscreen · ', h('kbd', {}, 'M'), ' mute'))));
}
function phaseLabel(s) {
  if (s.phase === 'lobby') return 'in the lobby';
  if (s.phase === 'final') return 'finished';
  return 'question ' + (s.qIndex + 1) + ' of ' + s.quiz.questions.length;
}
function openTemplates() {
  const body = h('div', { class: 'tpl-list' }, TEMPLATES.map(t => h('div', { class: 'tpl' },
    h('div', { class: 'grow' }, h('b', {}, t.title), h('div', { class: 'muted' }, t.desc)),
    h('button', { class: 'btn yellow small', onclick: () => {
      const q = templateQuiz(t.key); quizzes.push(q); saveQuizzes();
      const back = document.querySelector('.modal-back'); if (back) back._close(null);
      renderLibrary(); toast('Added "' + q.title + '"');
    } }, '+ Add'))));
  modal({ title: '✨ Starter quizzes', body, actions: [{ label: 'Close', value: null }] });
}
function exportAll() {
  download(new Blob([JSON.stringify({ app: 'buzzr', version: 2, quizzes }, null, 2)], { type: 'application/json' }), 'buzzr-quizzes.json');
}
function importFile(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const text = String(r.result);
      let added;
      if (/\.csv$/i.test(file.name) || !/^\s*[[{]/.test(text)) {
        added = [quizFromCSV(text, file.name.replace(/\.[^.]+$/, ''))];
      } else {
        const data = JSON.parse(text);
        const arr = Array.isArray(data) ? data : Array.isArray(data.quizzes) ? data.quizzes : [data];
        added = arr.filter(x => x && typeof x === 'object').map(q => normalizeQuiz(q));
      }
      added = added.filter(q => q.questions.length);
      if (!added.length) throw new Error('no questions found');
      quizzes.push(...added); saveQuizzes(); renderLibrary();
      toast('Imported ' + added.length + ' quiz' + (added.length === 1 ? '' : 'zes') + ' (' + added.reduce((n, q) => n + q.questions.length, 0) + ' questions).');
    } catch (e) { modal({ title: 'Could not import that file', body: String(e.message || e) + '. Use a Buzzr JSON export, or a CSV with the columns: question, a1, a2, a3, a4, correct, time.' }); }
  };
  r.readAsText(file);
}
/**
 * CSV columns: question, a1, a2, a3, a4, correct, time.
 * correct = 1–4; several numbers ("1;3", "1|3" or "1+3") = multi-select; "poll" = poll;
 * True/False in a1/a2 = true/false; only a1 filled = type answer (alternatives separated by "|").
 */
function quizFromCSV(text, title) {
  const rows = parseCSV(text).filter(r => r.some(c => String(c).trim()));
  if (rows.length && /question|pergunta/i.test(rows[0][0] || '') && !/^\d+$/.test((rows[0][5] || '').trim())) rows.shift();
  const questions = rows.map(r => {
    const [qt, a1, a2, a3, a4, corr, time] = r.map(c => String(c == null ? '' : c).trim());
    const answers = [a1, a2, a3, a4].map(x => x || '');
    const c = (corr || '').toLowerCase();
    const nums = c.split(/[;|+,\s/]+/).map(n => parseInt(n, 10) - 1).filter(i => i >= 0 && i < 4);
    const q = { text: qt, answers, time: Number(time) || 20 };
    const lower = answers.map(a => a.toLowerCase());
    if (c === 'poll') q.type = 'poll';
    else if (answers.filter(Boolean).length === 1 && a1) { q.type = 'type'; q.accepted = a1.split('|').map(s => s.trim()).filter(Boolean); }
    else if (['true', 'verdadeiro', 'v'].includes(lower[0]) && ['false', 'falso', 'f'].includes(lower[1]) && !a3 && !a4) { q.type = 'truefalse'; q.correct = nums[0] === 1 ? 1 : 0; }
    else if (nums.length > 1) { q.type = 'multi'; q.corrects = nums; }
    else { q.type = 'quiz'; q.correct = nums.length ? nums[0] : 0; }
    return q;
  }).filter(q => q.text);
  return normalizeQuiz({ title: title || 'Imported quiz', questions });
}

/* ============================== EDITOR ============================== */
function imageToDataURL(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) return reject(new Error('not an image'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 800 / img.naturalWidth, 1000 / img.naturalHeight);
      const w = Math.max(1, Math.round(img.naturalWidth * k)), hh = Math.max(1, Math.round(img.naturalHeight * k));
      const cv = h('canvas', {}); cv.width = w; cv.height = hh;
      cv.getContext('2d').drawImage(img, 0, 0, w, hh);
      URL.revokeObjectURL(url);
      let out = cv.toDataURL('image/webp', 0.8);
      if (!out.startsWith('data:image/webp')) out = cv.toDataURL('image/jpeg', 0.82);   // Safari has no WebP encoder
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('could not decode')); };
    img.src = url;
  });
}
function changeType(q, t) {
  if (q.type === t) return;
  if (q.type === 'truefalse') { q.answers = q._stash || ['', '', '', '']; delete q._stash; }
  if (t === 'truefalse') { q._stash = q.answers; q.answers = ['True', 'False', '', '']; if (q.correct > 1) q.correct = 0; }
  if (t === 'multi' && !q.corrects.length) q.corrects = [q.correct];
  if (t === 'type' && !q.accepted.length) q.accepted = [''];
  if (t === 'poll') q.points = 0; else if (q.type === 'poll') q.points = 1;
  q.type = t;
}
function renderEditor(d) {
  let active = 0, dragFrom = null;
  const original = JSON.stringify(d);
  d.questions.forEach(q => { if (!q.accepted.length) q.accepted.push(''); });
  const qList = h('div', { class: 'qlist' });
  const clearDrop = () => qList.querySelectorAll('.drop-before,.drop-after').forEach(el => el.classList.remove('drop-before', 'drop-after'));
  function setImage(q, file) {
    imageToDataURL(file).then(url => {
      q.image = url; draw();
      const est = storageChars() + JSON.stringify(d).length - original.length;
      if (est > STORAGE_WARN) toast('⚠️ Images are filling this browser\'s storage (~' + mb(est) + ' of 5 MB).', 5000);
    }).catch(() => toast('Could not read that image.'));
  }
  function marker(q, qi, ai) {
    if (q.type === 'poll') return null;
    if (q.type === 'multi') return h('label', { class: 'correct', title: 'Correct answer' },
      h('input', { type: 'checkbox', checked: q.corrects.includes(ai), onchange: e => { const s = new Set(q.corrects); e.target.checked ? s.add(ai) : s.delete(ai); q.corrects = [...s].sort(); } }), '✓');
    return h('label', { class: 'correct', title: 'Mark as the correct answer' },
      h('input', { type: 'radio', name: 'c-' + qi, checked: q.correct === ai, onchange: () => { q.correct = ai; } }), '✓');
  }
  function answersEditor(q, qi) {
    if (q.type === 'type') return h('div', { class: 'accepted' },
      h('div', { class: 'muted' }, 'Accepted answers. Matching ignores case, accents and punctuation ("Lisboa" = "lisboa").'),
      q.accepted.map((a, ai) => h('div', { class: 'row acc-row' },
        h('input', { type: 'text', value: a, maxlength: '60', placeholder: ai ? 'Also accept…' : 'Correct answer', oninput: e => { q.accepted[ai] = e.target.value; } }),
        q.accepted.length > 1 ? h('button', { class: 'btn small soft', title: 'Remove', onclick: () => { q.accepted.splice(ai, 1); draw(); } }, '✕') : null)),
      q.accepted.length < 8 ? h('button', { class: 'btn small soft', onclick: () => { q.accepted.push(''); draw(); } }, '+ Alternative spelling') : null);
    const slots = q.type === 'truefalse' ? [0, 1] : [0, 1, 2, 3];
    return h('div', { class: 'ans-grid' }, slots.map(ai => h('div', { class: 'ans-edit', style: 'background:' + COLORS[ai] },
      shape(ai),
      q.type === 'truefalse' ? h('span', { class: 'tf-label' }, q.answers[ai])
        : h('input', { type: 'text', value: q.answers[ai], maxlength: '90', placeholder: ai < 2 ? 'Answer ' + (ai + 1) : 'Answer ' + (ai + 1) + ' (optional)', oninput: e => { q.answers[ai] = e.target.value; } }),
      marker(q, qi, ai))));
  }
  function qCard(q, qi) {
    const card = h('div', { class: 'card qedit', onfocusin: () => { active = qi; }, onpointerdown: () => { active = qi; } });
    const handle = h('span', { class: 'handle', title: 'Drag to reorder', 'aria-label': 'Drag to reorder', onpointerdown: () => { card.draggable = true; }, onpointerup: () => { card.draggable = false; } }, '⠿');
    card.addEventListener('dragstart', e => { dragFrom = qi; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(qi)); card.classList.add('dragging'); });
    card.addEventListener('dragend', () => { card.draggable = false; card.classList.remove('dragging'); clearDrop(); dragFrom = null; });
    card.addEventListener('dragover', e => {
      if (dragFrom == null) return;
      e.preventDefault();
      const r = card.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
      clearDrop(); card.classList.add(after ? 'drop-after' : 'drop-before');
    });
    card.addEventListener('drop', e => {
      if (dragFrom == null) return;
      e.preventDefault();
      const r = card.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
      let to = qi + (after ? 1 : 0);
      const [m] = d.questions.splice(dragFrom, 1);
      if (dragFrom < to) to--;
      d.questions.splice(to, 0, m); dragFrom = null; draw();
    });
    const times = TIMES.includes(q.time) ? TIMES : [...TIMES, q.time].sort((a, b) => a - b);
    const fileIn = h('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: e => { const f = e.target.files[0]; if (f) setImage(q, f); } });
    let zone;
    if (q.image) zone = h('div', { class: 'img-zone has' }, h('img', { src: q.image, alt: '' }), h('button', { class: 'btn small danger', onclick: () => { q.image = null; draw(); } }, 'Remove image'));
    else zone = h('div', { class: 'img-zone', tabindex: '0', role: 'button', onclick: () => fileIn.click(),
      onkeydown: e => { if (e.key === 'Enter') fileIn.click(); },
      ondragover: e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); zone.classList.add('over'); } },
      ondragleave: () => zone.classList.remove('over'),
      ondrop: e => { const f = [...e.dataTransfer.files].find(x => /^image\//.test(x.type)); if (f) { e.preventDefault(); e.stopPropagation(); zone.classList.remove('over'); setImage(q, f); } } },
      '🖼️ Drop, paste or click to add an image');
    card.append(
      h('div', { class: 'qhead-row' },
        handle,
        h('b', { class: 'qnum' }, 'Q' + (qi + 1)),
        h('select', { title: 'Question type', onchange: e => { changeType(q, e.target.value); draw(); } },
          Object.entries(TYPES).map(([k, v]) => h('option', { value: k, selected: q.type === k }, v))),
        h('select', { title: 'Time limit', onchange: e => { q.time = Number(e.target.value); } },
          times.map(t => h('option', { value: String(t), selected: q.time === t }, '⏱ ' + t + ' s'))),
        q.type === 'poll' ? null : h('select', { title: 'Points', onchange: e => { q.points = Number(e.target.value); } },
          [1, 2, 0].map(p => h('option', { value: String(p), selected: q.points === p }, p === 2 ? '⚡ Double points' : p === 0 ? 'No points' : 'Standard points'))),
        h('span', { class: 'grow' }),
        h('button', { class: 'btn small soft', title: 'Duplicate question', onclick: () => { d.questions.splice(qi + 1, 0, clone(q)); draw(); } }, '⧉'),
        h('button', { class: 'btn small danger', title: 'Delete question', onclick: () => { d.questions.splice(qi, 1); draw(); } }, '✕')),
      h('textarea', { rows: '2', maxlength: '240', placeholder: 'Type your question…', oninput: e => { q.text = e.target.value; } }, q.text),
      zone, fileIn,
      answersEditor(q, qi),
      h('div', { class: 'muted hint' }, q.type === 'multi' ? 'Tick every correct answer. Players get points only if they pick exactly that set.'
        : q.type === 'poll' ? 'Polls have no correct answer and give no points; the big screen shows the results.'
        : q.type === 'truefalse' ? 'Tick ✓ the right one.' : q.type === 'quiz' ? 'Tick ✓ the correct answer. Answers 3 and 4 are optional.' : ''));
    return card;
  }
  function draw() { qList.replaceChildren(...d.questions.map(qCard)); }
  function cleaned() { const x = normalizeQuiz(d, true); x.title = d.title.trim() || 'Untitled quiz'; return x; }
  const save = () => {
    const x = cleaned();
    const i = quizzes.findIndex(q => q.id === x.id);
    if (i >= 0) quizzes[i] = x; else quizzes.push(x);
    if (saveQuizzes()) renderLibrary();
  };
  const preview = () => {
    const x = cleaned(), probs = quizProblems(x);
    if (probs.length) return modal({ title: 'Fix these first', body: h('ul', {}, probs.map(p => h('li', {}, p))) });
    startPreview(x);
  };
  const cancel = async () => { if (JSON.stringify(d) === original || await confirmBox('Discard changes?', 'Your edits to this quiz will be lost.', 'Discard', true)) renderLibrary(); };
  draw();
  mount(h('div', { class: 'wrap' },
    h('header', { class: 'top' },
      h('h1', {}, 'Edit quiz'),
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost', onclick: preview }, '👀 Preview'),
        h('button', { class: 'btn ghost', onclick: cancel }, 'Cancel'),
        h('button', { class: 'btn yellow', onclick: save }, 'Save'))),
    h('div', { class: 'card' },
      h('input', { type: 'text', class: 'title-in', value: d.title, maxlength: '120', placeholder: 'Quiz title', oninput: e => { d.title = e.target.value; } }),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: d.shuffle, onchange: e => { d.shuffle = e.target.checked; } }), 'Shuffle the answer order each time this quiz is launched')),
    qList,
    h('div', { class: 'card add-bar' }, h('b', {}, 'Add a question:'),
      Object.entries(TYPES).map(([k, v]) => h('button', { class: 'btn soft', onclick: () => { d.questions.push(blankQ(k)); active = d.questions.length - 1; draw(); setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 0); } }, '+ ' + v))),
    h('div', { class: 'center' }, h('button', { class: 'btn yellow big', onclick: save }, 'Save quiz'))));
  document.onpaste = e => {
    const f = [...((e.clipboardData && e.clipboardData.files) || [])].find(x => /^image\//.test(x.type));
    if (!f) return;
    e.preventDefault();
    const q = d.questions[active];
    if (q) setImage(q, f);
  };
}

/* ============================== SESSION / NETWORK ============================== */
function newGame(quiz) {
  return { quiz, code: null, peer: null, players: new Map(), qIndex: -1, phase: 'lobby',
           answers: new Map(), used: new Map(), ext: new Map(), hides: new Map(),
           qStart: 0, qEnd: 0, paused: false, pausedAt: 0, timer: null, autoTimer: null, timeouts: [],
           ui: {}, status: 'Connecting to the relay…', powerLog: [], counts: null, typed: null, teamPrev: {}, finalSent: false };
}
function shuffleAnswers(quiz) {
  for (const q of quiz.questions) {
    if (!['quiz', 'multi', 'poll'].includes(q.type)) continue;
    const items = shuffle(filled(q).map(i => ({ a: q.answers[i], c: q.type === 'quiz' ? i === q.correct : q.corrects.includes(i) })));
    q.answers = [0, 1, 2, 3].map(i => items[i] ? items[i].a : '');
    if (q.type === 'quiz') q.correct = items.findIndex(x => x.c);
    if (q.type === 'multi') q.corrects = items.map((x, i) => x.c ? i : -1).filter(i => i >= 0);
  }
}
function launch(id) {
  const quiz = quizzes.find(q => q.id === id);
  if (!quiz) return;
  const probs = quizProblems(quiz);
  if (probs.length) return modal({ title: 'Fix these before launching', body: h('ul', {}, probs.map(p => h('li', {}, p))) });
  if (typeof Peer === 'undefined') return modal({ title: 'Can\'t connect', body: 'The live-connection library did not load. Check your internet connection and reload the page.' });
  Sound.unlock();
  const q = clone(quiz);
  if (q.shuffle) shuffleAnswers(q);
  game = newGame(q);
  openPeer(0);
  renderLobby();
}
function openPeer(attempt, fixedCode) {
  const code = fixedCode || makeCode();
  const peer = new Peer(PREFIX + code, PEER_OPTIONS);
  const g = game;
  peer.on('open', () => {
    if (game !== g) { peer.destroy(); return; }
    g.peer = peer; g.code = code;
    setHostStatus('Ready — waiting for players.');
    if (g.phase === 'lobby') showJoinInfo();
    persist();
  });
  peer.on('connection', conn => {
    conn.on('data', d => onHostData(conn, d));
    conn.on('close', () => onHostClose(conn));
    conn.on('error', () => onHostClose(conn));
  });
  peer.on('disconnected', () => {
    setHostStatus('Relay connection dropped — reconnecting…');
    setTimeout(() => { if (game === g && !peer.destroyed) { try { peer.reconnect(); } catch {} } }, 1500);
  });
  peer.on('error', err => {
    if (game !== g) return;
    if (err.type === 'unavailable-id') {
      try { peer.destroy(); } catch {}
      if (fixedCode && attempt < 15) { setHostStatus('Reclaiming game code ' + fixedCode + '…'); setTimeout(() => { if (game === g) openPeer(attempt + 1, fixedCode); }, 2000); return; }
      if (!fixedCode && attempt < 5) { openPeer(attempt + 1); return; }
    }
    if (err.type === 'peer-unavailable') return;
    setHostStatus('Connection issue: ' + err.type + (g.code ? '' : ' — try ending the session and launching again.'));
  });
}
function setHostStatus(s) { if (!game) return; game.status = s; if (game.ui.status) game.ui.status.textContent = s; }
function send(p, msg) { try { if (p.conn && p.conn.open) p.conn.send(msg); } catch {} }
function broadcast(fn) { for (const p of game.players.values()) if (p.connected) send(p, fn(p)); }
function cur() { return game.quiz.questions[game.qIndex]; }
function total() { return game.quiz.questions.length; }
function isLast() { return game.qIndex >= total() - 1; }
function later(ms, fn) { const g = game; const t = setTimeout(() => { if (game === g) fn(); }, ms); g.timeouts.push(t); return t; }
function clearLater() { if (game) { game.timeouts.forEach(clearTimeout); game.timeouts = []; } }

function teamCount() { return Math.max(0, Math.min(4, settings.teams | 0)); }
function smallestTeam() {
  const n = teamCount(), c = Array(n).fill(0);
  for (const p of game.players.values()) if (p.team != null && p.team < n) c[p.team]++;
  return c.indexOf(Math.min(...c));
}
function rebalanceTeams() {
  const n = teamCount();
  shuffle([...game.players.values()]).forEach((p, i) => { p.team = n ? i % n : null; });
}
function teamInfo(p) { return teamCount() && p.team != null && p.team < teamCount() ? { name: TEAMS[p.team].name, color: TEAMS[p.team].color } : null; }
function teamRanking() {
  const n = teamCount(), ps = [...game.players.values()];
  const arr = TEAMS.slice(0, n).map((t, id) => {
    const members = ps.filter(p => p.team === id);
    return { id, name: t.name, color: t.color, members, score: members.length ? Math.round(members.reduce((s, p) => s + p.score, 0) / members.length) : 0 };
  }).sort((a, b) => b.score - a.score || a.id - b.id);
  let rank = 0, prev = null;
  arr.forEach((t, i) => { if (t.score !== prev) { rank = i + 1; prev = t.score; } t.rank = rank; });
  return arr;
}
function teamResult(p, tr) {
  if (!tr || p.team == null) return null;
  const t = tr.find(x => x.id === p.team);
  return t ? { name: t.name, color: t.color, rank: t.rank, of: tr.length, score: t.score } : null;
}
function lobbyMsg(p, note, reset) { return { t: 'lobby', name: p.name, avatar: p.avatar, team: teamInfo(p), note, reset: !!reset }; }

function onHostData(conn, d) {
  if (!game || !d || typeof d !== 'object' || typeof d.t !== 'string') return;
  if (d.t === 'join') {
    const pid = String(d.pid || '').slice(0, 40);
    const name = String(d.name || '').replace(/\s+/g, ' ').trim().slice(0, 16);
    const avatar = AVATARS.includes(d.avatar) ? d.avatar : AVATARS[0];
    if (!pid || !name) { try { conn.send({ t: 'reject', reason: 'Please enter a nickname.' }); } catch {} return; }
    let p = game.players.get(pid);
    if (p) {                                  // reconnect of a known player (also after a host reload)
      if (p.conn && p.conn !== conn) { try { p.conn.close(); } catch {} }
      p.conn = conn; p.connected = true; conn.pid = pid;
      if (game.phase === 'lobby') p.avatar = avatar;
    } else {
      const taken = [...game.players.values()].some(x => x.name.toLowerCase() === name.toLowerCase());
      if (taken) { try { conn.send({ t: 'reject', reason: 'That nickname is taken — pick another.' }); } catch {} return; }
      if (game.players.size >= MAX_PLAYERS) { try { conn.send({ t: 'reject', reason: 'This game is full.' }); } catch {} return; }
      if (game.phase === 'final') { try { conn.send({ t: 'reject', reason: 'This game has already finished.' }); } catch {} return; }
      p = { pid, name, avatar, score: 0, streak: 0, team: teamCount() ? smallestTeam() : null,
            powers: game.qIndex >= 0 && settings.powerups ? dealPowers() : [], history: [],
            conn, connected: true, lastReveal: null, lastReact: 0, prevPos: game.players.size, prevScore: 0 };
      game.players.set(pid, p); conn.pid = pid;
      if (game.phase === 'lobby') Sound.pop();
    }
    sendState(p);
    playersChanged();
    persist();
    return;
  }
  const p = game.players.get(conn.pid);
  if (!p || p.conn !== conn) return;
  if (d.t === 'answer') onAnswer(p, d);
  else if (d.t === 'power') onPower(p, d);
  else if (d.t === 'react') {
    const now = Date.now();
    if (!REACTIONS.includes(d.e) || now - p.lastReact < 1000) return;
    p.lastReact = now;
    floatEmoji(d.e);
  }
}
function personalDeadline(pid) { return game.qStart + cur().time * 1000 + (game.ext.get(pid) || 0); }
function onAnswer(p, d) {
  if (game.phase !== 'question' || game.paused || d.idx !== game.qIndex || game.answers.has(p.pid)) return;
  const q = cur();
  const a = validAnswer(q, d);
  if (!a) return;
  const now = Date.now();
  if (now > personalDeadline(p.pid) + 1500) return;   // small grace for network latency
  a.ms = Math.min(now - game.qStart, q.time * 1000 + (game.ext.get(p.pid) || 0));
  game.answers.set(p.pid, a);
  send(p, { t: 'locked', choice: a.choice == null ? null : a.choice, choices: a.choices || null });
  playersChanged();
  persist();
  const active = [...game.players.values()].filter(x => x.connected);
  if (active.length && active.every(x => game.answers.has(x.pid))) later(600, () => { if (game.phase === 'question' && !game.paused) reveal('all'); });
}
function dealPowers() { return shuffle(Object.keys(POWERS)).slice(0, 2); }
function onPower(p, d) {
  const no = reason => send(p, { t: 'powerResult', ok: false, kind: d.kind, reason, powers: p.powers });
  const q = cur();
  const kind = String(d.kind);
  if (!settings.powerups) return no('Power-ups are turned off.');
  if (!POWERS[kind] || !p.powers.includes(kind)) return no('You don\'t have that power-up.');
  if (game.phase !== 'question' || game.paused || d.idx !== game.qIndex) return no('Wait for a question.');
  if (game.answers.has(p.pid)) return no('Use power-ups before answering.');
  if (game.used.has(p.pid)) return no('One power-up per question.');
  let hide = null, remaining = null;
  if (kind === 'fifty') {
    const f = filled(q);
    if (q.type !== 'quiz' || f.length < 3) return no('50/50 works on quiz questions with 3+ answers.');
    const wrong = f.filter(i => i !== q.correct);
    hide = shuffle(wrong).slice(0, Math.min(2, f.length - 2)).sort();
    game.hides.set(p.pid, hide);
  }
  if ((kind === 'double' || kind === 'shield') && q.type === 'poll') return no('Not on a poll.');
  if (kind === 'double' && q.points === 0) return no('This question has no points.');
  if (kind === 'freeze') { game.ext.set(p.pid, 5000); remaining = Math.max(0, personalDeadline(p.pid) - Date.now()); }
  p.powers.splice(p.powers.indexOf(kind), 1);
  game.used.set(p.pid, kind);
  game.powerLog.push({ q: game.qIndex, name: p.name, avatar: p.avatar, kind });
  send(p, { t: 'powerResult', ok: true, kind, powers: p.powers, hide, remaining });
  if (game.ui.stageLog) { const el = h('div', { class: 'logline' }, '⚡ ' + p.name + ' used ' + POWERS[kind].name); game.ui.stageLog.prepend(el); setTimeout(() => el.remove(), 5000); }
  persist();
}
function onHostClose(conn) {
  if (!game || !conn.pid) return;
  const p = game.players.get(conn.pid);
  if (p && p.conn === conn) { p.connected = false; playersChanged(); }
}
function questionMsg(p) {
  const q = cur(), a = game.answers.get(p.pid);
  const now = game.paused ? game.pausedAt : Date.now();
  return Object.assign(questionPayload(q, game.qIndex, total(), settings.showOnPhones), {
    remaining: Math.max(0, personalDeadline(p.pid) - now), paused: game.paused,
    answered: !!a, choice: a && a.choice != null ? a.choice : null, choices: a && a.choices || null,
    powers: settings.powerups ? p.powers : [], used: game.used.get(p.pid) || null, hide: game.hides.get(p.pid) || []
  });
}
function sendQuestion(p) {
  send(p, questionMsg(p));
  const q = cur();
  if (settings.showOnPhones && q.image) send(p, { t: 'image', idx: game.qIndex, src: q.image });
}
function finalMsg(p) {
  const r = ranking(), tr = teamCount() ? teamRanking() : null;
  return { t: 'final', rank: p.rank, of: r.length, score: p.score, avatar: p.avatar, team: teamResult(p, tr),
           podium: r.slice(0, 3).map(x => ({ name: x.name, avatar: x.avatar, score: x.score, rank: x.rank })) };
}
function sendState(p) {
  const ph = game.phase;
  if (ph === 'lobby') send(p, lobbyMsg(p));
  else if (ph === 'intro') send(p, { t: 'banner', text: '2× POINTS' });
  else if (ph === 'question') sendQuestion(p);
  else if (ph === 'reveal' || ph === 'leaderboard') {
    send(p, p.lastReveal || lobbyMsg(p, 'Get ready for the next question!'));
    if (game.autoEnds > Date.now()) send(p, autoMsg());
  }
  else if (ph === 'final') { ranking(); send(p, game.finalSent ? finalMsg(p) : lobbyMsg(p, 'Final results coming up…')); }
}
function playersChanged() {
  if (!game) return;
  if (game.phase === 'lobby') refreshLobbyPlayers();
  else if (game.phase === 'question') updateAnswered();
}
function kick(pid) {
  const p = game.players.get(pid);
  if (!p) return;
  send(p, { t: 'kicked' });
  game.players.delete(pid);
  setTimeout(() => { try { p.conn && p.conn.close(); } catch {} }, 300);
  playersChanged(); persist();
}
function ranking() {
  const arr = [...game.players.values()].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  let rank = 0, prev = null;
  arr.forEach((p, i) => { if (p.score !== prev) { rank = i + 1; prev = p.score; } p.rank = rank; });
  return arr;
}
async function endSession(ask) {
  if (ask && !(await confirmBox('End this session?', 'All players will be disconnected.', 'End session', true))) return;
  if (game) {
    clearInterval(game.timer); clearAuto(); clearLater();
    try { broadcast(() => ({ t: 'ended' })); } catch {}
    const peer = game.peer;
    game = null;
    setTimeout(() => { try { peer && peer.destroy(); } catch {} }, 400);
  }
  ssDel(SESSION_KEY);
  Sound.music(false);
  renderLibrary();
}

/* ---------- persistence: survive a host reload ---------- */
function persist() { if (!game) return; clearTimeout(game.saveT); game.saveT = setTimeout(persistNow, 150); }
function persistNow() {
  if (!game || !game.code) return;
  const now = Date.now();
  const s = {
    v: 2, code: game.code, quiz: game.quiz, phase: game.phase, qIndex: game.qIndex,
    qLeft: game.phase === 'question' || game.phase === 'intro' ? Math.max(0, game.qEnd - (game.paused ? game.pausedAt : now)) : 0,
    answers: [...game.answers], used: [...game.used], ext: [...game.ext], hides: [...game.hides],
    powerLog: game.powerLog, counts: game.counts, typed: game.typed, teamPrev: game.teamPrev, finalSent: game.finalSent,
    players: [...game.players.values()].map(p => ({ pid: p.pid, name: p.name, avatar: p.avatar, score: p.score, streak: p.streak, team: p.team,
      powers: p.powers, history: p.history, lastReveal: p.lastReveal, gain: p.gain, bonus: p.bonus, result: p.result, prevPos: p.prevPos, prevScore: p.prevScore }))
  };
  if (!ssSet(SESSION_KEY, JSON.stringify(s))) { s.quiz = Object.assign({}, s.quiz, { questions: s.quiz.questions.map(q => Object.assign({}, q, { image: null })) }); ssSet(SESSION_KEY, JSON.stringify(s)); }
}
function resumeSession(s) {
  Sound.unlock();
  const g = game = newGame(normalizeQuiz(s.quiz, true));
  g.qIndex = s.qIndex | 0; g.powerLog = s.powerLog || []; g.counts = s.counts; g.typed = s.typed; g.teamPrev = s.teamPrev || {}; g.finalSent = !!s.finalSent;
  for (const x of s.players || []) g.players.set(x.pid, Object.assign({ conn: null, connected: false, lastReact: 0, powers: [], history: [], streak: 0 }, x));
  g.answers = new Map(s.answers || []); g.used = new Map(s.used || []); g.ext = new Map(s.ext || []); g.hides = new Map(s.hides || []);
  g.status = 'Reconnecting with code ' + s.code + '…';
  openPeer(0, s.code);
  g.code = s.code;   // so persist() keeps working while the peer re-registers
  if (s.phase === 'question' || s.phase === 'intro') {
    const q = cur(), now = Date.now(), left = Math.max(5000, Math.min(q.time * 1000, s.qLeft || 0));
    g.phase = 'question'; g.qEnd = now + left; g.qStart = g.qEnd - q.time * 1000; g.paused = true; g.pausedAt = now;
    renderQuestion();
    toast('Session restored and paused. Press Resume (P) when players are back.', 5000);
  } else if (s.phase === 'reveal') { g.phase = 'reveal'; renderReveal(); }
  else if (s.phase === 'leaderboard') renderLeaderboard();
  else if (s.phase === 'final') finish(true);
  else renderLobby();
}

/* ============================== STAGE CHROME ============================== */
function stageBar(label, extra) {
  return h('div', { class: 'stage-top' },
    h('div', { class: 'row' }, brand('small'), label ? h('div', { class: 'pill' }, label) : null),
    h('div', { class: 'row' }, extra,
      h('button', { class: 'btn ghost icon', 'data-mute': '', title: 'Mute (M)', onclick: toggleMute }, settings.muted ? '🔇' : '🔊'),
      h('button', { class: 'btn ghost icon', title: 'Settings', onclick: openSettings }, '⚙️'),
      h('button', { class: 'btn ghost icon', title: 'Fullscreen (F)', onclick: toggleFullscreen }, '⛶'),
      h('button', { class: 'btn ghost small', onclick: () => endSession(true) }, 'End')));
}
function openSettings() {
  if (document.querySelector('.drawer-back')) return;
  const inGame = game && game.phase !== 'lobby';
  const close = () => { back.classList.add('out'); setTimeout(() => back.remove(), 200); document.removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const changed = key => {
    saveSettings();
    if (!game) return;
    if (key === 'music' && game.phase === 'lobby') Sound.music(settings.music);
    if (key === 'teams' && game.phase === 'lobby') { rebalanceTeams(); broadcast(p => lobbyMsg(p)); refreshLobbyPlayers(); }
    persist();
  };
  const toggle = (key, label, desc, disabled) => h('label', { class: 'set-row' + (disabled ? ' off' : '') },
    h('div', { class: 'grow' }, h('b', {}, label), h('div', { class: 'muted' }, desc)),
    h('input', { type: 'checkbox', class: 'switch', checked: settings[key], disabled, onchange: e => { settings[key] = e.target.checked; changed(key); } }));
  const select = (key, label, desc, opts, disabled) => h('label', { class: 'set-row' + (disabled ? ' off' : '') },
    h('div', { class: 'grow' }, h('b', {}, label), h('div', { class: 'muted' }, desc)),
    h('select', { disabled, onchange: e => { settings[key] = Number(e.target.value); changed(key); } }, opts.map(([v, l]) => h('option', { value: String(v), selected: settings[key] === v }, l))));
  const back = h('div', { class: 'drawer-back', onclick: e => { if (e.target === back) close(); } },
    h('aside', { class: 'drawer', role: 'dialog', 'aria-label': 'Session settings' },
      h('div', { class: 'row between' }, h('h2', {}, '⚙️ Settings'), h('button', { class: 'btn soft icon', title: 'Close', onclick: close }, '✕')),
      toggle('powerups', 'Power-ups', 'Each player gets 2 random power-ups per game.', inGame),
      select('teams', 'Teams', 'Auto-balanced. Team score = average of its members.', [[0, 'Off'], [2, '2 teams'], [3, '3 teams'], [4, '4 teams']], inGame),
      toggle('showOnPhones', 'Show answers on phones', 'Off = shapes only; players read the big screen.'),
      select('autoAdvance', 'Auto-advance', 'Reveal → leaderboard → next question.', [[0, 'Off'], [5, 'After 5 s'], [8, 'After 8 s'], [10, 'After 10 s'], [15, 'After 15 s'], [20, 'After 20 s']]),
      toggle('music', 'Lobby music', 'A looping tune while players join.'),
      h('label', { class: 'set-row' }, h('div', { class: 'grow' }, h('b', {}, 'Volume'), h('div', { class: 'muted' }, 'Master volume for all sounds.')),
        h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(settings.volume), oninput: e => { settings.volume = Number(e.target.value); saveSettings(); } })),
      toggle('muted', 'Mute', 'Silence everything (M).'),
      inGame ? h('p', { class: 'muted' }, 'Power-ups and teams can only be changed in the lobby.') : null));
  document.addEventListener('keydown', onKey, true);
  document.body.append(back);
}
function onHostKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = e.target && e.target.tagName || '';
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (e.target && e.target.isContentEditable)) return;
  if (document.querySelector('.modal-back,.preview-back')) return;
  const k = e.key.toLowerCase();
  if (k === 'm') return toggleMute();
  if (k === 'f' && game) return toggleFullscreen();
  if (!game) return;
  if (e.code === 'Space') { e.preventDefault(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); nextAction(); }
  else if (k === 's' && game.phase === 'question') reveal('skip');
  else if (k === 'p') togglePause();
}
function nextAction() {
  const ph = game.phase;
  if (ph === 'lobby') { if (game.ui.start && !game.ui.start.disabled) startGame(); }
  else if (ph === 'reveal') renderLeaderboard();
  else if (ph === 'leaderboard') nextQuestion();
}
/** Auto-advance: count down on the button (number + draining bar), then call fn. "✋ Wait" cancels it for this screen. */
function scheduleAuto(fn, btn) {
  clearAuto();
  const n = settings.autoAdvance | 0;
  if (!n || !btn) return;
  const g = game;
  let left = n;
  const num = h('span', { class: 'auto-n' }, String(left));
  const wait = h('button', { class: 'btn ghost', title: 'Stop the countdown on this screen', onclick: () => clearAuto() }, '✋ Wait');
  btn.append(num);
  btn.classList.add('auto');
  btn.style.setProperty('--auto', n + 's');
  btn.after(wait);
  g.autoUi = { btn, num, wait };
  g.autoLabel = game.phase === 'reveal' ? (isLast() ? 'Final results' : 'Leaderboard') : 'Next question';
  g.autoTotal = n; g.autoEnds = Date.now() + n * 1000;
  broadcast(() => autoMsg());
  g.autoTimer = setInterval(() => {
    if (game !== g) return clearInterval(g.autoTimer);
    left--;
    if (left <= 0) { clearAuto(); fn(); } else num.textContent = String(left);
  }, 1000);
}
function clearAuto() {
  if (!game) return;
  clearInterval(game.autoTimer); game.autoTimer = null;
  const u = game.autoUi; game.autoUi = null;
  if (u) { u.num.remove(); u.wait.remove(); u.btn.classList.remove('auto'); }
  if (game.autoEnds) { game.autoEnds = 0; broadcast(() => ({ t: 'auto', secs: 0 })); }
}
/** Countdown message for phones (seconds left until the host advances on its own). */
function autoMsg() {
  return { t: 'auto', secs: Math.max(0, (game.autoEnds - Date.now()) / 1000), total: game.autoTotal, label: game.autoLabel };
}

/* ============================== LOBBY ============================== */
function renderLobby() {
  game.phase = 'lobby';
  const ui = game.ui = { chips: new Map() };
  ui.qr = h('div', { class: 'qr' }, h('div', { class: 'spinner dark' }));
  ui.url = h('div', { class: 'url' }, '…');
  ui.code = h('div', { class: 'code' }, '·····');
  ui.copy = h('button', { class: 'btn soft small', disabled: true, onclick: () => {
    const u = joinUrl(game.code);
    (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(
      () => { ui.copy.textContent = 'Copied ✓'; setTimeout(() => { ui.copy.textContent = 'Copy link'; }, 1500); },
      () => modal({ title: 'Join link', body: u }));
  } }, 'Copy link');
  ui.cloud = h('div', { class: 'cloud' });
  ui.empty = h('div', { class: 'empty' }, 'Waiting for players to join…');
  ui.count = h('span', { class: 'count-n' }, '0');
  ui.countLbl = h('span', {}, 'players');
  ui.legend = h('div', { class: 'legend' });
  ui.start = h('button', { class: 'btn yellow big', disabled: true, onclick: startGame }, 'Start ▶');
  ui.status = h('div', { class: 'status' }, game.status);
  mount(h('div', { class: 'stage lobby-stage' },
    stageBar(game.quiz.title),
    hostWarnings(),
    h('div', { class: 'lobby' },
      h('div', { class: 'card join-card' },
        h('div', { class: 'join-lbl' }, 'Scan to join'),
        ui.qr,
        h('div', { class: 'join-lbl' }, 'Game code'),
        ui.code,
        ui.url,
        ui.copy),
      h('div', { class: 'lobby-side' },
        h('div', { class: 'counter-row' },
          h('div', { class: 'counter' }, ui.count, ' ', ui.countLbl),
          h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: openSettings }, '⚙️ Settings'), ui.start)),
        ui.legend,
        h('div', { class: 'cloud-wrap' }, ui.empty, ui.cloud),
        ui.status))));
  if (game.code && game.peer) showJoinInfo();
  refreshLobbyPlayers();
  if (settings.music) Sound.music(true);
}
function showJoinInfo() {
  const ui = game.ui; if (!ui.qr) return;
  const u = joinUrl(game.code);
  ui.url.textContent = u.replace(/^https?:\/\//, ''); ui.code.textContent = game.code; ui.copy.disabled = false;
  ui.qr.replaceChildren();
  if (window.QRCode) new QRCode(ui.qr, { text: u, width: 340, height: 340, colorDark: '#111111', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M });
  else ui.qr.textContent = 'QR library failed to load — share the link instead.';
}
function refreshLobbyPlayers() {
  const ui = game.ui; if (!ui.cloud) return;
  const ps = [...game.players.values()];
  ui.count.textContent = String(ps.length);
  ui.countLbl.textContent = ps.length === 1 ? 'player' : 'players';
  ui.start.disabled = !ps.some(p => p.connected);
  ui.empty.hidden = ps.length > 0;
  const seen = new Set();
  for (const p of ps) {
    seen.add(p.pid);
    let c = ui.chips.get(p.pid);
    if (!c) {
      c = h('div', { class: 'chip', style: `--dx:${rand(-16, 16).toFixed(0)}px;--dy:${rand(-12, 12).toFixed(0)}px;--dur:${rand(4.5, 8).toFixed(1)}s;--delay:-${rand(0, 6).toFixed(1)}s` },
        h('span', { class: 'cav' }, p.avatar), h('span', { class: 'nm' }, p.name),
        h('button', { title: 'Remove ' + p.name, 'aria-label': 'Remove ' + p.name, onclick: () => kick(p.pid) }, '✕'));
      ui.chips.set(p.pid, c); ui.cloud.append(c);
    }
    c.querySelector('.cav').textContent = p.avatar;
    c.classList.toggle('off', !p.connected);
    c.title = p.connected ? '' : 'Disconnected';
    const t = teamInfo(p);
    c.classList.toggle('teamed', !!t);
    c.style.setProperty('--team', t ? t.color : '#ffffff');
  }
  for (const [pid, c] of ui.chips) if (!seen.has(pid)) { c.remove(); ui.chips.delete(pid); }
  const n = teamCount();
  ui.legend.replaceChildren(...(n ? TEAMS.slice(0, n).map((t, i) => h('span', { class: 'team-pill', style: '--team:' + t.color }, 'Team ' + t.name + ' · ' + ps.filter(p => p.team === i).length)) : []));
  if (n) ui.legend.append(h('button', { class: 'btn ghost small', onclick: () => { rebalanceTeams(); broadcast(p => lobbyMsg(p)); refreshLobbyPlayers(); persist(); } }, '🔀 Shuffle teams'));
}

/* ============================== GAME FLOW ============================== */
function startGame() {
  Sound.unlock(); Sound.music(false);
  for (const p of game.players.values()) {
    p.score = 0; p.streak = 0; p.lastReveal = null; p.history = []; p.prevPos = 0; p.prevScore = 0;
    p.powers = settings.powerups ? dealPowers() : [];
    if (teamCount() && (p.team == null || p.team >= teamCount())) p.team = smallestTeam();
    if (!teamCount()) p.team = null;
  }
  game.qIndex = -1; game.powerLog = []; game.finalSent = false; game.teamPrev = {};
  nextQuestion();
}
function nextQuestion() {
  clearAuto(); clearLater();
  game.qIndex++;
  if (game.qIndex >= total()) return finish();
  const q = cur();
  game.answers = new Map(); game.used = new Map(); game.ext = new Map(); game.hides = new Map();
  game.paused = false; game.counts = null; game.typed = null;
  if (q.points === 2) {
    game.phase = 'intro';
    broadcast(() => ({ t: 'banner', text: '2× POINTS' }));
    game.ui = {};
    mount(h('div', { class: 'stage' }, stageBar('Question ' + (game.qIndex + 1) + ' of ' + total()),
      h('div', { class: 'intro' }, h('div', { class: 'intro-x' }, '2×'), h('div', { class: 'intro-t' }, 'POINTS'), h('p', {}, 'Double points on this one!'))));
    Sound.whoosh();
    later(2400, () => { if (game.phase === 'intro') beginQuestion(); });
    persist();
    return;
  }
  beginQuestion();
}
function beginQuestion() {
  const q = cur();
  game.phase = 'question';
  game.qStart = Date.now(); game.qEnd = game.qStart + q.time * 1000; game.lastSec = null;
  for (const p of game.players.values()) if (p.connected) sendQuestion(p);
  renderQuestion();
  clearInterval(game.timer);
  game.timer = setInterval(tick, 100);
  tick();
  persist();
}
function ringEl(totalSec) {
  const R = 54, C = 2 * Math.PI * R;
  const el = h('div', { class: 'ring', role: 'timer', 'aria-label': 'Time left' });
  el.innerHTML = `<svg viewBox="0 0 120 120"><circle class="ring-bg" cx="60" cy="60" r="${R}"/><circle class="ring-fg" cx="60" cy="60" r="${R}" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="0" transform="rotate(-90 60 60)"/></svg>`;
  const num = h('div', { class: 'num' }, String(totalSec));
  el.append(num);
  return { el, num, arc: el.querySelector('.ring-fg'), C };
}
function updateRing(leftMs, totalMs) {
  const r = game.ui.ring; if (!r) return;
  const sec = Math.ceil(leftMs / 1000);
  r.arc.style.strokeDashoffset = String(r.C * (1 - leftMs / totalMs));
  r.num.textContent = String(sec);
  r.el.classList.toggle('low', sec <= 5 && leftMs > 0);
}
function tick() {
  if (!game || game.phase !== 'question' || game.paused) return;
  const q = cur(), now = Date.now(), left = Math.max(0, game.qEnd - now);
  updateRing(left, q.time * 1000);
  const sec = Math.ceil(left / 1000);
  if (sec !== game.lastSec) { game.lastSec = sec; if (sec <= 5 && sec > 0) Sound.tick(sec === 1); }
  let deadline = game.qEnd;
  for (const [pid, extra] of game.ext) { const p = game.players.get(pid); if (p && p.connected && !game.answers.has(pid)) deadline = Math.max(deadline, game.qEnd + extra); }
  if (game.ui.freeze) game.ui.freeze.hidden = !(now >= game.qEnd && deadline > game.qEnd);
  if (now >= deadline) reveal('time');
}
function togglePause() {
  if (!game || game.phase !== 'question') return;
  const now = Date.now();
  if (!game.paused) {
    game.paused = true; game.pausedAt = now;
    broadcast(() => ({ t: 'pause' }));
  } else {
    const d = now - game.pausedAt;
    game.qStart += d; game.qEnd += d; game.paused = false;
    broadcast(p => ({ t: 'resume', remaining: Math.max(0, personalDeadline(p.pid) - now) }));
  }
  if (game.ui.veil) game.ui.veil.hidden = !game.paused;
  if (game.ui.pause) game.ui.pause.textContent = game.paused ? '▶ Resume' : '⏸ Pause';
  persist();
}
function typeBadge(q) {
  const t = { quiz: null, truefalse: 'True or false?', multi: 'Pick all that apply', poll: '🗳️ Poll — no points', type: '⌨️ Type your answer' }[q.type];
  return h('div', { class: 'badges stage-badges' },
    t ? h('span', { class: 'badge big' }, t) : null,
    q.points === 2 ? h('span', { class: 'badge big hot' }, '⚡ 2× points') : null,
    q.points === 0 && q.type !== 'poll' ? h('span', { class: 'badge big' }, 'No points') : null);
}
function answerTiles(q, revealMode) {
  if (q.type === 'type') return null;
  const ok = correctSet(q);
  const slots = q.type === 'truefalse' ? [0, 1] : [0, 1, 2, 3];
  return h('div', { class: 'tiles' + (q.type === 'truefalse' ? ' two' : '') }, slots.map((i, n) => q.answers[i].trim()
    ? h('div', { class: 'tile' + (revealMode && q.type !== 'poll' && !ok.includes(i) ? ' dim' : '') + (revealMode ? ' static' : ''), style: 'background:' + COLORS[i] + ';animation-delay:' + (n * 60) + 'ms' },
        shape(i), h('span', { class: 'tt' }, q.answers[i]), revealMode && ok.includes(i) ? h('span', { class: 'ok' }, '✓') : null)
    : null));
}
function renderQuestion() {
  const q = cur();
  const ui = game.ui = {};
  ui.ring = ringEl(q.time);
  ui.answered = h('div', { class: 'answered' });
  ui.freeze = h('div', { class: 'freeze-note', hidden: true }, '❄️ Time Freeze — a few players get +5 s');
  ui.stageLog = h('div', { class: 'stage-log' });
  ui.pause = h('button', { class: 'btn ghost', title: 'Pause (P)', onclick: togglePause }, game.paused ? '▶ Resume' : '⏸ Pause');
  ui.veil = h('div', { class: 'veil', hidden: !game.paused }, h('div', { class: 'veil-in' }, h('div', { class: 'veil-i' }, '⏸'), h('b', {}, 'Paused'), h('button', { class: 'btn yellow big', onclick: togglePause }, '▶ Resume')));
  mount(h('div', { class: 'stage' },
    stageBar('Question ' + (game.qIndex + 1) + ' of ' + total(), [ui.pause, h('button', { class: 'btn ghost', title: 'Skip timer (S)', onclick: () => reveal('skip') }, 'Skip ⏭')]),
    h('div', { class: 'qhead' }, typeBadge(q), h('div', { class: 'qtext' }, q.text)),
    h('div', { class: 'stage-mid' },
      h('div', { class: 'mid-side' }, ui.ring.el, ui.freeze),
      q.image ? h('img', { class: 'qimg', src: q.image, alt: '' }) : h('div', { class: 'mid-fill' }),
      h('div', { class: 'mid-side' }, ui.answered, ui.stageLog)),
    q.type === 'type' ? h('div', { class: 'type-hint' }, '⌨️ Type your answer on your phone') : answerTiles(q, false),
    ui.veil));
  updateRing(Math.max(0, game.qEnd - (game.paused ? game.pausedAt : Date.now())), q.time * 1000);
  updateAnswered();
}
function updateAnswered() {
  const el = game.ui.answered; if (!el) return;
  const n = [...game.players.values()].filter(p => p.connected).length;
  el.replaceChildren(h('b', {}, String(game.answers.size)), h('span', {}, 'of ' + n + ' answered'));
}
function reveal(reason) {
  if (!game || game.phase !== 'question') return;
  clearInterval(game.timer); clearLater();
  if (game.paused) { const d = Date.now() - game.pausedAt; game.qStart += d; game.qEnd += d; game.paused = false; }
  game.phase = 'reveal';
  const q = cur(), counts = [0, 0, 0, 0], typed = new Map();
  ranking().forEach((p, i) => { p.prevPos = i; p.prevScore = p.score; });
  if (teamCount()) { game.teamPrev = {}; teamRanking().forEach((t, i) => { game.teamPrev[t.id] = { pos: i, score: t.score }; }); }
  for (const p of game.players.values()) {
    const a = game.answers.get(p.pid) || null;
    if (a) {
      if (a.choices) a.choices.forEach(i => counts[i]++);
      else if (a.choice != null) counts[a.choice]++;
      else { const k = normText(a.text) || a.text; const e = typed.get(k) || { label: a.text, count: 0, ok: judge(q, a) }; e.count++; typed.set(k, e); }
    }
    const limit = q.time * 1000 + (game.ext.get(p.pid) || 0);
    const r = scoreAnswer(q, a, a ? a.ms : limit, limit, p.streak || 0, game.used.get(p.pid) || null, p.score);
    p.streak = r.streak; p.score += r.gain;
    Object.assign(p, { gain: r.gain, bonus: r.bonus, result: r.result, note: r.note });
    p.history[game.qIndex] = { answer: answerLabel(q, a), correct: q.type === 'poll' ? '' : r.result === 'correct' ? 'yes' : 'no', ms: a ? a.ms : '' };
  }
  game.counts = counts;
  game.typed = [...typed.values()].sort((x, y) => y.count - x.count).slice(0, 8);
  const ranked = ranking(), tr = teamCount() ? teamRanking() : null, last = isLast();
  for (const p of ranked) {
    p.lastReveal = { t: 'reveal', idx: game.qIndex, type: q.type, result: p.result, gain: p.gain, bonus: p.bonus, streak: p.streak, note: p.note,
                     score: p.score, rank: p.rank, of: ranked.length, correctText: correctLabel(q), last, team: teamResult(p, tr) };
    send(p, p.lastReveal);
  }
  if (reason === 'time') { Sound.buzz(); later(650, () => Sound.ding()); } else Sound.ding();
  renderReveal();
  persist();
}
function renderReveal() {
  const q = cur(), counts = game.counts || [0, 0, 0, 0];
  game.ui = {};
  const next = h('button', { class: 'btn yellow big', onclick: renderLeaderboard }, isLast() ? 'Final results ▶' : 'Leaderboard ▶');
  let mid;
  if (q.type === 'type') {
    const rows = game.typed || [];
    const max = Math.max(1, ...rows.map(r => r.count));
    mid = h('div', { class: 'typed' },
      h('div', { class: 'callout' }, '✓ ', correctLabel(q)),
      rows.length ? rows.map((r, n) => h('div', { class: 'typed-row' + (r.ok ? ' ok' : ''), style: 'animation-delay:' + (n * 60) + 'ms' },
        h('span', { class: 'tl' }, r.label), h('span', { class: 'tb' }, h('i', { style: 'width:' + (r.count / max * 100).toFixed(0) + '%' })), h('b', {}, String(r.count))))
        : h('div', { class: 'muted-w' }, 'Nobody answered.'));
  } else {
    const ok = correctSet(q);
    const max = Math.max(1, ...counts);
    const slots = q.type === 'truefalse' ? [0, 1] : [0, 1, 2, 3];
    mid = h('div', { class: 'bars' }, slots.map(i => q.answers[i].trim() ? h('div', { class: 'barcol' + (q.type !== 'poll' && !ok.includes(i) ? ' dim' : '') },
      h('div', { class: 'barlbl' }, shape(i), String(counts[i]), q.type !== 'poll' && ok.includes(i) ? ' ✓' : ''),
      h('div', { class: 'bar', style: 'background:' + COLORS[i] + ';height:' + Math.round(170 * counts[i] / max + 8) + 'px' })) : null));
  }
  mount(h('div', { class: 'stage' },
    stageBar('Question ' + (game.qIndex + 1) + ' of ' + total(), next),
    h('div', { class: 'qhead' }, typeBadge(q), h('div', { class: 'qtext' }, q.text)),
    h('div', { class: 'stage-mid' }, mid),
    answerTiles(q, true)));
  scheduleAuto(renderLeaderboard, next);
}
function lbRow(p, i) {
  const score = h('span', { class: 'sc' }, fmt(p.prevScore == null ? p.score : p.prevScore));
  const t = teamInfo(p);
  const row = h('div', { class: 'lb-row' },
    h('span', { class: 'rk' }, String(p.rank)),
    h('span', { class: 'cav' }, p.avatar),
    h('span', { class: 'nm', style: t ? 'color:' + t.color : '' }, p.name),
    p.streak >= 2 ? h('span', { class: 'streak' }, '🔥 ' + p.streak) : null,
    p.gain ? h('span', { class: 'gain' + (p.gain < 0 ? ' neg' : '') }, signed(p.gain)) : null,
    score);
  row._p = p; row._i = i; row._score = score;
  return row;
}
function renderLeaderboard() {
  if (isLast()) return finish();
  clearAuto();
  game.phase = 'leaderboard';
  game.ui = {};
  const top = ranking().slice(0, 5);
  const rows = top.map(lbRow);
  const log = game.powerLog.filter(x => x.q === game.qIndex);
  const tr = teamCount() ? teamRanking() : null;
  const teamRows = tr ? tr.map(t => {
    const sc = h('span', { class: 'sc' }, fmt(game.teamPrev[t.id] ? game.teamPrev[t.id].score : t.score));
    const row = h('div', { class: 'lb-row team', style: '--team:' + t.color }, h('span', { class: 'rk' }, String(t.rank)), h('span', { class: 'swatch' }),
      h('span', { class: 'nm' }, 'Team ' + t.name, h('small', {}, ' · ' + t.members.length)), sc);
    row._score = sc; row._to = t.score; row._from = game.teamPrev[t.id] ? game.teamPrev[t.id].score : t.score;
    row._prev = game.teamPrev[t.id] ? game.teamPrev[t.id].pos : null;
    return row;
  }) : [];
  const next = h('button', { class: 'btn yellow big', onclick: nextQuestion }, 'Next question ▶');
  mount(h('div', { class: 'stage' },
    stageBar('After question ' + (game.qIndex + 1) + ' of ' + total(), next),
    h('div', { class: 'lb-wrap' + (tr ? ' with-teams' : '') },
      h('div', { class: 'lb' },
        h('h2', {}, 'Leaderboard'),
        h('div', { class: 'lb-list' }, rows.length ? rows : h('div', { class: 'lb-row' }, 'No players')),
        log.length ? h('div', { class: 'plog' }, log.map(x => h('div', {}, '⚡ ', x.avatar + ' ' + x.name, ' used ', h('b', {}, POWERS[x.kind].icon + ' ' + POWERS[x.kind].name)))) : null),
      tr ? h('div', { class: 'lb' }, h('h2', {}, 'Teams'), h('div', { class: 'lb-list' }, teamRows)) : null)));
  flipRows(rows, r => r._p.prevPos, r => [r._p.prevScore, r._p.score]);
  if (teamRows.length) flipRows(teamRows, r => r._prev, r => [r._from, r._to]);
  scheduleAuto(nextQuestion, next);
}
/** FLIP: draw rows at their previous rank, then glide to the new one while the score counts up. */
function flipRows(rows, prevOf, scoresOf) {
  if (!rows.length) return;
  const pitch = rows.length > 1 ? rows[1].offsetTop - rows[0].offsetTop : rows[0].offsetHeight + 10;
  rows.forEach((row, i) => {
    const prev = prevOf(row);
    const from = prev == null ? i : Math.min(prev, rows.length);
    if (from !== i && !reducedMotion.matches) { row.style.transition = 'none'; row.style.transform = 'translateY(' + ((from - i) * pitch) + 'px)'; }
  });
  later(550, () => {
    rows.forEach(row => {
      row.style.transition = 'transform .9s cubic-bezier(.2,.8,.2,1)'; row.style.transform = '';
      row.classList.add('moved');
      const [a, b] = scoresOf(row);
      countUp(row._score, a == null ? b : a, b, 1000);
    });
  });
}
function finish(instant) {
  clearInterval(game.timer); clearAuto(); clearLater();
  game.phase = 'final';
  game.ui = {};
  Sound.music(false);
  const r = ranking(), tr = teamCount() ? teamRanking() : null;
  const top = (tr || r).slice(0, 3).map(x => ({ name: tr ? 'Team ' + x.name : x.name, avatar: tr ? '' : x.avatar, score: x.score, color: tr ? x.color : null }));
  const order = [1, 0, 2];                         // 2nd, 1st, 3rd from left to right
  const heights = [170, 240, 120], medals = ['🥈', '🥇', '🥉'], colors = ['#118ab2', '#e09400', '#ef476f'];
  const pods = order.map((idx, slot) => {
    const x = top[idx];
    if (!x) return h('div', { class: 'pod empty' });
    return h('div', { class: 'pod hidden', 'data-place': String(idx + 1) },
      x.avatar ? h('div', { class: 'pav' }, x.avatar) : h('div', { class: 'pav swatch-big', style: 'background:' + x.color }),
      h('div', { class: 'pn', style: x.color ? 'color:' + x.color : '' }, x.name),
      h('div', { class: 'pb', style: 'height:' + heights[slot] + 'px;background:' + colors[slot] },
        h('div', { class: 'pp' }, medals[slot]), h('div', { class: 'ps' }, fmt(x.score) + ' pts')));
  });
  const rest = h('div', { class: 'lb rest hidden' },
    tr ? h('h2', {}, 'Top players') : null,
    (tr ? r : r.slice(3)).slice(0, tr ? 10 : 12).map(p => h('div', { class: 'lb-row small' },
      h('span', { class: 'rk' }, String(p.rank)), h('span', { class: 'cav' }, p.avatar), h('span', { class: 'nm', style: teamInfo(p) ? 'color:' + teamInfo(p).color : '' }, p.name), h('span', { class: 'sc' }, fmt(p.score)))));
  const drum = h('div', { class: 'drum', hidden: true }, '🥁 …and the winner is…');
  mount(h('div', { class: 'stage' },
    stageBar(game.quiz.title + ' — final results', [
      h('button', { class: 'btn ghost', onclick: downloadCSV }, '⬇ Results (CSV)'),
      h('button', { class: 'btn yellow', onclick: playAgain }, 'Play again')]),
    h('h1', { class: 'final-title' }, tr ? '🏆 Team podium' : '🏆 Podium'),
    h('div', { class: 'podium' }, pods),
    drum,
    rest));
  const show = place => { const el = app.querySelector('.pod[data-place="' + place + '"]'); if (el) el.classList.remove('hidden'); };
  const sendFinal = () => { game.finalSent = true; ranking(); for (const p of game.players.values()) send(p, finalMsg(p)); persist(); };
  if (instant || reducedMotion.matches) { [3, 2, 1].forEach(show); rest.classList.remove('hidden'); sendFinal(); return; }
  later(700, () => { show(3); Sound.whoosh(); });
  later(1900, () => { show(2); Sound.whoosh(); });
  later(3000, () => { drum.hidden = false; Sound.drumroll(2.2); });
  later(5300, () => { drum.hidden = true; show(1); Sound.fanfare(); confetti(150); sendFinal(); });
  later(6300, () => rest.classList.remove('hidden'));
  persist();
}
function downloadCSV() {
  const qs = game.quiz.questions, r = ranking(), tc = teamCount();
  const head = ['Rank', 'Player', 'Score', ...(tc ? ['Team'] : []), ...qs.flatMap((q, i) => ['Q' + (i + 1) + ' answer', 'Q' + (i + 1) + ' correct', 'Q' + (i + 1) + ' ms'])];
  const rows = r.map(p => [p.rank, p.name, p.score, ...(tc ? [p.team != null ? TEAMS[p.team].name : ''] : []),
    ...qs.flatMap((q, i) => { const x = (p.history || [])[i] || {}; return [x.answer == null ? '' : x.answer, x.correct == null ? '' : x.correct, x.ms == null ? '' : x.ms]; })]);
  const qrow = ['', 'Question →', '', ...(tc ? [''] : []), ...qs.flatMap(q => [q.text, TYPES[q.type], ''])];
  const csv = '\uFEFF' + [head, qrow, ...rows].map(row => row.map(csvEscape).join(',')).join('\r\n');
  download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'buzzr-' + slug(game.quiz.title) + '-results.csv');
}
function playAgain() {
  clearLater();
  for (const [pid, p] of game.players) {
    if (!p.connected) game.players.delete(pid);
    else { p.score = 0; p.streak = 0; p.lastReveal = null; p.history = []; p.powers = []; }
  }
  game.qIndex = -1; game.finalSent = false; game.powerLog = [];
  renderLobby();
  broadcast(p => lobbyMsg(p, 'New round! Waiting for the host to start…', true));
  persist();
}
