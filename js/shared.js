"use strict";
/* Buzzr: constants, DOM helpers and game rules shared by the host, the player and preview mode.
   These are classic scripts, so top-level names are visible to the files loaded after this one. */

const PREFIX = 'buzzr-v1-';               // namespace for peer ids on the public PeerJS broker
const COLORS = ['#ef476f', '#118ab2', '#e09400', '#06a77d'];
const SHAPES = [                          // hexagon, star, circle, bolt (always paired with COLORS[i])
  '<svg viewBox="0 0 32 32"><path d="M16 3 L27.3 9.5 V22.5 L16 29 L4.7 22.5 V9.5 Z" fill="#fff"/></svg>',
  '<svg viewBox="0 0 32 32"><path d="M16 3 L19.8 11.8 L29 12.6 L22 18.8 L24.1 28 L16 23.2 L7.9 28 L10 18.8 L3 12.6 L12.2 11.8 Z" fill="#fff"/></svg>',
  '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="#fff"/></svg>',
  '<svg viewBox="0 0 32 32"><path d="M19 3 L7 18 H15 L12 29 L25 13 H17 Z" fill="#fff"/></svg>'
];
const SHAPE_NAMES = ['Hexagon', 'Star', 'Circle', 'Bolt'];
const TIMES = [5, 10, 15, 20, 30, 45, 60, 90, 120];
const MAX_PLAYERS = 60;
const TYPES = { quiz: 'Quiz', truefalse: 'True / False', multi: 'Multi-select', poll: 'Poll', type: 'Type answer' };
const POINT_LABELS = { 0: 'No points', 1: 'Standard points', 2: 'Double points' };
const AVATARS = ['🐶', '🐱', '🦊', '🐼', '🐨', '🐯', '🦁', '🐸', '🐵', '🐧', '🐙', '🦄',
                 '🐝', '🦋', '🐢', '🐳', '🦖', '🐲', '👽', '🤖', '👻', '🍕', '🚀', '⚽'];
const REACTIONS = ['👏', '😂', '🔥', '😱', '🎉'];
const POWERS = {
  fifty:  { icon: '✂️', name: '50/50',       desc: 'Hide two wrong answers' },
  double: { icon: '💰', name: 'Double Down', desc: '×2 if right, −500 if wrong' },
  freeze: { icon: '❄️', name: 'Time Freeze', desc: '+5 seconds, just for you' },
  shield: { icon: '🛡️', name: 'Shield',      desc: 'A miss won\'t break your streak' }
};
const TEAMS = [
  { name: 'Lime', color: '#a3e635' }, { name: 'Pink', color: '#f472b6' },
  { name: 'Cyan', color: '#22d3ee' }, { name: 'Orange', color: '#fb923c' }
];
const LOGO_MARK = '<svg viewBox="0 0 64 64" aria-hidden="true"><ellipse cx="30" cy="50" rx="24" ry="7" fill="#8f9ab0"/><rect x="6" y="43" width="48" height="7" fill="#8f9ab0"/><ellipse cx="30" cy="43" rx="24" ry="7" fill="#e3e8f1"/><ellipse cx="30" cy="41" rx="17" ry="5" fill="#c9a700"/><path d="M13 41 C13 21 47 21 47 41 Z" fill="#FFD400"/><ellipse cx="24" cy="30" rx="5" ry="3" fill="#fff" opacity=".55"/><g stroke="#FFD400" stroke-width="4" stroke-linecap="round"><path d="M47 18 L53 11"/><path d="M52 27 L61 24"/><path d="M38 13 L40 5"/></g></svg>';

const app = document.getElementById('app');
const fxLayer = document.getElementById('fx');
const reducedMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

