# Buzzr — Specification (v2)

Buzzr is a free, self-hosted live quiz game (Kahoot-style gameplay, with its own look). The host creates quizzes, launches a session, shows a QR code, sees players join in real time and runs the game on a projector. Players join from their phones by scanning the QR code, choosing a nickname and picking an avatar.

This document describes the current implementation so it can be extended.

---

## 1. Goals and constraints

| Goal | How Buzzr meets it |
|---|---|
| Zero running cost | Static hosting (GitHub Pages or any static host). No backend, no database, no accounts. |
| Small audience (≈ 2–60 players) | The host browser acts as the game server; players connect peer-to-peer. |
| No install for players | A plain mobile web page opened from a QR code. |
| Simple to deploy | Static files only, no build step. PeerJS, qrcodejs and the Nunito font load from CDNs. |
| Looks like a game show | Animated mesh background, display font, motion, procedurally generated sound. |

**Non-goals:** user accounts, server-side persistence, analytics, anti-cheat, large audiences (100+).

---

## 2. Architecture

```
            ┌──────────────────────────────┐
            │  PeerJS public broker        │  (signalling only, free:
            │  0.peerjs.com                │   0.peerjs.com + STUN/TURN)
            └──────────┬───────────────────┘
                       │ WebRTC handshake
   ┌───────────────────┴───────────────────┐
┌──▼──────────────────┐   DataChannel   ┌──▼──────────────┐
│ HOST browser tab    │◄──────────────►│ Player phone 1  │
│  library / editor   │◄──────────────►│ Player phone 2  │
│  game state, timer  │◄──────────────►│ Player phone N  │
│  scoring, sound     │                 │ (?join=CODE)    │
└─────────────────────┘                 └─────────────────┘
```

- **Star topology:** each player has one connection to the host. Players never talk to each other.
- **The host is the authority** for the timer, answer acceptance, power-ups, scoring and ranking. Phones only display state and send intents.
- **Host refresh survival:** the session (minus connections) is saved to `sessionStorage` after each change, so a reload can resume it (§5.4).
- **Libraries:** PeerJS `1.5.4` (jsdelivr), qrcodejs `1.0.0` (cdnjs), Nunito 700/800/900 (Google Fonts, with a rounded system font as fallback).
- **NAT traversal (`js/config.js`):** STUN (Google, Cloudflare, Metered) plus **Metered TURN** (`global.relay.metered.ca`, UDP/TCP on 80 and 443, TLS on 443). TURN relays the traffic when devices can't connect directly (mobile data/CGNAT, client-isolated Wi-Fi). PeerJS's built-in TURN servers (`eu-0`/`us-0.turn.peerjs.com`) no longer resolve in DNS, so they must not be relied on. The TURN credentials are public by design; rotate them in the Metered dashboard if they are abused.

### Files

| File | Contents |
|---|---|
| `index.html` | Page shell: mesh background, `#app`, `#fx` overlay layer, script tags |
| `js/config.js` | `ICE_SERVERS` / `PEER_OPTIONS` (STUN + Metered TURN), passed to every `new Peer()` |
| `css/buzzr.css` | Design system (CSS variables), every screen, motion, reduced-motion rules |
| `js/access.js` | Host access lock: `ACCESS_CODES` (salted PBKDF2 fingerprints), lock screen, `lockHost()` |
| `js/shared.js` | Constants, DOM helper `h()`, utilities, CSV parser, quiz model, **game rules** (`validAnswer`, `judge`, `scoreAnswer`, `questionPayload`) |
| `js/sound.js` | `Sound`: Web Audio synth (lobby loop, tick, buzz, ding, whoosh, drumroll, fanfare), volume/mute |
| `js/fx.js` | `toast`, `modal`/`confirmBox` (no native dialogs), `countUp`, `floatEmoji`, `confetti`, `flash`, `buzzPhone` |
| `js/templates.js` | Starter quizzes: Crypto 101, General knowledge, Ice-breaker |
| `js/player.js` | Phone UI and connection, plus **preview mode** |
| `js/host.js` | Library, editor, networking, lobby, settings, game flow, persistence, CSV export |
| `js/boot.js` | Routing |
| `access.html` | Helper page: makes an access code and its fingerprint line, in the browser only |
| `favicon.svg` | The buzzer button without the sound lines |

These are classic scripts (not modules), loaded in the order config, shared, access, sound, fx, templates, player, host, boot; top-level names are shared.

### Routing

| URL | Mode |
|---|---|
| `/` | **Host**: access lock (if `ACCESS_CODES` is not empty) → library → editor → lobby → game |
| `/?join=CODE` | **Player** with the code prefilled |
| `/?join=` | **Player** typing in the code |
| `/access.html` | Access-code helper (not linked from the app) |

