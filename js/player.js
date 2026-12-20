"use strict";
/* ============================== PLAYER (phone) ==============================
   Also used by the editor's preview mode: there P.root points at the preview frame and P.preview
   receives outgoing messages instead of the network. */
const P = {
  peer: null, conn: null, code: '', name: '', avatar: '', pid: '', team: null,
  welcomed: false, kicked: false, ended: false, retries: 0, joinTimer: null, tickTimer: null,
  q: null, endsAt: 0, paused: false, pauseLeft: 0, answeredIdx: -1, lockedChoice: null,
  powers: [], used: null, hide: [], image: null, sel: [], lastReact: 0, auto: null, autoTimer: null,
  fromUrl: false, root: null, preview: null
};
const MAX_RETRIES = 8;

function playerMain(code) {
  P.code = code.replace(/[^A-Z0-9]/g, '').slice(0, 6);
  P.fromUrl = !!P.code;
  P.name = lsGet('buzzr.name') || '';
  const av = lsGet('buzzr.avatar');
  P.avatar = AVATARS.includes(av) ? av : pick(AVATARS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && P.welcomed && !(P.conn && P.conn.open) && !P.kicked && !P.ended) connect();
  });
  showJoin();
}
function out(msg) {
  if (P.preview) { P.preview.onMsg(msg); return; }
  try { if (P.conn && P.conn.open) P.conn.send(msg); } catch {}
}
function mountP(...nodes) {
  clearInterval(P.tickTimer);
  const el = h('div', { class: 'phone' }, ...nodes);
  if (P.root) P.root.replaceChildren(el); else mount(el);
  return el;
}
function plogo() { return brand('centered plogo'); }