/* ---------- DOM ---------- */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'hidden' || k === 'selected') el[k] = !!v;
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
function mount(...nodes) { document.onpaste = null; app.replaceChildren(...nodes); window.scrollTo(0, 0); }
function shape(i) { const s = h('span', { class: 'shape' }); s.innerHTML = SHAPES[i]; return s; }
function brand(extra) { const el = h('div', { class: 'logo' + (extra ? ' ' + extra : '') }); el.innerHTML = LOGO_MARK; el.append('buzzr'); return el; }
/** Read a colour from the active theme's CSS variables. */
function themeColor(name, fallback) { const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); return v || fallback; }
function download(blob, name) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ---------- small utils ---------- */
function uid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); }
function clone(o) { return JSON.parse(JSON.stringify(o)); }
function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
function fmt(n) { return Number(n).toLocaleString('en-US'); }
function signed(n) { return (n < 0 ? '−' : '+') + fmt(Math.abs(n)); }
function rand(a, b) { return a + Math.random() * (b - a); }
function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function slug(s) { return String(s || 'quiz').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'quiz'; }
function baseUrl() { return location.href.split(/[?#]/)[0]; }
function joinUrl(code) { return baseUrl() + '?join=' + code; }
function makeCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
function lsGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } }
function ssGet(k) { try { return sessionStorage.getItem(k); } catch { return null; } }
function ssSet(k, v) { try { sessionStorage.setItem(k, v); return true; } catch { return false; } }
function ssDel(k) { try { sessionStorage.removeItem(k); } catch {} }
/** Case-, accent- and punctuation-insensitive form used to match typed answers ("Lisboa!" = "lisboa"). */
function normText(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); }