### Host access lock

- When `ACCESS_CODES` in `js/access.js` has at least one entry, the host screens show a lock screen first. Player URLs (`?join`) are never locked.
- Each entry is `{ label, salt, hash }`: `hash` = PBKDF2-SHA-256(normalized code, 16-byte random salt, 210 000 iterations, 256 bits), in hex. Normalizing lowercases the code and drops spaces, dashes and underscores.
- A correct code stores its `hash` in `localStorage` (`buzzr.access.v1`). That browser stays unlocked while the hash is still on the list, so deleting an entry revokes it. The 🔒 button in the library header locks the browser again.
- A wrong code waits 1.2 s before the next try. Web Crypto only works over https or on localhost, so the lock can't be opened over plain http on a LAN address.
- This is a deterrent, not security: the site and repo are public, so anyone with developer tools can get past it.

---

## 3. Data model

### 3.1 Quiz (host `localStorage`, key `buzzr.quizzes.v1`)

```json
{
  "id": "k3j9x2ab1f0z",
  "title": "Crypto 101",
  "shuffle": false,
  "questions": [
    { "type": "quiz", "text": "What is the maximum supply of Bitcoin?",
      "answers": ["21 million", "100 million", "Unlimited", "18 million"],
      "correct": 0, "corrects": [0], "accepted": [], "time": 20, "points": 1, "image": null }
  ]
}
```

| Field | Rules |
|---|---|
| `title` | ≤ 120 chars; defaults to "Untitled quiz" |
| `shuffle` | if true, filled answers of quiz/multi/poll questions are shuffled into new slots at each launch |
| `type` | `quiz` (default) · `truefalse` · `multi` · `poll` · `type` |
| `text` | required, ≤ 240 chars |
| `answers` | always 4 slots; `""` = unused; ≤ 90 chars. `truefalse` is fixed to `["True","False","",""]` |
| `correct` | slot index for `quiz` / `truefalse` |
| `corrects` | slot indices for `multi` (1 or more) |
| `accepted` | accepted strings for `type` (up to 8), matched with `normText` (§5.2) |
| `time` | seconds; the editor offers 5–120, import clamps to 1–240 |
| `points` | `0` none · `1` standard · `2` double. Polls are always 0 |
| `image` | `data:image/webp` (or jpeg on Safari) data URL, ≤ 800 px wide and ≤ 1000 px tall, or `null` |

Validation at launch and in preview (`quizProblems`): text must be filled; quiz/multi/poll need ≥ 2 answers; the quiz correct slot must be filled; multi needs ≥ 1 correct and no empty correct slots; type needs ≥ 1 accepted answer.

Answer slot `i` always maps to the same colour **and** shape (so colour-blind players can use the shape alone):

| i | Colour | Shape |
|---|---|---|
| 0 | `#ef476f` coral | hexagon |
| 1 | `#118ab2` blue | star |
| 2 | `#e09400` honey | circle |
| 3 | `#06a77d` green | bolt |

**Export:** `{ "app": "buzzr", "version": 2, "quizzes": [...] }`. Import accepts that, a bare array, a single quiz, v1 files (missing fields get defaults), or **CSV**:

| Column | Meaning |
|---|---|
| `question, a1, a2, a3, a4, correct, time` | The first row is skipped if it looks like a header. `,`, `;` or tab delimiters are detected. |
| `correct` = `1`–`4` | quiz |
| `correct` = `1;3`, `1\|3` or `1+3` | multi-select |
| `correct` = `poll` | poll |
| `a1`/`a2` = True/False (or Verdadeiro/Falso) | true/false; `correct` 1 or 2 |
| only `a1` filled | type answer; alternatives separated by `\|` |

When storage is empty, the Crypto 101 template is seeded. The library shows a storage meter and warns above 4 MB (browsers allow about 5 MB).

### 3.2 Settings (host `localStorage`, key `buzzr.settings.v1`)

`{ powerups: true, teams: 0|2|3|4, showOnPhones: true, music: true, autoAdvance: 0|5|8|10|15|20 (default 10), volume: 0–1, muted: false }`

### 3.3 Session state (host memory, mirrored to `sessionStorage` key `buzzr.session.v1`)