/* ---------- join ---------- */
function showJoin(error) {
  const codeIn = h('input', { class: 'big-in', placeholder: 'Game code', maxlength: '6', value: P.code, autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Game code' });
  const nameIn = h('input', { class: 'big-in', placeholder: 'Nickname', maxlength: '16', value: P.name, autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Nickname' });
  const msg = h('div', {});
  if (error) msg.append(h('div', { class: 'err' }, error));
  const grid = h('div', { class: 'avatars', role: 'radiogroup', 'aria-label': 'Choose an avatar' }, AVATARS.map(a =>
    h('button', { type: 'button', class: 'avatar-btn' + (a === P.avatar ? ' sel' : ''), role: 'radio', 'aria-checked': String(a === P.avatar), 'aria-label': 'Avatar ' + a,
      onclick: () => {
        P.avatar = a;
        grid.querySelectorAll('.avatar-btn').forEach(b => { const on = b.textContent === a; b.classList.toggle('sel', on); b.setAttribute('aria-checked', String(on)); });
      } }, a)));
  const go = e => {
    e.preventDefault();
    const code = codeIn.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const name = nameIn.value.replace(/\s+/g, ' ').trim();
    msg.replaceChildren();
    if (!code) { msg.append(h('div', { class: 'err' }, 'Enter the game code.')); return; }
    if (!name) { msg.append(h('div', { class: 'err' }, 'Choose a nickname.')); nameIn.focus(); return; }
    if (typeof Peer === 'undefined') { msg.append(h('div', { class: 'err' }, 'Could not load the game library. Check your connection and reload.')); return; }
    P.code = code; P.name = name.slice(0, 16);
    lsSet('buzzr.name', P.name); lsSet('buzzr.avatar', P.avatar);
    const key = 'buzzr.pid.' + code;
    P.pid = ssGet(key) || uid(); ssSet(key, P.pid);
    P.kicked = false; P.ended = false; P.retries = 0;
    connect();
  };
  mountP(plogo(),
    h('form', { class: 'pform', onsubmit: go },
      P.fromUrl ? h('div', { class: 'joining' }, 'Joining game ', h('b', {}, P.code)) : codeIn,
      nameIn,
      h('div', { class: 'lbl' }, 'Pick your avatar'),
      grid, msg,
      h('button', { class: 'btn yellow big', type: 'submit' }, 'Join ▶')));
  setTimeout(() => (P.fromUrl || P.code ? nameIn : codeIn).focus(), 50);
}
function showBusy(title, sub) {
  mountP(plogo(), h('div', { class: 'pcenter' }, h('div', { class: 'spinner' }), h('h2', {}, title), sub ? h('p', {}, sub) : null));
}

/* ---------- connection ---------- */
function cleanupPeer() {
  clearTimeout(P.joinTimer);
  const old = P.peer;
  P.peer = null; P.conn = null;
  try { old && old.destroy(); } catch {}
}
function connect() {
  cleanupPeer();
  P.welcomed = false;
  showBusy(P.retries ? 'Reconnecting…' : 'Joining…', 'Game ' + P.code);
  const peer = new Peer(PEER_OPTIONS);
  P.peer = peer;
  P.joinTimer = setTimeout(() => {
    if (P.peer !== peer || P.welcomed) return;
    const reason = joinFailureReason(peer);
    cleanupPeer(); lost(reason);
  }, 20000);
  peer.on('open', () => {
    if (P.peer !== peer) return;
    const conn = peer.connect(PREFIX + P.code, { reliable: true });
    P.conn = conn;
    conn.on('open', () => conn.send({ t: 'join', pid: P.pid, name: P.name, avatar: P.avatar }));
    conn.on('data', d => { if (P.conn === conn) onPlayerData(d); });
    conn.on('close', () => onConnLost(conn));
    conn.on('error', () => onConnLost(conn));
  });
  peer.on('error', err => {
    if (P.peer !== peer) return;
    if (err.type === 'peer-unavailable') {
      cleanupPeer();
      if (P.retries > 0) lost('The game is not reachable right now.');
      else { P.fromUrl = false; showJoin('Game "' + P.code + '" not found. Check the code — the host must have the game open.'); }
      return;
    }
    if (P.welcomed) onConnLost(P.conn); else { cleanupPeer(); lost('Connection problem (' + err.type + ').'); }
  });
}
/** Explain where a join attempt got stuck, so the player (and host) know what to try. */
function joinFailureReason(peer) {
  if (!peer.open) return 'Could not reach the Buzzr connection service. Check that this phone is online.';
  const pc = P.conn && P.conn.peerConnection;
  const ice = pc && pc.iceConnectionState;
  if (ice === 'failed' || ice === 'checking' || ice === 'disconnected') return 'Found the game, but this network blocked the connection to the host. Try switching between Wi-Fi and mobile data.';
  return 'Could not reach the game. Make sure the host still has the game open on screen.';
}
function onConnLost(conn) {
  if (conn !== P.conn || P.kicked || P.ended) return;
  cleanupPeer();
  lost();
}
function lost(reason) {
  if (P.kicked || P.ended) return;
  if (P.retries < MAX_RETRIES && (P.welcomed || P.retries > 0 || reason === undefined)) {
    P.retries++;
    showBusy('Reconnecting…', 'Hang on, trying to get you back in.');
    setTimeout(() => { if (!P.kicked && !P.ended && !(P.conn && P.conn.open)) connect(); }, Math.min(4000, 1200 * P.retries));
    return;
  }
  mountP(plogo(), h('div', { class: 'pcenter' },
    h('h2', {}, 'Connection lost'),
    h('p', {}, (reason || 'We lost the connection to the game.') + ' Your score is kept if you rejoin with this browser tab.'),
    h('button', { class: 'btn yellow big', onclick: () => { P.retries = 0; connect(); } }, 'Rejoin'),
    h('button', { class: 'btn ghost', onclick: () => { P.retries = 0; showJoin(); } }, 'Change code or name')));
}

/* ---------- messages from the host ---------- */
function onPlayerData(d) {
  if (!d || typeof d !== 'object') return;
  if (['lobby', 'banner', 'question', 'locked', 'reveal', 'final'].includes(d.t)) { P.welcomed = true; P.retries = 0; clearTimeout(P.joinTimer); }
  if (['lobby', 'banner', 'question', 'final', 'kicked', 'ended'].includes(d.t)) { P.auto = null; clearInterval(P.autoTimer); }
  switch (d.t) {
    case 'auto': setAuto(d); break;
    case 'reject': cleanupPeer(); showJoin(String(d.reason || 'Could not join.')); break;
    case 'lobby': P.team = d.team || null; if (d.reset) P.answeredIdx = -1; showWaiting(d.note); break;
    case 'banner': showBanner(String(d.text || '')); break;
    case 'question': showQuestion(d); break;
    case 'image': onImage(d); break;
    case 'locked': if (P.q && P.answeredIdx !== P.q.idx) { P.answeredIdx = P.q.idx; P.lockedChoice = d; showLocked(); } break;
    case 'pause': setPaused(true); break;
    case 'resume': setPaused(false, Number(d.remaining) || 0); break;
    case 'powerResult': onPowerResult(d); break;
    case 'reveal': showReveal(d); break;
    case 'final': showFinal(d); break;
    case 'kicked': P.kicked = true; cleanupPeer(); showEnd('You were removed', 'The host removed you from this session.'); break;
    case 'ended': P.ended = true; cleanupPeer(); showEnd('Game over', 'The host closed the session. Thanks for playing!'); break;
  }
}

/* ---------- shared bits ---------- */
function reactBar() {
  if (P.preview) return null;
  return h('div', { class: 'reacts', 'aria-label': 'Send a reaction' }, REACTIONS.map(e => h('button', { class: 'react', type: 'button', 'aria-label': 'React ' + e, onclick: ev => {
    const now = Date.now();
    if (now - P.lastReact < 1000) return;
    P.lastReact = now;
    out({ t: 'react', e });
    const b = ev.currentTarget; b.classList.remove('sent'); void b.offsetWidth; b.classList.add('sent');
  } }, e)));
}
function teamTag() { return P.team ? h('div', { class: 'teamtag', style: '--team:' + P.team.color }, 'Team ' + P.team.name) : null; }
function showWaiting(note) {
  mountP(plogo(), h('div', { class: 'pcenter' },
    h('div', { class: 'bigav' }, P.avatar),
    h('h2', {}, 'You\'re in, ' + P.name + '!'),
    teamTag(),
    h('p', {}, note || 'See your name on the big screen? Waiting for the host to start…'),
    h('div', { class: 'dots' }, h('i'), h('i'), h('i'))),
    reactBar());
}
function showBanner(text) {
  mountP(h('div', { class: 'pcenter' }, h('div', { class: 'pbanner' }, text), h('p', {}, 'Get ready…')));
}
function showEnd(title, sub) {
  mountP(plogo(), h('div', { class: 'pcenter' }, h('h2', {}, title), h('p', {}, sub),
    h('button', { class: 'btn ghost', onclick: () => { P.kicked = false; P.ended = false; P.retries = 0; showJoin(); } }, 'Join another game')));
}

/* ---------- question ---------- */
function timeLeft() { return P.paused ? P.pauseLeft : Math.max(0, P.endsAt - Date.now()); }
function startPTimer(el) {
  const upd = () => { const s = Math.ceil(timeLeft() / 1000); el.textContent = P.paused ? '⏸' : s + 's'; el.classList.toggle('low', s <= 5 && !P.paused); };
  upd(); P.tickTimer = setInterval(upd, 250);
}
function questionHeader() {
  const t = h('span', { class: 'ptimer' });
  const q = P.q;
  const badge = q.points === 2 ? h('span', { class: 'pbadge hot' }, '2×') : q.points === 0 && q.type !== 'poll' ? h('span', { class: 'pbadge' }, 'No points') : q.type === 'poll' ? h('span', { class: 'pbadge' }, 'Poll') : null;
  return [h('div', { class: 'ptop' }, h('span', {}, 'Q ' + (q.idx + 1) + '/' + q.total), badge, t), t];
}
function showQuestion(d) {
  if (!P.q || P.q.idx !== d.idx) { P.sel = []; P.lockedChoice = null; }
  if (P.image && P.image.idx !== d.idx) P.image = null;
  P.q = d;
  P.endsAt = Date.now() + Number(d.remaining || 0);
  P.paused = !!d.paused; P.pauseLeft = Number(d.remaining || 0);
  P.powers = Array.isArray(d.powers) ? d.powers.filter(k => POWERS[k]) : [];
  P.used = d.used || null;
  P.hide = Array.isArray(d.hide) ? d.hide : [];
  if (d.answered) { P.answeredIdx = d.idx; P.lockedChoice = { choice: d.choice, choices: d.choices }; return showLocked(); }
  if (P.answeredIdx === d.idx) return showLocked();
  renderPQuestion();
}
function onImage(d) {
  if (!P.q || d.idx !== P.q.idx || typeof d.src !== 'string' || !/^data:image\//.test(d.src)) return;
  P.image = { idx: d.idx, src: d.src };
  const box = (P.root || app).querySelector('.pimg');
  if (box) box.replaceChildren(h('img', { src: d.src, alt: '' }));
}
function powerBar() {
  if (!P.powers.length && !P.used) return null;
  const q = P.q;
  const usable = k => !P.used && !(k === 'fifty' && (q.type !== 'quiz' || filledCount() < 3)) && !((k === 'double' || k === 'shield') && (q.type === 'poll' || (k === 'double' && q.points === 0)));
  return h('div', { class: 'powers' },
    P.used ? h('div', { class: 'pw-used' }, POWERS[P.used].icon + ' ' + POWERS[P.used].name + ' active') : null,
    P.powers.map(k => h('button', { type: 'button', class: 'pw', disabled: !usable(k), title: POWERS[k].desc,
      onclick: ev => { ev.currentTarget.disabled = true; out({ t: 'power', idx: q.idx, kind: k }); } },
      h('span', { class: 'pw-i' }, POWERS[k].icon), h('span', {}, POWERS[k].name))));
}
function filledCount() { return (P.q.answers || []).filter(a => a != null).length; }
function canAnswer() { return P.q && P.answeredIdx !== P.q.idx && !P.paused && timeLeft() > -500; }
function sendAnswer(payload) {
  if (!canAnswer()) return;
  P.answeredIdx = P.q.idx;
  P.lockedChoice = payload;
  out(Object.assign({ t: 'answer', idx: P.q.idx }, payload));
  buzzPhone(30);
  showLocked();
}
function renderPQuestion() {
  const q = P.q;
  const [head, t] = questionHeader();
  const parts = [head, powerBar()];
  if (q.text) parts.push(h('div', { class: 'pqtext' }, q.text));
  else if (q.type !== 'type') parts.push(h('div', { class: 'pqhint' }, 'Look at the big screen 👀'));
  parts.push(h('div', { class: 'pimg' }, P.image && P.image.idx === q.idx ? h('img', { src: P.image.src, alt: '' }) : null));
  if (q.type === 'type') {
    const inp = h('input', { class: 'big-in', maxlength: '60', placeholder: 'Type your answer', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Your answer' });
    parts.push(h('form', { class: 'ptype', onsubmit: e => { e.preventDefault(); const v = inp.value.trim(); if (v) sendAnswer({ text: v }); } },
      q.text ? null : h('div', { class: 'pqhint' }, 'Read the question on the big screen'),
      inp, h('button', { class: 'btn yellow big', type: 'submit' }, 'Submit')));
    setTimeout(() => inp.focus(), 60);
  } else {
    const multi = q.type === 'multi';
    const btns = (q.answers || []).map((a, i) => a == null ? null : h('button', {
      type: 'button', class: 'pans' + (P.hide.includes(i) ? ' gone' : '') + (P.sel.includes(i) ? ' on' : ''), style: 'background:' + COLORS[i] + ';animation-delay:' + (i * 60) + 'ms',
      disabled: P.hide.includes(i), 'aria-label': (a || SHAPE_NAMES[i]) + (multi ? ' (toggle)' : ''), 'aria-pressed': multi ? String(P.sel.includes(i)) : null,
      onclick: ev => {
        if (!multi) return sendAnswer({ choice: i });
        const s = new Set(P.sel); s.has(i) ? s.delete(i) : s.add(i); P.sel = [...s].sort();
        ev.currentTarget.classList.toggle('on', s.has(i)); ev.currentTarget.setAttribute('aria-pressed', String(s.has(i)));
        submit.disabled = !P.sel.length;
      } }, shape(i), a ? h('span', {}, a) : null, multi ? h('span', { class: 'tick' }, '✓') : null));
    const grid = h('div', { class: 'pans-grid' + (q.type === 'truefalse' ? ' two' : '') }, btns);
    parts.push(grid);
    const submit = h('button', { class: 'btn yellow big psubmit', disabled: !P.sel.length, onclick: () => sendAnswer({ choices: P.sel.slice() }) }, 'Submit');
    if (multi) parts.push(h('div', { class: 'pqhint small' }, 'Pick all that apply'), submit);
  }
  mountP(...parts);
  if (P.paused) setPaused(true);
  startPTimer(t);
}
function onPowerResult(d) {
  if (!P.q) return;
  if (!d.ok) { toast(String(d.reason || 'That power-up can\'t be used now.')); if (P.answeredIdx !== P.q.idx) renderPQuestion(); return; }
  P.powers = Array.isArray(d.powers) ? d.powers : P.powers;
  P.used = d.kind;
  if (Array.isArray(d.hide)) P.hide = d.hide;
  if (d.remaining != null) { if (P.paused) P.pauseLeft = Number(d.remaining); else P.endsAt = Date.now() + Number(d.remaining); }
  toast(POWERS[d.kind].icon + ' ' + POWERS[d.kind].name + (d.kind === 'freeze' ? ': +5 s!' : ' activated'));
  buzzPhone(20);
  if (P.answeredIdx !== P.q.idx) renderPQuestion();
}
function showLocked() {
  if (!P.q) return showWaiting();
  const [head, t] = questionHeader();
  const c = P.lockedChoice || {};
  const idxs = Array.isArray(c.choices) ? c.choices : [0, 1, 2, 3].includes(c.choice) ? [c.choice] : [];
  mountP(head, h('div', { class: 'pcenter' },
    idxs.length ? h('div', { class: 'lockrow' }, idxs.map(i => h('div', { class: 'lockshape', style: 'background:' + COLORS[i] }, shape(i))))
      : c.text ? h('div', { class: 'locktext' }, '“' + c.text + '”') : h('div', { class: 'bigav' }, '📨'),
    h('h2', {}, 'Answer locked in!'),
    P.used ? h('p', {}, POWERS[P.used].icon + ' ' + POWERS[P.used].name + ' is active') : null,
    h('p', {}, 'Waiting for the others…')));
  if (P.paused) setPaused(true);
  startPTimer(t);
}
function setPaused(on, remaining) {
  const root = P.root || app;
  if (on) {
    if (!P.paused) P.pauseLeft = Math.max(0, P.endsAt - Date.now());
    P.paused = true;
    if (!root.querySelector('.pveil')) { const ph = root.querySelector('.phone'); if (ph) ph.append(h('div', { class: 'pveil' }, h('div', {}, '⏸'), h('b', {}, 'Paused'), h('span', {}, 'The host paused the game'))); }
  } else {
    P.paused = false;
    if (remaining != null) P.endsAt = Date.now() + remaining;
    const v = root.querySelector('.pveil'); if (v) v.remove();
  }
}

/* ---------- results ---------- */
function showReveal(d) {
  const M = { correct: ['good', '✅', 'Correct!', '#06a77d', [60, 40, 60]], wrong: ['bad', '❌', 'Wrong', '#ef476f', [220]],
              none: ['none', '⏰', 'Time\'s up!', '#5b5b6b', [40]], poll: ['poll', '🗳️', 'Thanks for voting!', themeColor('--poll', '#2b6cb0'), [30]] };
  const [cls, icon, title, color, vib] = M[d.result] || M.none;
  flash(color); buzzPhone(vib);
  const gain = Number(d.gain) || 0;
  const pts = gain ? h('span', {}, '0') : null;
  const card = h('div', { class: 'result ' + cls },
    h('div', { class: 'big' }, icon + ' ' + title),
    d.result === 'correct' || gain < 0 ? h('div', { class: 'pts' + (gain < 0 ? ' neg' : '') }, gain < 0 ? '−' : '+', pts || '0') : null,
    d.result === 'correct' && d.streak >= 2 ? h('div', { class: 'streak' }, '🔥 ' + d.streak, d.bonus ? h('small', {}, ' streak bonus +' + fmt(d.bonus)) : null) : null,
    d.note ? h('div', { class: 'note' }, String(d.note)) : null,
    d.result !== 'correct' && d.result !== 'poll' && d.correctText ? h('div', { class: 'ctext' }, 'Correct answer: ', h('b', {}, String(d.correctText))) : null);
  mountP(plogo(), h('div', { class: 'pcenter' }, card,
    h('div', { class: 'scorebar' }, h('span', {}, fmt(d.score) + ' pts'), h('span', {}, ordinal(d.rank) + ' of ' + d.of)),
    d.team ? h('div', { class: 'scorebar team', style: '--team:' + d.team.color }, h('span', {}, 'Team ' + d.team.name), h('span', {}, ordinal(d.team.rank) + ' of ' + d.team.of)) : null,
    h('p', {}, d.last ? 'Final results coming up…' : 'Get ready for the next question!')),
    reactBar());
  if (pts) countUp(pts, 0, Math.abs(gain), 700);
  renderAuto();
}
/* ---------- host auto-advance countdown ---------- */
function setAuto(d) {
  const secs = Number(d.secs) || 0;
  P.auto = secs > 0 ? { endsAt: Date.now() + secs * 1000, total: Math.max(secs, Number(d.total) || secs), label: String(d.label || 'Next') } : null;
  renderAuto();
}
function renderAuto() {
  clearInterval(P.autoTimer);
  const root = P.root || app;
  const old = root.querySelector('.pauto'); if (old) old.remove();
  const box = root.querySelector('.phone .pcenter');
  if (!P.auto || !box || !root.querySelector('.result')) return;
  const a = P.auto;
  const n = h('b', {}, '');
  const bar = h('i', { style: `animation-duration:${a.total}s;animation-delay:-${Math.max(0, a.total - (a.endsAt - Date.now()) / 1000).toFixed(2)}s` });
  box.append(h('div', { class: 'pauto', role: 'timer' }, h('span', {}, a.label + ' in '), n, h('span', { class: 'pauto-bar' }, bar)));
  const upd = () => { const s = Math.max(0, Math.ceil((a.endsAt - Date.now()) / 1000)); n.textContent = s + 's'; if (!s) clearInterval(P.autoTimer); };
  upd(); P.autoTimer = setInterval(upd, 250);
}
function showFinal(d) {
  const medal = d.rank === 1 ? '🥇' : d.rank === 2 ? '🥈' : d.rank === 3 ? '🥉' : '🎉';
  if (d.rank <= 3) flash('#FFD400');
  buzzPhone(d.rank === 1 ? [80, 50, 80, 50, 200] : [60]);
  mountP(plogo(), h('div', { class: 'pcenter' },
    h('div', { class: 'medal' }, medal),
    h('h2', {}, 'You finished ' + ordinal(d.rank) + '!'),
    h('div', { class: 'scorebar' }, h('span', {}, fmt(d.score) + ' pts'), h('span', {}, d.of + ' player' + (d.of === 1 ? '' : 's'))),
    d.team ? h('div', { class: 'scorebar team', style: '--team:' + d.team.color }, h('span', {}, 'Team ' + d.team.name), h('span', {}, ordinal(d.team.rank) + ' of ' + d.team.of)) : null,
    h('div', { class: 'pform top3' },
      h('b', {}, 'Top players'),
      (d.podium || []).map(x => h('div', { class: 'row between' }, h('span', {}, x.rank + '. ' + (x.avatar || '') + ' ' + String(x.name)), h('b', {}, fmt(x.score))))),
    P.preview ? null : h('p', {}, 'Stay on this page if the host starts another round.')),
    reactBar());
}

/* ---------- preview mode (editor) ---------- */
function startPreview(quiz) {
  const qs = quiz.questions;
  let i = -1, score = 0, streak = 0, timer = null, start = 0, revealed = false, done = false;
  const box = h('div', { class: 'preview-screen' });
  const counter = h('span', { class: 'muted-w' }, '');
  const nextBtn = h('button', { class: 'btn yellow', onclick: () => next() }, 'Start ▶');
  const back = h('div', { class: 'preview-back' },
    h('div', { class: 'preview-bar' }, h('b', {}, '👀 Preview'), counter, h('div', { class: 'row' }, nextBtn, h('button', { class: 'btn ghost', onclick: () => close() }, 'Close ✕'))),
    h('div', { class: 'preview-phone' }, box));
  const saved = { root: P.root, preview: P.preview, answeredIdx: P.answeredIdx, name: P.name, q: P.q, image: P.image };
  P.root = box; P.answeredIdx = -1; P.name = P.name || 'You';
  P.preview = { onMsg(m) { if (m.t === 'answer' && !revealed) { const a = validAnswer(qs[i], m); if (a) { const ms = Date.now() - start; clearTimeout(timer); timer = setTimeout(() => reveal(a, ms), 450); } } } };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  document.body.append(back);
  function show() {
    const q = qs[i]; revealed = false;
    counter.textContent = 'Question ' + (i + 1) + ' of ' + qs.length + ' · ' + TYPES[q.type];
    P.image = q.image ? { idx: i, src: q.image } : null;
    start = Date.now();
    onPlayerData(Object.assign(questionPayload(q, i, qs.length, true), { remaining: q.time * 1000, powers: [] }));
    clearTimeout(timer); timer = setTimeout(() => reveal(null, q.time * 1000), q.time * 1000 + 250);
    nextBtn.textContent = 'Skip ⏭';
  }
  function reveal(a, ms) {
    if (revealed) return;
    revealed = true; clearTimeout(timer);
    const q = qs[i], limit = q.time * 1000;
    const r = scoreAnswer(q, a, ms, limit, streak, null, score);
    streak = r.streak; score += r.gain;
    onPlayerData({ t: 'reveal', idx: i, type: q.type, result: r.result, gain: r.gain, bonus: r.bonus, streak, note: r.note, score, rank: 1, of: 1, correctText: correctLabel(q), last: i === qs.length - 1 });
    nextBtn.textContent = i === qs.length - 1 ? 'Finish ▶' : 'Next ▶';
  }
  function next() {
    if (done) return close();
    if (i >= 0 && !revealed) return reveal(null, qs[i].time * 1000);
    i++;
    if (i >= qs.length) {
      done = true; counter.textContent = 'Finished';
      onPlayerData({ t: 'final', rank: 1, of: 1, score, podium: [{ name: P.name, avatar: P.avatar, score, rank: 1 }] });
      nextBtn.textContent = 'Close';
      return;
    }
    show();
  }
  function close() {
    clearTimeout(timer); clearInterval(P.tickTimer);
    document.removeEventListener('keydown', onKey);
    back.remove();
    Object.assign(P, saved);
  }
  mountP(h('div', { class: 'pcenter' }, h('div', { class: 'bigav' }, '🎮'), h('h2', {}, quiz.title || 'Untitled quiz'),
    h('p', {}, qs.length + ' question' + (qs.length === 1 ? '' : 's') + '. Play it like a player would — nothing is saved.')));
}