/* ---------- CSV ---------- */
function parseCSV(text) {
  text = String(text).replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const count = c => first.split(c).length - 1;
  const delim = count(';') > count(',') ? ';' : count('\t') > count(',') ? '\t' : ',';
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
function csvEscape(v) { const s = String(v == null ? '' : v); return /[",;\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }

/* ---------- quiz model ---------- */
function blankQ(type) {
  const q = { type: type || 'quiz', text: '', answers: ['', '', '', ''], correct: 0, corrects: [0], accepted: [''], time: 20, points: 1, image: null };
  if (q.type === 'truefalse') q.answers = ['True', 'False', '', ''];
  if (q.type === 'poll') q.points = 0;
  return q;
}
function normalizeQuestion(x) {
  x = x && typeof x === 'object' ? x : {};
  const type = Object.prototype.hasOwnProperty.call(TYPES, x.type) ? x.type : 'quiz';
  const src = Array.isArray(x.answers) ? x.answers : [];
  const q = {
    type,
    text: String(x.text || '').slice(0, 240),
    answers: [0, 1, 2, 3].map(i => String(src[i] == null ? '' : src[i]).slice(0, 90)),
    correct: [0, 1, 2, 3].includes(x.correct) ? x.correct : 0,
    corrects: Array.isArray(x.corrects) ? [...new Set(x.corrects.filter(i => [0, 1, 2, 3].includes(i)))].sort() : [],
    accepted: Array.isArray(x.accepted) ? x.accepted.map(a => String(a).slice(0, 60)).filter(a => a.trim()).slice(0, 8) : [],
    time: Number(x.time) > 0 ? Math.min(240, Math.max(1, Math.round(Number(x.time)))) : 20,
    points: [0, 1, 2].includes(x.points) ? x.points : 1,
    image: typeof x.image === 'string' && /^data:image\/(webp|png|jpeg|gif);base64,/.test(x.image) ? x.image : null
  };
  if (type === 'truefalse') { q.answers = ['True', 'False', '', '']; if (q.correct > 1) q.correct = 0; }
  if (type === 'multi' && !q.corrects.length) q.corrects = [q.correct];
  if (type === 'poll') q.points = 0;
  return q;
}
function normalizeQuiz(q, keepId) {
  q = q && typeof q === 'object' ? q : {};
  return {
    id: keepId && q.id ? String(q.id).slice(0, 40) : uid(),
    title: String(q.title || 'Untitled quiz').slice(0, 120),
    shuffle: !!q.shuffle,
    questions: (Array.isArray(q.questions) ? q.questions : []).map(normalizeQuestion)
  };
}
function filled(q) { return q.type === 'type' ? [] : [0, 1, 2, 3].filter(i => q.answers[i].trim()); }
function correctSet(q) { return q.type === 'quiz' || q.type === 'truefalse' ? [q.correct] : q.type === 'multi' ? q.corrects : []; }
function questionProblems(q) {
  const out = [];
  if (!q.text.trim()) out.push('the question text is empty');
  if (q.type === 'type') { if (!q.accepted.some(a => a.trim())) out.push('add at least one accepted answer'); }
  else if (q.type !== 'truefalse' && filled(q).length < 2) out.push('needs at least 2 answers');
  if (q.type === 'quiz' && !q.answers[q.correct].trim()) out.push('the answer marked correct is empty');
  if (q.type === 'multi' && (!q.corrects.length || q.corrects.some(i => !q.answers[i].trim()))) out.push('tick at least one correct answer, and no empty ones');
  return out;
}
function quizProblems(quiz) {
  if (!quiz.questions.length) return ['The quiz has no questions.'];
  return quiz.questions.flatMap((q, i) => questionProblems(q).map(p => 'Q' + (i + 1) + ': ' + p + '.'));
}

/* ---------- rules (the host is the authority; preview mode reuses these) ---------- */
/** Validate a player's answer message for question q. Returns a clean answer or null. */
function validAnswer(q, d) {
  if (!d || typeof d !== 'object') return null;
  if (q.type === 'type') {
    const t = String(d.text == null ? '' : d.text).replace(/\s+/g, ' ').trim().slice(0, 60);
    return t ? { text: t } : null;
  }
  const ok = filled(q);
  if (q.type === 'multi') {
    if (!Array.isArray(d.choices)) return null;
    const c = [...new Set(d.choices.map(Number))].filter(i => ok.includes(i)).sort();
    return c.length ? { choices: c } : null;
  }
  const c = Number(d.choice);
  return ok.includes(c) ? { choice: c } : null;
}
function judge(q, a) {
  if (!a || q.type === 'poll') return false;
  if (q.type === 'type') { const t = normText(a.text); return !!t && q.accepted.some(x => normText(x) === t); }
  if (q.type === 'multi') return (a.choices || []).join(',') === q.corrects.slice().sort().join(',');
  return a.choice === q.correct;
}
function answerLabel(q, a) {
  if (!a) return '';
  if (q.type === 'type') return a.text;
  if (a.choices) return a.choices.map(i => q.answers[i]).join(' + ');
  return q.answers[a.choice] || '';
}
function correctLabel(q) {
  if (q.type === 'type') return q.accepted.filter(a => a.trim()).join(' / ');
  if (q.type === 'poll') return '';
  return correctSet(q).map(i => q.answers[i]).join(' + ');
}
function speedPoints(ms, limit) { return Math.round(1000 * (1 - Math.min(1, Math.max(0, ms / limit)) / 2)); }
/**
 * Score one player's round. a = validated answer or null, ms = time taken, limit = that player's time limit (ms),
 * streak/score = before this question, used = power-up used this question (or null).
 */
function scoreAnswer(q, a, ms, limit, streak, used, score) {
  let result = 'none', gain = 0, bonus = 0, note = '';
  if (q.type === 'poll') return { result: a ? 'poll' : 'none', gain, bonus, streak, note };
  if (a) result = judge(q, a) ? 'correct' : 'wrong';
  if (result === 'correct') {
    streak++;
    if (q.points > 0) {
      let base = speedPoints(ms, limit) * q.points;
      if (used === 'double') { base *= 2; note = '💰 Double Down paid off!'; }
      bonus = Math.min(500, 100 * (streak - 1));
      gain = base + bonus;
    }
  } else {
    if (used === 'shield') note = '🛡️ Shield kept your streak alive';
    else streak = 0;
    if (used === 'double' && q.points > 0) { gain = -Math.min(500, score); note = '💰 Double Down cost you'; }
  }
  return { result, gain, bonus, streak, note };
}
/** What phones are allowed to see of a question. With show = false, phones get shapes only. */
function questionPayload(q, idx, total, show) {
  return {
    t: 'question', idx, total, type: q.type, points: q.points,
    text: show ? q.text : null,
    answers: q.type === 'type' ? null : q.answers.map(a => a.trim() ? (show ? a : '') : null),
    hasImage: !!(show && q.image)
  };
}
