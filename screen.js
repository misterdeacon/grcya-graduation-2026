(function () {
  const { Store, nominees, tally, ranked, esc, joinUrl, watchCore, palette, isOpen, timeLeft, fmt, pending, winnerOf, revealMs } = GRCYA;
  const $ = (id) => document.getElementById(id);
  const chart = $('chart'), crown = $('crown');
  const S = { live: null, awards: null, people: null, settings: null, votes: null, layout: 'board', liveLayout: null, crownHidden: false, crownFor: '' };
  let unVotes = null, votesFor, view = { key: '' };

  // QR + join link
  const url = joinUrl();
  $('join').textContent = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
  if (window.QRCode) new QRCode($('qr'), { text: url, width: 440, height: 440, colorDark: '#0E3B2C', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M });
  else $('qr').textContent = 'QR code failed to load';

  Store.ready.then(() => watchCore(S, sync)).catch((e) => { chart.innerHTML = `<div class="msg"><span>连不上服务器：${esc(e.message)}</span></div>`; });

  function sync() {
    const aid = (S.live && S.live.awardId) || null;
    if (aid !== votesFor) {
      if (unVotes) unVotes();
      votesFor = aid; S.votes = null;
      unVotes = aid ? Store.watch('votes/' + aid, (v) => { S.votes = v; draw(); }) : null;
    }
    const ll = S.live && S.live.layout;
    if (ll && ll !== S.liveLayout) { S.liveLayout = ll; S.layout = ll; }
    draw();
  }

  function setLayout(l) { S.layout = l; S.crownHidden = true; draw(); }

  function draw() {
    const aid = S.live && S.live.awardId;
    const award = aid && S.awards && S.awards[aid];
    const evt = (S.settings && S.settings.title) || 'GRCYA Awards';
    document.querySelectorAll('.dock [data-layout]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.layout === S.layout)));

    // header
    $('title').textContent = S.layout === 'winners' ? evt + ' 得奖名单' : award ? award.title : evt;
    S.lastOpen = isOpen(S.live);
    updChip(award);
    $('chip').hidden = S.layout === 'winners';

    const noms = award ? nominees(S, aid) : [];
    const t = tally(noms, S.votes);
    $('voters').textContent = t.voters;
    $('tot').textContent = award ? `共 ${t.total} 票` : '';

    // reveal: 10-second countdown, then the winner's name
    const pend = award && !award.winner ? pending(S, aid) : null;
    const win = award ? winnerOf(S, aid) : null;
    const prevPhase = S.phase;
    S.phase = pend && pend.left > 0 ? 'count' : win ? 'crown' : '';
    if (prevPhase === 'count' && S.phase === '') Sound.stop();      // reveal cancelled
    if (S.phase === 'count') {
      if (!crown.classList.contains('count') || crown.dataset.at != pend.at) {
        Sound.roll(pend.left / 1000);
        crown.className = 'crown count'; crown.dataset.at = pend.at;
        const R2 = 54, C2 = 2 * Math.PI * R2;
        crown.innerHTML = `<p class="ca">${esc(award.title)}</p>
          <div class="cd"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="cd-bg" cx="60" cy="60" r="${R2}"/><circle class="cd-fg" cx="60" cy="60" r="${R2}" stroke-dasharray="${C2}" stroke-dashoffset="0"/></svg><b></b></div>
          <p class="cm">得主即将揭晓</p>`;
        S.cdNum = null;
      }
      crown.hidden = false;
      tickCount(pend);
    } else {
      crown.classList.remove('count'); delete crown.dataset.at;
      const crownKey = win ? aid + win : '';
      if (crownKey !== S.crownFor) { S.crownFor = crownKey; S.crownHidden = false; if (crownKey) { S.pop = true; } }
      if (crownKey && !S.crownHidden && S.layout !== 'winners') {
        const w = (S.people || {})[win];
        const v = (t.rows.find((r) => r.id === win) || {}).votes || 0;
        crown.innerHTML = `<p class="ca">${esc(award.title)}</p><p class="cn">${esc(w ? w.name : '')}</p><p class="cm">${v} 票 · 按空格查看票数</p>`;
        crown.className = 'crown' + (S.pop ? ' pop' : '');
        if (S.pop) { confetti(); if (S.booted) Sound.gong(); }
        S.pop = false;
        crown.hidden = false;
      } else crown.hidden = true;
    }

    if (S.layout === 'winners') return drawWinners();
    if (!award) return msg('wait', '', '投票即将开始');
    if (!noms.length) return msg('none', '', '还没有参与者名单');
    if (S.live.reveal === false) return msg('hide', t.total, '票已收到 · 结果稍后公布');
    if (S.layout === 'donut') return drawDonut(t);
    if (S.layout === 'board') return drawBoard(t);
    return drawBars(t);
  }

  function updChip(award) {
    const chip = $('chip');
    const left = timeLeft(S.live);
    const ended = S.live && (S.live.ended || (S.live.voting && S.live.endsAt));
    const aidC = S.live && S.live.awardId;
    const p = award && !award.winner ? pending(S, aidC) : null;
    const state = !award ? ['', '等待开始'] : (award.winner || (p && p.left <= 0)) ? ['won', '得主揭晓'] : p ? ['won', '揭晓倒数']
      : left > 0 ? ['open' + (left <= 30000 ? ' low' : ''), isFinite(left) ? '投票中 ' + fmt(left) : '投票中']
      : ended ? ['', '时间到'] : ['', '等待开始'];
    chip.className = 'chip ' + state[0]; chip.lastElementChild.textContent = state[1];
  }
  /* ---------- sound: drum roll during the countdown, gong on the reveal ----------
     Made with the Web Audio API (no sound files needed). To use your own clip instead,
     put e.g. reveal.mp3 in the repo and set revealSound: "reveal.mp3" in config.js —
     it starts playing when the countdown starts. */
  const Sound = (() => {
    const custom = (GRCYA.CFG && GRCYA.CFG.revealSound) || '';
    let on = false, ctx = null, master = null, verb = null, rollNodes = [], audio = null;
    try { on = localStorage.getItem('grcya-sound') === 'on'; } catch (e) {}
    const btn = document.createElement('button');
    btn.type = 'button'; btn.id = 'soundBtn';
    const label = () => { btn.textContent = on ? '🔊 声音开' : '🔇 开启声音'; btn.setAttribute('aria-pressed', String(on)); };
    label();
    document.getElementById('railBtn').before(btn);

    function init() {
      if (ctx) return ctx.resume();
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
      // small synthetic hall reverb
      verb = ctx.createConvolver();
      const len = ctx.sampleRate * 2.8, ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
      verb.buffer = ir; const vg = ctx.createGain(); vg.gain.value = 0.35; verb.connect(vg); vg.connect(master);
      if (custom) { audio = new Audio(custom); audio.preload = 'auto'; }
    }
    btn.addEventListener('click', () => {
      on = !on; label();
      try { localStorage.setItem('grcya-sound', on ? 'on' : 'off'); } catch (e) {}
      if (on) { init(); hit(ctx.currentTime + 0.02, 0.35); } else stop();
    });
    // Browsers only allow sound after a click on the page; any click/key unlocks it.
    const unlock = () => { if (on) init(); };
    addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);

    let noise = null;
    const noiseBuf = () => {
      if (noise) return noise;
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      return noise;
    };
    function hit(t, vol) {                     // one snare stroke
      const src = ctx.createBufferSource(); src.buffer = noiseBuf();
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900 + Math.random() * 400; bp.Q.value = 0.8;
      const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      src.connect(bp); bp.connect(g); g.connect(master); g.connect(verb);
      src.start(t, Math.random() * 0.5, 0.1); rollNodes.push(src);
    }
    function roll(secs) {
      if (!on) return; init(); stop();
      if (audio) { audio.currentTime = 0; audio.play().catch(() => {}); return; }
      const t0 = ctx.currentTime + 0.05, dur = Math.max(0.5, secs - 0.05);
      let t = t0;
      while (t < t0 + dur) {                    // strokes speed up and get louder
        const k = (t - t0) / dur;
        hit(t, 0.12 + 0.5 * k * k);
        t += 1 / (11 + 13 * k) * (0.9 + Math.random() * 0.2);
      }
      // low timpani rumble underneath
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 68;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.35, t0 + dur); g.gain.linearRampToValueAtTime(0, t0 + dur + 0.08);
      const trem = ctx.createOscillator(); trem.frequency.value = 18; const tg = ctx.createGain(); tg.gain.value = 0.12;
      trem.connect(tg); tg.connect(g.gain);
      o.connect(g); g.connect(master); o.start(t0); trem.start(t0); o.stop(t0 + dur + 0.1); trem.stop(t0 + dur + 0.1);
      rollNodes.push(o, trem);
    }
    function gong() {
      if (!on || audio) return; init();
      const t = ctx.currentTime + 0.01;
      // body: inharmonic partials with a long decay
      [[73, 0.55, 7], [124, 0.35, 6], [187, 0.3, 5.5], [261, 0.22, 4.5], [349, 0.16, 4], [462, 0.12, 3.2], [611, 0.08, 2.6], [797, 0.05, 2]].forEach(([f, v, d]) => {
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f * 1.03, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.4);
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g); g.connect(master); g.connect(verb); o.start(t); o.stop(t + d + 0.1);
      });
      // shimmer / crash on the strike
      const src = ctx.createBufferSource(); src.buffer = noiseBuf();
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4500;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.6);
      src.connect(hp); hp.connect(g); g.connect(master); g.connect(verb); src.start(t); src.stop(t + 1.7);
      // low thump
      const k = ctx.createOscillator(); k.frequency.setValueAtTime(110, t); k.frequency.exponentialRampToValueAtTime(45, t + 0.35);
      const kg = ctx.createGain(); kg.gain.setValueAtTime(0.8, t); kg.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      k.connect(kg); kg.connect(master); k.start(t); k.stop(t + 0.7);
    }
    function stop() {
      rollNodes.forEach((n) => { try { n.stop(); } catch (e) {} }); rollNodes = [];
      if (audio) { audio.pause(); }
    }
    return { roll, gong, stop };
  })();
  setTimeout(() => { S.booted = true; }, 2000);   // no gong for a winner that was already shown before the page opened

  function tickCount(p) {
    const n = Math.ceil(p.left / 1000);
    const fg = crown.querySelector('.cd-fg'); if (!fg) return;
    fg.style.strokeDashoffset = String(fg.getAttribute('stroke-dasharray') * (1 - p.left / revealMs()));
    if (n !== S.cdNum) {
      S.cdNum = n;
      const b = crown.querySelector('.cd b');
      b.textContent = n; b.classList.remove('tick'); void b.offsetWidth; b.classList.add('tick');
      crown.classList.toggle('last', n <= 3);
    }
  }

  function confetti() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = document.createElement('div'); box.className = 'confetti'; box.setAttribute('aria-hidden', 'true');
    const colors = ['#E8B84A', '#F6D88A', '#C23B4E', '#F4F1E6', '#7FC8A9'];
    for (let i = 0; i < 90; i++) {
      const p = document.createElement('i');
      p.style.left = Math.random() * 100 + '%';
      p.style.background = colors[i % colors.length];
      p.style.animationDelay = Math.random() * 0.6 + 's';
      p.style.animationDuration = 2.4 + Math.random() * 1.8 + 's';
      p.style.setProperty('--dx', (Math.random() * 240 - 120) + 'px');
      p.style.setProperty('--r', (Math.random() * 900 - 450) + 'deg');
      p.style.width = 6 + Math.random() * 8 + 'px';
      box.appendChild(p);
    }
    document.querySelector('.stage').appendChild(box);
    setTimeout(() => box.remove(), 5200);
  }

  setInterval(() => {
    if (!S.live) return;
    const aid = S.live.awardId; const award = aid && S.awards && S.awards[aid];
    const pend = award && !award.winner ? pending(S, aid) : null;
    const phase = pend && pend.left > 0 ? 'count' : (award && winnerOf(S, aid)) ? 'crown' : '';
    if (phase !== S.phase) return draw();
    if (phase === 'count') tickCount(pend);
    if (isOpen(S.live) !== S.lastOpen) draw();
    else updChip(S.live.awardId && S.awards && S.awards[S.live.awardId]);
  }, 100);

  function msg(kind, big, small) {
    const key = 'msg' + kind;
    if (view.key !== key) { view = { key }; chart.innerHTML = `<div class="msg"><b></b><span></span></div>`; }
    chart.querySelector('b').textContent = big; chart.querySelector('b').hidden = big === '';
    chart.querySelector('span').textContent = small;
  }

  /* ---------- bar chart ---------- */
  function drawBars(t) {
    const key = 'bar|' + t.rows.map((r) => r.id + r.name).join();
    if (view.key !== key) {
      chart.innerHTML = `<div class="bars${t.rows.length > 14 ? ' dense' : ''}">` + t.rows.map((r) =>
        `<div class="col"><div class="area"><span class="n">0</span><div class="b"></div></div><div class="lab" title="${esc(r.name)}">${esc(r.name)}</div></div>`).join('') + '</div>';
      const cols = chart.querySelectorAll('.col');
      view = { key, els: new Map(t.rows.map((r, i) => [r.id, cols[i]])) };
    }
    const max = Math.max(1, t.top);
    t.rows.forEach((r) => {
      const c = view.els.get(r.id);
      c.querySelector('.n').textContent = r.votes;
      c.querySelector('.b').style.height = `calc((100% - 2.4em) * ${r.votes / max})`;
      c.classList.toggle('lead', t.top > 0 && r.votes === t.top);
      c.classList.toggle('zero', r.votes === 0);
    });
  }

  /* ---------- donut ---------- */
  const R = 80, C = 2 * Math.PI * R;
  function drawDonut(t) {
    const key = 'donut|' + t.rows.map((r) => r.id + r.name).join();
    if (view.key !== key) {
      chart.innerHTML = `<div class="donut"><svg viewBox="0 0 200 200" role="img" aria-label="票数圆环图">
        <circle class="ring" cx="100" cy="100" r="${R}"/>
        <g transform="rotate(-90 100 100)">${t.rows.map((r) => `<circle class="seg" cx="100" cy="100" r="${R}" stroke="${palette[r.idx % palette.length]}" stroke-dasharray="0 ${C}"/>`).join('')}</g>
        <text class="ct" x="100" y="108">0</text><text class="cl" x="100" y="128">票</text></svg><ul class="legend"></ul></div>`;
      const segs = chart.querySelectorAll('.seg');
      view = { key, els: new Map(t.rows.map((r, i) => [r.id, segs[i]])) };
    }
    let acc = 0;
    const order = ranked(t.rows);
    order.forEach((r) => {
      const seg = view.els.get(r.id);
      const len = t.total ? (r.votes / t.total) * C : 0;
      const gap = len > 4 && t.total !== r.votes ? 1.5 : 0;
      seg.style.strokeDasharray = `${Math.max(0, len - gap)} ${C}`;
      seg.style.strokeDashoffset = String(-acc);
      acc += len;
    });
    chart.querySelector('.ct').textContent = t.total;
    const shown = order.filter((r) => r.votes > 0).slice(0, 8);
    const rest = order.filter((r) => r.votes > 0).slice(8);
    chart.querySelector('.legend').innerHTML = !shown.length ? '<li class="rest">还没有人投票</li>' :
      shown.map((r) => `<li><span class="sw" style="background:${palette[r.idx % palette.length]}"></span><span class="nm">${esc(r.name)}</span><span class="pc">${r.votes}<small>票</small></span></li>`).join('') +
      (rest.length ? `<li class="rest"><span></span><span>其他 ${rest.length} 位</span><span>${rest.reduce((s, r) => s + r.votes, 0)} 票</span></li>` : '');
  }

  /* ---------- top 10 board ---------- */
  function drawBoard(t) {
    const key = 'board|' + t.rows.map((r) => r.id + r.name).join();
    if (view.key !== key) {
      chart.innerHTML = '<div class="board">' + t.rows.map((r) =>
        `<div class="row" style="opacity:0"><span class="rk"></span><span class="track"><span class="fill"></span><span class="nm">${esc(r.name)}</span></span><span class="ct">0</span></div>`).join('') +
        '</div><div class="msg" hidden><span>还没有人投票</span></div>';
      const rows = chart.querySelectorAll('.row');
      view = { key, els: new Map(t.rows.map((r, i) => [r.id, rows[i]])) };
    }
    const h = chart.clientHeight / 10;
    const max = Math.max(1, t.top);
    let rank = 0, prev = null;
    ranked(t.rows).forEach((r, i) => {
      const el = view.els.get(r.id);
      if (r.votes !== prev) { rank = i + 1; prev = r.votes; }
      const show = i < 10 && r.votes > 0;
      el.style.height = h + 'px';
      el.style.transform = `translateY(${(show ? i : 10.5) * h}px)`;
      el.style.opacity = show ? 1 : 0;
      el.querySelector('.rk').textContent = rank;
      el.querySelector('.ct').textContent = r.votes;
      el.querySelector('.fill').style.width = (r.votes / max) * 100 + '%';
      el.classList.toggle('r1', show && rank === 1);
    });
    chart.querySelector('.msg').hidden = t.total > 0;
  }

  /* ---------- winners wall ---------- */
  function drawWinners() {
    const people = S.people || {};
    const html = GRCYA.list(S.awards).map((a) => {
      const wid = winnerOf(S, a.id); const w = wid && people[wid];
      return `<div class="plaque${w ? '' : ' tbd'}"><p>${esc(a.title)}</p><b>${w ? esc(w.name) : '待揭晓'}</b></div>`;
    }).join('');
    view = { key: 'winners' };
    chart.innerHTML = `<div class="wall">${html || '<div class="msg"><span>还没有奖项</span></div>'}</div>`;
  }

  /* ---------- controls ---------- */
  document.querySelectorAll('.dock [data-layout]').forEach((b) => b.addEventListener('click', () => setLayout(b.dataset.layout)));
  crown.addEventListener('click', () => { if (S.phase === 'crown') { S.crownHidden = true; draw(); } });
  const toggleRail = () => { document.body.classList.toggle('norail'); $('railBtn').textContent = document.body.classList.contains('norail') ? '显示二维码' : '隐藏二维码'; setTimeout(draw, 50); };
  const toggleFs = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); };
  $('railBtn').addEventListener('click', toggleRail);
  $('fsBtn').addEventListener('click', toggleFs);
  addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select')) return;
    const map = { 1: 'bar', 2: 'donut', 3: 'board', 4: 'winners' };
    if (map[e.key]) setLayout(map[e.key]);
    else if (e.key === 'f' || e.key === 'F') toggleFs();
    else if (e.key === 'q' || e.key === 'Q') toggleRail();
    else if (e.key === ' ' && S.crownFor && S.phase === 'crown') { e.preventDefault(); S.crownHidden = !S.crownHidden; draw(); }
  });
  addEventListener('resize', () => { if (view.key.startsWith('board')) draw(); });
})();