```js
game = {
  quiz, code, peer, players: Map<pid, Player>,
  phase,            // 'lobby' | 'intro' | 'question' | 'reveal' | 'leaderboard' | 'final'
  qIndex,
  answers: Map<pid, {choice|choices|text, ms}>,
  used:  Map<pid, powerKind>,   // power-up used on the current question
  ext:   Map<pid, ms>,          // Time Freeze extensions
  hides: Map<pid, [slot]>,      // 50/50 slots hidden for that player
  qStart, qEnd, paused, pausedAt,
  powerLog: [{q, name, avatar, kind}], counts, typed, teamPrev, finalSent, ...
}
Player = { pid, name, avatar, score, streak, team, powers[], history[], conn, connected,
           lastReveal, gain, bonus, result, note, rank, prevPos, prevScore, lastReact }
```

- `PREFIX = 'buzzr-v1-'` namespaces peer IDs on the public broker. Codes are 5 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`; on `unavailable-id` a new code is tried up to 5 times (when resuming, the **same** code is retried every 2 s, up to 15 times).
- `MAX_PLAYERS = 60`.
- `history[q] = { answer, correct: 'yes'|'no'|'', ms }` feeds the CSV export.

### 3.4 Player identity

- `pid` lives in `sessionStorage` under `buzzr.pid.<CODE>`. It is per tab, so several tabs act as different players, and a reload rejoins as the same player.
- The last nickname and avatar are kept in `localStorage` (`buzzr.name`, `buzzr.avatar`).
- Avatars: 24 emoji in `AVATARS`; the host replaces anything off the whitelist with the first one.

---

## 4. Protocol (PeerJS DataChannel, JSON objects)

Every message has a type field `t`. The host validates everything it receives. Names are always rendered as text, never as HTML.

### Player → Host

| `t` | Fields | Notes |
|---|---|---|
| `join` | `pid`, `name`, `avatar` | A known `pid` reconnects (old connection closed). New names must be unique (case-insensitive). Late joiners are allowed except in `final`; they get power-ups and a team if those are on. |
| `answer` | `idx` + `choice` (quiz/truefalse/poll) **or** `choices[]` (multi) **or** `text` (type) | Accepted once per question, only while the phase is `question`, not paused, `idx === qIndex`, and before that player's deadline + 1.5 s grace. Choices must be filled slots. Text ≤ 60 chars. |
| `power` | `idx`, `kind` (`fifty`·`double`·`freeze`·`shield`) | Before answering only, one per question, must be in the player's hand (§5.3). |
| `react` | `e` | Must be one of 👏 😂 🔥 😱 🎉; at most 1 per second per player. Floats up on the host screen. |

### Host → Player

| `t` | Fields | Player screen |
|---|---|---|
| `reject` | `reason` | Join form with the error |
| `lobby` | `name`, `avatar`, `team?{name,color}`, `note?`, `reset?` | Waiting screen with the reactions bar. `reset` (play again) clears the "already answered" state. |
| `banner` | `text` | Big "2× POINTS" before a double-points question |
| `question` | `idx`, `total`, `type`, `points`, `text` (null if hidden), `answers[4]` (null = unused, `""` = hidden text), `hasImage`, `remaining` (ms, this player's own deadline), `paused`, `answered`, `choice`, `choices`, `powers[]`, `used`, `hide[]` | Answer UI, or the locked screen if already answered |
| `image` | `idx`, `src` | Sent after `question` when "show answers on phones" is on and the question has an image |
| `locked` | `choice`, `choices` | "Answer locked in" |
| `pause` / `resume` | `resume` has `remaining` | Paused veil; the timer freezes and continues |
| `powerResult` | `ok`, `kind`, `powers[]`, `reason?`, `hide?[]` (50/50), `remaining?` (Time Freeze) | Toast; the question re-renders |
| `reveal` | `idx`, `type`, `result` (`correct`/`wrong`/`none`/`poll`), `gain` (can be negative), `bonus`, `streak`, `note`, `score`, `rank`, `of`, `correctText`, `last`, `team?{name,color,rank,of,score}` | Full-screen colour flash, vibration, result card |
| `final` | `rank`, `of`, `score`, `avatar`, `podium[{name,avatar,score,rank}]`, `team?` | Final placement (sent when 1st place is revealed on the projector) |
| `auto` | `secs` (0 = cancelled), `total`, `label` (`Leaderboard` · `Next question` · `Final results`) | Countdown pill under the result card ("Next question in 8s" + draining bar). Sent when the host's auto-advance starts, when it's cancelled (✋ Wait or a manual advance), and to players who reconnect mid-countdown. |
| `kicked` / `ended` | — | Removal / game-over message |

**Time sync:** the host sends `remaining` in ms rather than an absolute time, and the phone computes `endsAt = Date.now() + remaining`. Only the host decides when time is up.

**State on (re)connect** (`sendState`): `lobby` → `lobby`; `intro` → `banner`; `question` → `question` (+ `image`); `reveal`/`leaderboard` → that player's `lastReveal`; `final` → `final` (or "coming up" during the podium animation).

---

## 5. Game flow

### 5.1 Host

```
Library ─Launch─► Lobby ─Start─► [2× banner] ─► Question ─(time | all answered | Skip)─► Reveal
                    ▲                ▲                                                    │
                    │                └────── Next ─── Leaderboard ◄───────────────────────┤
                    └──────── Play again ──── Final (podium) ◄────────── last question ───┘
