"use strict";
/* Visual effects and small UI primitives: toasts, modals, count-up, floating emoji, confetti, colour flash. */

function toast(msg, ms = 2600) {
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  fxLayer.append(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

/** In-page dialog (no native alert/confirm). Resolves with the clicked action's value, or null on Escape/backdrop. */
function modal({ title, body, actions, wide }) {
  return new Promise(resolve => {
    const close = v => { back.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(null); } };
    const acts = actions || [{ label: 'OK', value: true, cls: 'yellow' }];
    const back = h('div', { class: 'modal-back', onclick: e => { if (e.target === back) close(null); } },
      h('div', { class: 'modal' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true' },
        title ? h('h2', {}, title) : null,
        body == null ? null : body instanceof Node ? body : h('p', {}, body),
        h('div', { class: 'row end' }, acts.map(a => h('button', { class: 'btn ' + (a.cls || 'soft'), onclick: () => close(a.value) }, a.label)))));
    back._close = close;
    document.addEventListener('keydown', onKey, true);
    document.body.append(back);
    const btns = back.querySelectorAll('.modal > .row button');
    if (btns.length) btns[btns.length - 1].focus();
  });
}
function confirmBox(title, body, okLabel, danger) {
  return modal({ title, body, actions: [{ label: 'Cancel', value: false }, { label: okLabel || 'OK', value: true, cls: danger ? 'danger' : 'yellow' }] });
}

function countUp(el, from, to, dur = 900) {
  if (reducedMotion.matches || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = now => {
    const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(Math.round(from + (to - from) * e));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function floatEmoji(e) {
  if (fxLayer.querySelectorAll('.floater').length > 40) return;
  const el = h('div', { class: 'floater', style: `left:${rand(62, 95).toFixed(1)}%;--sway:${rand(-50, 50).toFixed(0)}px;animation-duration:${rand(2.6, 4).toFixed(2)}s` }, e);
  el.addEventListener('animationend', () => el.remove());
  fxLayer.append(el);
}

function confetti(n = 150) {
  if (reducedMotion.matches) return;
  const cv = h('canvas', { class: 'confetti' });
  fxLayer.append(cv);
  const ctx = cv.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = cv.width = innerWidth * dpr, H = cv.height = innerHeight * dpr;
  const cols = [...COLORS, '#FFD400', '#ffffff', themeColor('--m2', '#0fa3b1')];
  const ps = Array.from({ length: n }, (_, i) => {
    const left = i % 2 === 0;
    return {
      x: left ? W * 0.1 : W * 0.9, y: H * 0.75,
      vx: (left ? 1 : -1) * rand(4, 15) * dpr, vy: -rand(14, 26) * dpr,
      w: rand(7, 14) * dpr, h: rand(4, 8) * dpr, r: rand(0, 6), vr: rand(-0.25, 0.25),
      c: pick(cols), ph: rand(0, 6)
    };
  });
  const t0 = performance.now();
  (function frame(now) {
    const el = now - t0;
    ctx.clearRect(0, 0, W, H);
    for (const p of ps) {
      p.vy += 0.42 * dpr; p.vx *= 0.985; p.vy *= 0.985;
      p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.scale(1, Math.cos(el / 140 + p.ph));
      ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
    }
    if (el < 6500 && cv.isConnected) requestAnimationFrame(frame); else cv.remove();
  })(t0);
}

/** Full-screen colour flash (player result). */
function flash(color) {
  const el = h('div', { class: 'flash', style: 'background:' + color });
  el.addEventListener('animationend', () => el.remove());
  document.body.append(el);
}
function buzzPhone(pattern) { if (navigator.vibrate) try { navigator.vibrate(pattern); } catch {} }
