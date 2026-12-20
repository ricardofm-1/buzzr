"use strict";
/* Host access lock.
   The library, editor and launch screens ask for an access code; players joining with ?join never see it.
   Only salted PBKDF2 fingerprints of the codes live here, never the codes. Make a line with access.html
   (open it on your own device), paste it into ACCESS_CODES, and push. Delete a line to revoke that code:
   browsers that unlocked with it are locked again on their next visit.
   This is a deterrent for a public static site, not real security: anyone with developer tools can skip it.
   An empty list means no lock. */
const ACCESS_CODES = [
  // { label: 'Example', salt: '…', hash: '…' },
  { label: 'Ricardo', salt: '201467fedf908b56eb7ed56f30ac6b59', hash: 'ff8229c13220a6297100f43cd60950ef5bb8849e52c3cc26e0f1ef6df8bb7c0e' },
];
const ACCESS_KEY = 'buzzr.access.v1';
const ACCESS_ITERATIONS = 210000;

/** Codes are case-insensitive and ignore spaces and dashes, so they are easy to type on a phone. */
function normalizeAccessCode(code) { return String(code || '').normalize('NFKC').toLowerCase().replace(/[\s\-_]+/g, ''); }
function accessCryptoReady() { return !!(window.crypto && crypto.subtle); }
function toHex(buf) { return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join(''); }
async function accessHash(code, saltHex) {
  const salt = new Uint8Array(saltHex.match(/../g).map(x => parseInt(x, 16)));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(normalizeAccessCode(code)), 'PBKDF2', false, ['deriveBits']);
  return toHex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ACCESS_ITERATIONS }, key, 256));
}
function accessLocked() { return ACCESS_CODES.length > 0; }
/** True when this browser unlocked with a code that is still on the list. */
function accessGranted() {
  if (!accessLocked()) return true;
  const saved = lsGet(ACCESS_KEY);
  return !!saved && ACCESS_CODES.some(c => c.hash === saved);
}
async function tryAccessCode(code) {
  for (const c of ACCESS_CODES) if (await accessHash(code, c.salt) === c.hash) { lsSet(ACCESS_KEY, c.hash); return c; }
  return null;
}
function lockHost() { try { localStorage.removeItem(ACCESS_KEY); } catch {} location.reload(); }

/** Lock screen shown instead of the host app. onUnlock runs once the code is accepted. */
function showAccessGate(onUnlock) {
  const input = h('input', { class: 'big-in', type: 'password', placeholder: 'Access code', autocomplete: 'current-password', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Access code' });
  const msg = h('div', {});
  const btn = h('button', { class: 'btn yellow big', type: 'submit' }, 'Unlock 🔓');
  const ready = accessCryptoReady();
  if (!ready) { input.disabled = true; btn.disabled = true; msg.append(h('div', { class: 'err' }, 'Open Buzzr over https (or on localhost) to unlock.')); }
  const go = async e => {
    e.preventDefault();
    if (!ready || btn.disabled) return;
    msg.replaceChildren();
    if (!input.value.trim()) { msg.append(h('div', { class: 'err' }, 'Enter your access code.')); input.focus(); return; }
    btn.disabled = true; btn.textContent = 'Checking…';
    const ok = await tryAccessCode(input.value);
    if (ok) { toast('🔓 Unlocked' + (ok.label ? ' · ' + ok.label : ''), 1800); onUnlock(); return; }
    await new Promise(r => setTimeout(r, 1200));   // slows down guessing
    btn.disabled = false; btn.textContent = 'Unlock 🔓';
    input.select();
    msg.append(h('div', { class: 'err' }, 'That code didn\'t work.'));
  };
  mount(h('div', { class: 'gate' },
    brand('centered plogo'),
    h('form', { class: 'pform', onsubmit: go },
      h('div', { class: 'lbl' }, '🔒 Host access'),
      h('p', { class: 'muted' }, 'Creating and launching quizzes is limited to invited hosts. Enter the code you were given.'),
      input, msg, btn),
    h('a', { class: 'btn ghost', href: '?join' }, 'Joining a game? Tap here ▶')));
  setTimeout(() => input.focus(), 50);
}