```

- **Lobby:** a 340 px QR code, a huge code on a yellow plate, the join URL and a Copy button; a live "N players" counter; avatar + name chips that pop into a drifting cloud (✕ to remove, greyed when disconnected); the team legend with a 🔀 Shuffle button; a settings drawer; lobby music.
- **Question:** type and points badges, the question, an optional image, a draining SVG **countdown ring** (pulsing red with ticks in the last 5 s), "X of Y answered", a live power-up log, and answer tiles that slide in 60 ms apart. It moves to reveal 600 ms after all connected players answer, when the timer (plus any Time Freeze) runs out, or on Skip. Pause/resume freezes the host and every phone.
- **Reveal:** bars that grow (polls are not dimmed), or a ranked list of typed answers with the accepted one highlighted; a buzz if time ran out, then a ding.
- **Leaderboard:** the top 5 with avatar, 🔥 streak and +points. Rows start at their previous rank and glide to the new one (**FLIP**) while scores count up. The power-ups used this round are listed ("⚡ 🦊 Ana used 💰 Double Down"). With teams there is a team board too.
- **Final:** the podium shows 3rd, then 2nd, then a drumroll, then 1st with a fanfare and ~150 canvas confetti; then the rest of the list. With teams the podium shows teams and the list shows top players. Buttons: **Download results (CSV)**, **Play again** (keeps connected players and teams, resets scores), End.
- **Auto-advance** (setting, **on by default: 10 s**): reveal → leaderboard → next question (or the final results) after N seconds. The button shows the seconds left and a draining bar; **✋ Wait** cancels the countdown for that screen, and clicking the button or pressing Space advances at once. Phones show the same countdown (`auto` message, §4).
- **Keyboard:** `Space` next/start · `S` skip timer · `P` pause/resume · `F` fullscreen · `M` mute (ignored while typing or with a dialog open).
- `beforeunload` warns while a session is active (a reload can still be resumed).

### 5.2 Scoring

```
speed  = round(1000 × (1 − (ms / limitMs) / 2))       // 1000 → 500
base   = speed × points (0, 1 or 2)
streak = +1 on correct; reset to 0 on wrong or no answer (unless Shield)
bonus  = min(500, 100 × (streak − 1))                 // only when points > 0
gain   = base (×2 with Double Down) + bonus
Double Down + wrong/no answer: gain = −min(500, score)
poll: no points, streak unchanged
```

- `ms` is measured on the host from `qStart` (shifted forward by pauses), capped at the player's own limit (`time + 5 s` with Time Freeze).
- **multi** scores only if the chosen set equals `corrects` exactly. **type** compares `normText` values: NFD, diacritics removed, lowercased, punctuation collapsed ("Lisboa!" = "lisboa").
- Ranking: score descending, then name; ties share a rank (1, 1, 3).
- **Teams:** team score = the rounded **average** of its members' scores (fair for uneven teams).

### 5.3 Power-ups

When power-ups are on, each player is dealt 2 different random power-ups at Start (late joiners when they join). They are used from the phone before answering, one per question:

| Power-up | Effect (applied on the host) | Not allowed on |
|---|---|---|
| ✂️ 50/50 | That player alone gets `hide` = 2 wrong slots (1 if the question has 3 answers) | anything except quiz questions with 3+ answers |
| 💰 Double Down | ×2 on a correct answer; −500 if wrong or unanswered | polls, no-points questions |
| ❄️ Time Freeze | +5 s for that player only (`ext`); the host waits for them | — |
| 🛡️ Shield | a wrong or missing answer doesn't reset the streak | polls |

### 5.4 Host refresh survival

`persist()` (debounced 150 ms) writes the session to `sessionStorage`. If that is too big because of images, it retries without images. After a reload the library offers **"Resume session CODE?"**. Resuming re-registers the same peer ID, restores players as disconnected, and returns to the same phase. A question resumes **paused** with the time that was left, so the host presses Resume once players are back. Phones retry up to 8 times with a growing backoff (up to 4 s), and the host re-admits them by `pid`.

### 5.5 Player

```
Join (code, nickname, avatar) ─► Waiting ─► [2× banner] ─► Question ─► Locked ─► Result ─► … ─► Final
```

Reactions bar on the waiting, result and final screens. Result: full-screen flash (green, red, grey, or violet for polls) plus a vibration pattern. When a phone is unlocked or its tab becomes visible again, it reconnects. A join attempt times out after 20 s with a reason: service unreachable, network blocked the link to the host, or host not found.

### 5.6 Creator

- Editor: type, time and points per question; **drag the ⠿ handle to reorder**; ⧉ duplicate; ✕ delete; per-quiz shuffle; "+ Quiz / True-False / Multi-select / Poll / Type answer" buttons.
- **Images:** drop onto the zone, click to pick, or paste anywhere (it goes to the question last focused). Images are downscaled through a canvas to WebP (JPEG on Safari) and stored inline.
- **Templates** (✨) add a fresh copy of a starter quiz.
- **Preview** (👀) plays the quiz in a phone frame using the real player screens and `scoreAnswer`, without networking; nothing is saved.

---

## 6. Design system

CSS variables in `:root` (`css/buzzr.css`): midnight navy background (`--bg` `#13294b` → `--bg-deep` `#070f1d`) with four slowly drifting blurred blue/teal blobs; `--brand` `#1f6fd1` for switches, focus rings and rank numbers; buzzer yellow `--accent` `#FFD400` with `--ink` `#111`; the answer colours `--a0…--a3`; `--r` 14 px; chunky pressable buttons (a 4 px bottom shadow that compresses on press, lifts on hover, and has a yellow focus ring). Nunito 800/900 is used for headings, tiles, codes and scores; the system UI font for body text. `prefers-reduced-motion` stops the mesh and nearly all animation, skips confetti and the FLIP motion, and shows the podium immediately.

