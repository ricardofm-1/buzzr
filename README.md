# Buzzr

A free, self-hosted live quiz game for a room of 2–60 people. The host runs it on a projector; players scan a QR code, pick a nickname and an avatar, and race to buzz in the right answer from their phones.

- **No backend, no accounts, no cost.** It's a folder of static files. The host's browser runs the game, and players connect peer-to-peer over WebRTC (PeerJS).
- **Five question types:** quiz, true/false, multi-select, poll and type-the-answer, with images, double points and time limits.
- **Game-show feel:** an animated background, a draining countdown ring, a leaderboard that reorders itself, a podium with a drumroll and confetti, and generated sound effects.
- **Extra mechanics:** answer streaks 🔥, power-ups (50/50, Double Down, Time Freeze, Shield), teams, avatars and live emoji reactions.
- **For the host:** a settings drawer, pause/resume, keyboard shortcuts (`Space` `S` `P` `F` `M`), a session that survives a page reload, and CSV export of the results.
- **For quiz authors:** drag-to-reorder, duplicate, shuffle answers, templates, CSV import (`question, a1, a2, a3, a4, correct, time`) and a preview mode.

Quizzes are saved in the host's browser (about 5 MB, images included). Use Export/Import to back them up or move them to another device.

## Run it locally

```sh
python3 -m http.server 8000
```

Open http://localhost:8000/ as the host, and the join link in other tabs to act as players. For phones on the same Wi-Fi, open the host page at your computer's LAN address (e.g. `http://192.168.1.20:8000/`) so the QR code points there.

## Deploy (GitHub Pages)

Live at **https://buzzr.lol/**, served by GitHub Pages from `main` (root). The `CNAME` file sets the custom domain.

1. Push this folder to a public GitHub repo.
2. Go to Settings → Pages → Deploy from a branch → `main` / root.
3. Open the site. The QR code sends players to `…/?join=CODE` on whatever address the host page was opened from.

Custom domain DNS (Namecheap, Advanced DNS): four `A` records on `@` → `185.199.108.153`, `.109.153`, `.110.153`, `.111.153`, and a `CNAME` on `www` → `<user>.github.io.`. Quizzes are saved per web address, so Export before you change the domain and Import afterwards.

Any static host works, but it must use **https**.

## Host access lock

Only invited people can create and launch quizzes; players joining with a game code are never asked.

1. Open `https://buzzr.lol/access.html` (or `http://localhost:8000/access.html`) on your own device.
2. Enter who it's for, press 🎲 Generate (or type a long code), then **Make fingerprint line**.
3. Give the code to that person, paste the line into `ACCESS_CODES` in `js/access.js`, and push.

Delete a line to revoke that code. With an empty list there's no lock. The codes never go into the repo, only their fingerprints. The lock is a deterrent rather than real security, because the site is public.

## Network note

Players connect directly to the host browser when they can. When they can't (mobile data, guest Wi-Fi), the traffic goes through a [Metered](https://www.metered.ca/) TURN relay, configured in `js/config.js`. Those credentials are visible to anyone who loads the page; if they're abused, rotate them in the Metered dashboard and update that file.

## Files

`index.html` (page shell) · `css/buzzr.css` (design system) · `access.html` (access-code helper) · `js/` (`config`, `shared`, `access`, `sound`, `fx`, `templates`, `player`, `host`, `boot`) · `favicon.svg`.

See [SPEC.md](SPEC.md) for the architecture, data model, message protocol, scoring and game flow.
