# GRCYA Awards — live voting + leaderboard

Static site for GitHub Pages, Firebase Realtime Database (free Spark plan) as the live backend.

| Page | Who | What |
|---|---|---|
| `index.html` | Everyone (phones) | Vote for the current award. One vote, locked once confirmed; then shows live counts. |
| `screen.html` | Projector / TV | QR code + live results: bar chart, donut, top 10 board, winners wall. Winner reveal. |
| `admin.html` | Host | Edit people and awards, switch award, start/stop voting, hide/show counts, crown the winner. |

## Try it first (no Firebase needed)
While `config.js` still says `PASTE_API_KEY`, the site runs in **demo mode** (data stays in your browser).
Run `python3 -m http.server` in this folder, then open admin, screen and a few index tabs — each tab counts as a separate voter.

## Go live
1. Firebase console → use the bingo project or create one.
   - **Build → Authentication → Sign-in method:** enable **Anonymous** (voters) and **Email/Password** (host).
   - **Authentication → Users → Add user:** create the host account(s) — email + password. Only these can log in to `admin.html`.
   - **Authentication → Settings → User actions:** untick **Enable create (sign-up)**, so nobody can make their own account.
   - **Authentication → Settings → Authorized domains → add `<your-username>.github.io`.**
   - **Build → Realtime Database → Create database** (Singapore `asia-southeast1` is closest).
2. **Realtime Database → Rules**: paste `database.rules.json`.
   If the database already has rules for another app, merge — keep both top-level keys inside `"rules"`.
3. **Project settings → Your apps → Web app** → copy the config into `config.js` (include `databaseURL`).
4. Push the folder to GitHub, enable Pages.
5. Open `admin.html` and log in with the host account. Use **退出登录** to sign out.

## On the night
1. The 10 awards from `config.js` load automatically the first time admin opens. Admin: add up to 40 people (type a name, or paste many separated by commas/new lines; ✕ twice to delete), award titles, tick **每人最多得一个奖** if everyone should get a turn.
2. Put `screen.html` on the projector (F = fullscreen, Q = hide QR).
3. For each award: choose it → **开始投票** (2-minute countdown on phones, screen and admin; **+30 秒** to extend) → voting closes by itself → **颁给 TA · 倒数揭晓** (screen counts down 10 seconds, then reveals the name with confetti; **取消揭晓** stops it; Space flips between winner and counts) → **下一个奖项**.
   Keep `admin.html` open — it closes voting when the timer ends. Even if it's closed, phones and the database stop accepting votes at the deadline.
4. Ties are shown in admin — you pick the winner.

## Notes
- One vote per device per award, locked once submitted (enforced by the database rules). After voting, the phone shows live counts.
- Anonymous login: Clearing browser data or switching browsers gives another vote — fine for a friendly event, not a secure election.
- The free plan allows **100 simultaneous connections**. Each phone and screen is one.
- Votes are only accepted while the award is live and open; the database rules enforce this, not just the page.