---

## 7. Known limitations

1. The host tab is still the server: a reload is recoverable, but closing the tab ends the game.
2. Quizzes live in one browser (about 5 MB including images). Export is the backup.
3. The public PeerJS signalling broker has no SLA. Relay traffic counts against the Metered plan's quota (a quiz uses very little). If a phone can't join, it now says whether the relay service, the host, or the network was the problem.
4. No real authentication. Anyone with the game code can join (the host can remove them), and the host access lock is client-side only (see Routing).
5. Not cheat-proof. Phones can see answer text (turn "show answers on phones" off to show shapes only), and the protocol trusts the client's choice (but not its timing).
6. Drag-to-reorder in the editor uses HTML5 drag and drop, which is desktop-only.
7. English UI only.

---

## 8. Ideas for extensions

- Sounds for answering, plus a "thinking" loop during questions.
- Slide / content-only questions; a "puzzle" (ordering) type.
- Per-player answer review on the phone at the end.
- Self-paced / homework mode (needs shared storage such as Firebase or Supabase).
- Own signalling server (`peerjs-server`) to avoid the public broker.
- i18n (PT/EN) and a light projector theme.
- A move to Vite + TS modules if it keeps growing.

---

## 9. Testing

- **Rules:** `shared.js` has no DOM dependencies in its rule functions, so they can be tested in Node with `vm` (scoring, streak/shield/double, multi exact-set, typed-answer normalisation, CSV parsing, template validity).
- **Manual:** open `/` in one tab and `/?join=CODE` in several tabs or phones. Use real phones on the target network before an event.
- **Automated end to end:** replace PeerJS with an in-browser fake built on `BroadcastChannel`, and drive the host and player pages in one Playwright context.

---

## 10. Deployment

1. Push the folder to a GitHub repo.
2. Settings → Pages → Deploy from a branch → `main` / root.
3. Open `https://buzzr.lol/` (the `CNAME` file sets the custom domain; without it the site is at `https://<user>.github.io/<repo>/`). That is the host; the QR code points to `…/?join=CODE` on the same address.
4. `localStorage` is per address: changing the domain leaves saved quizzes and the access unlock behind, so Export first and Import afterwards.

Any static host works. Serve it over **https**: WebRTC, the clipboard and fullscreen need a secure context, and `file://` cannot be reached by players.

**Caching.** GitHub Pages lets browsers keep files for 10 minutes. `index.html` and `access.html` link every local file with a `?v=` stamp, so a browser never mixes a new page with old scripts. Bump the stamp on every deploy:

```sh
V=$(date +%Y%m%d%H%M); sed -i '' -E "s#(href|src)=\"(css/buzzr\.css|js/[a-z]+\.js|favicon\.svg)(\?v=[0-9]+)?\"#\1=\"\2?v=$V\"#g" index.html access.html
```

The pages themselves can still be up to 10 minutes old after a deploy.
