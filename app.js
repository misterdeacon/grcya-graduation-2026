/* GRCYA Awards — shared data layer + helpers.
   Same API whether backed by Firebase Realtime Database or the local demo store. */
(function () {
  const CFG = window.GRCYA_CONFIG || {};
  const fb = CFG.firebase || {};
  const ROOT = String(CFG.rootPath || 'grcyaAwards').replace(/^\/+|\/+$/g, '');
  const DEMO = !fb.apiKey || /PASTE/i.test(fb.apiKey);
  if (!DEMO && typeof firebase === 'undefined') {
    document.addEventListener('DOMContentLoaded', () => { document.body.insertAdjacentHTML('afterbegin', '<p style="background:#C23B4E;color:#fff;padding:12px;margin:0">Firebase scripts failed to load. Check the network and refresh.</p>'); });
    throw new Error('Firebase SDK not loaded');
  }
  const full = (p) => (p ? ROOT + '/' + p : ROOT);

  let Store;

  if (!DEMO) {
    firebase.initializeApp(fb);
    const db = firebase.database();
    const auth = firebase.auth();
    // Participants are signed in anonymously in the background. A host who logged in with an email account keeps that account.
    const ready = new Promise((resolve, reject) => {
      const off = auth.onAuthStateChanged((u) => {
        if (u) { off(); resolve(u.uid); }
        else auth.signInAnonymously().catch(reject);
      });
    });
    let offset = 0;
    db.ref('.info/serverTimeOffset').on('value', (snap) => { offset = snap.val() || 0; });
    Store = {
      demo: false,
      ready,
      now: () => Date.now() + offset,
      watch(path, cb) {
        const r = db.ref(full(path));
        const h = (s) => cb(s.val());
        r.on('value', h, (e) => console.warn('watch failed:', path, e.message));
        return () => r.off('value', h);
      },
      get: (p) => db.ref(full(p)).once('value').then((s) => s.val()),
      set: (p, v) => db.ref(full(p)).set(v),
      update: (p, v) => db.ref(full(p)).update(v),
      remove: (p) => db.ref(full(p)).remove(),
      newId: () => db.ref().push().key,
      onConnection(cb) { db.ref('.info/connected').on('value', (s) => cb(s.val() === true)); },
      user: () => auth.currentUser,
      signInEmail: (email, pw) => auth.signInWithEmailAndPassword(email, pw),
      resetPassword: (email) => auth.sendPasswordResetEmail(email),
      signOut: () => auth.signOut()
    };
  } else {
    // Demo store: one JSON tree in localStorage, synced across tabs with the storage event.
    const KEY = 'grcya-awards-demo-v3';
    const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
    let tree = load();
    const subs = new Set();
    const parts = (p) => full(p).split('/').filter(Boolean);
    const clone = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
    const read = (p) => {
      let o = tree;
      for (const k of parts(p)) { if (o == null || typeof o !== 'object') return null; o = o[k]; }
      return clone(o);
    };
    const write = (p, v) => {
      const ks = parts(p); let o = tree;
      for (let i = 0; i < ks.length - 1; i++) {
        if (o[ks[i]] == null || typeof o[ks[i]] !== 'object') o[ks[i]] = {};
        o = o[ks[i]];
      }
      const last = ks[ks.length - 1];
      if (v == null) delete o[last]; else o[last] = clone(v);
    };
    const notify = () => subs.forEach((s) => s.cb(read(s.path)));
    const commit = () => { try { localStorage.setItem(KEY, JSON.stringify(tree)); } catch (e) {} notify(); };
    addEventListener('storage', (e) => { if (e.key === KEY) { tree = load(); notify(); } });

    // Each tab gets its own voter id, so several tabs = several voters when testing.
    let uid = sessionStorage.getItem('grcya-demo-uid');
    if (!uid) { uid = 'demo_' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('grcya-demo-uid', uid); }

    if (read('people') == null) {
      const names = ['Jaclyn', 'Boey', 'Wei Ling', 'Jun Hao', 'Mei Xin', 'Daniel', 'Hui Min', 'Kenneth', 'Sarah', 'Zi Yi', 'Ethan', 'Grace',
        'Hannah', 'Marcus', 'Xin Yi', 'Ryan', 'Pei Shan', 'Jia Hui', 'Aaron', 'Chloe', 'Yi Xuan', 'Jonathan', 'Kai Wen', 'Rachel'];
      const people = {}; names.forEach((n, i) => { people['p' + i] = { name: n, order: i }; });
      const titles = CFG.defaultAwards || ['最佳忠心服侍奖', '最佳伸出援手奖', '最佳时尚服装奖'];
      const awards = {}; titles.forEach((t, i) => { awards['a' + i] = { title: t, order: i }; });
      const votes = { a0: { v1: 'p1', v2: 'p1', v3: 'p0', v4: 'p1', v5: 'p3', v6: 'p0', v7: 'p5', v8: 'p1', v9: 'p14', v10: 'p0', v11: 'p19' } };
      tree = { [ROOT]: { people, awards, votes, settings: { title: 'GRCYA Awards 2026', onePrize: true, minutes: CFG.defaultMinutes || 2 },
        live: { awardId: 'a0', voting: true, endsAt: Date.now() + (CFG.defaultMinutes || 2) * 60000, reveal: true, layout: 'board' } } };
      try { localStorage.setItem(KEY, JSON.stringify(tree)); } catch (e) {}
    }

    Store = {
      demo: true,
      ready: Promise.resolve(uid),
      now: () => Date.now(),
      watch(path, cb) {
        const s = { path, cb }; subs.add(s);
        setTimeout(() => { if (subs.has(s)) cb(read(path)); });
        return () => subs.delete(s);
      },
      get: async (p) => read(p),
      set: async (p, v) => { write(p, v); commit(); },
      update: async (p, obj) => { for (const [k, v] of Object.entries(obj)) write(p ? p + '/' + k : k, v); commit(); },
      remove: async (p) => { write(p, null); commit(); },
      newId: () => 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      onConnection(cb) { cb(true); },
      resetDemo() { localStorage.removeItem(KEY); location.reload(); },
      user: () => ({ isAnonymous: true, uid }),
      signInEmail: async () => { throw Object.assign(new Error('demo'), { code: 'demo' }); },
      resetPassword: async () => {},
      signOut: async () => {}
    };
  }

  /* ---------- helpers ---------- */
  const list = (obj) => Object.entries(obj || {})
    .filter(([, v]) => v && typeof v === 'object')
    .map(([id, v]) => ({ id, ...v }))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  // Who can win this award. With "one prize per person" on, anyone who already won another award drops out.
  function nominees(state, awardId) {
    const people = list(state.people);
    if (!(state.settings && state.settings.onePrize)) return people;
    const taken = new Set(list(state.awards).filter((a) => a.id !== awardId && a.winner).map((a) => a.winner));
    return people.filter((p) => !taken.has(p.id));
  }

  function tally(noms, votes) {
    const count = {}; noms.forEach((n) => { count[n.id] = 0; });
    let total = 0;
    Object.values(votes || {}).forEach((v) => { if (v in count) { count[v]++; total++; } });
    const rows = noms.map((n, idx) => ({ id: n.id, name: n.name, idx, votes: count[n.id] }));
    const top = rows.reduce((m, r) => Math.max(m, r.votes), 0);
    return { rows, total, top, voters: Object.keys(votes || {}).length };
  }

  const ranked = (rows) => [...rows].sort((a, b) => b.votes - a.votes || a.idx - b.idx);

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function joinUrl() {
    if (CFG.joinUrl) return CFG.joinUrl;
    return new URL('index.html', location.href).href.replace(/index\.html$/, '');
  }

  // Host = anyone signed in with an email/password account you created in Firebase (Authentication → Users).
  async function isAdmin() {
    if (Store.demo) return true;
    const u = Store.user();
    return !!(u && !u.isAnonymous && (u.providerData || []).some((p) => p.providerId === 'password'));
  }

  // Watch the four shared nodes into one state object.
  function watchCore(state, onChange) {
    ['live', 'awards', 'people', 'settings'].forEach((k) => Store.watch(k, (v) => { state[k] = v; onChange(k); }));
  }

  // Voting is open while the host has it on and the 3-minute (or custom) timer hasn't run out.
  function timeLeft(live) {
    if (!live || !live.voting) return 0;
    if (!live.endsAt) return Infinity;
    return Math.max(0, live.endsAt - Store.now());
  }
  const isOpen = (live) => timeLeft(live) > 0;
  const fmt = (ms) => { if (!isFinite(ms)) return ''; const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  // Reveal countdown: host crowns someone -> live.pending {awardId, winner, at}; the name shows when the clock reaches `at`.
  function pending(state, awardId) {
    const p = state.live && state.live.pending;
    if (!p || p.awardId !== awardId) return null;
    return { winner: p.winner, at: p.at, left: Math.max(0, p.at - Store.now()) };
  }
  function winnerOf(state, awardId) {
    const a = state.awards && state.awards[awardId];
    if (a && a.winner) return a.winner;
    const p = pending(state, awardId);
    return p && p.left <= 0 ? p.winner : null;
  }
  const revealMs = () => (Number(CFG.revealSeconds) || 5) * 1000;

  const palette = ['#E8B84A', '#C23B4E', '#7FC8A9', '#8DB6E8', '#B58BD6', '#EE8B4A', '#F2A7B8', '#B9C36A', '#3FA7A0', '#D9C59A'];

  window.GRCYA = { Store, DEMO, ROOT, CFG, list, nominees, tally, ranked, esc, joinUrl, isAdmin, watchCore, palette, timeLeft, isOpen, fmt, pending, winnerOf, revealMs };

  if (DEMO) {
    document.addEventListener('DOMContentLoaded', () => {
      const b = document.createElement('div');
      b.className = 'demo-flag';
      b.innerHTML = 'Demo mode — data stays in this browser. <button type="button">Reset demo</button>';
      b.querySelector('button').onclick = () => Store.resetDemo();
      document.body.prepend(b);
    });
  }
})();
