(function () {
  const { Store, nominees, tally, ranked, esc, watchCore, isOpen, timeLeft, fmt, pending, winnerOf } = GRCYA;
  const app = document.getElementById('app');
  const S = { live: null, awards: null, people: null, settings: null, votes: null, pick: null, uid: null, key: '', loaded: 0, sending: false, err: '', lastOpen: null };
  let unVotes = null, votesFor;

  Store.onConnection((ok) => { document.getElementById('net').textContent = ok ? '' : '连接中断，重连中…'; });

  Store.ready.then((uid) => {
    S.uid = uid;
    watchCore(S, () => { S.loaded++; sync(); });
  }).catch((e) => {
    app.innerHTML = card('', '连不上投票服务器', '请检查网络后刷新页面。（' + esc(e.message) + '）');
  });

  function sync() {
    const aid = (S.live && S.live.awardId) || null;
    if (aid !== votesFor) {
      if (unVotes) unVotes();
      votesFor = aid; S.votes = null; S.pick = null; S.err = ''; S.key = '';
      unVotes = aid ? Store.watch('votes/' + aid, (v) => { S.votes = v; render(); }) : null;
    }
    render();
  }

  // countdown + auto-close when the timer runs out
  const phaseOf = () => {
    const aid = S.live && S.live.awardId; const a = aid && S.awards && S.awards[aid];
    if (!a) return '';
    const p = !a.winner && pending(S, aid);
    return p && p.left > 0 ? 'count' : winnerOf(S, aid) ? 'won' : '';
  };
  setInterval(() => {
    if (S.loaded < 4) return;
    if (isOpen(S.live) !== S.lastOpen || phaseOf() !== S.phase) return render();
    const cd = app.querySelector('[data-cd]');
    if (cd) { const p = pending(S, S.live.awardId); if (p) cd.textContent = Math.ceil(p.left / 1000); }
    const left = timeLeft(S.live);
    app.querySelectorAll('[data-timer]').forEach((el) => {
      el.hidden = !isFinite(left);
      el.textContent = '剩余 ' + fmt(left);
      el.classList.toggle('low', left <= 30000);
    });
  }, 250);

  const card = (icon, title, text, extra) =>
    `<div class="v-card">${icon ? `<div class="trophy" aria-hidden="true">${icon}</div>` : ''}<h2>${title}</h2>${extra || ''}<p>${text}</p></div>`;

  function paint(key, html) {
    if (key === S.key) return false;
    S.key = key; app.innerHTML = html; return true;
  }

  const nameOf = (id) => ((S.people || {})[id] || {}).name || '';

  function render() {
    if (S.loaded < 4) return;
    S.phase = phaseOf();
    document.getElementById('evt').textContent = (S.settings && S.settings.title) || 'GRCYA Awards';
    const aid = S.live && S.live.awardId;
    const award = aid && S.awards && S.awards[aid];
    const open = isOpen(S.live); S.lastOpen = open;
    const mine = S.votes && S.votes[S.uid];

    if (!award) return paint('wait', card('', '投票还没开始', '主持人开放投票后，奖项会自动出现在这里，不用刷新。'));
    const head = `<div class="v-head"><p class="v-kicker">现在投票</p><p class="v-timer" data-timer hidden></p></div><h1 class="v-award">${esc(award.title)}</h1>`;

    S.phase = phaseOf();
    if (S.phase === 'count') {
      const p = pending(S, aid);
      paint('count|' + aid + p.at, head + card('', '得主即将揭晓', '请看大屏幕', `<div class="winner" data-cd>${Math.ceil(p.left / 1000)}</div>`));
      return;
    }
    const win = winnerOf(S, aid);
    if (win) {
      paint('win|' + aid + win, head + card('🏆', '得主揭晓', '恭喜！下一个奖项开始时会自动出现。', `<div class="winner">${esc(nameOf(win))}</div>`) + '<section class="v-live" id="live"></section>');
      return drawLive(aid);
    }
    if (mine) {
      paint('locked|' + aid + mine, head + card('✓', `你投给了 ${esc(nameOf(mine))}`, '每人一票，投出后不能更改。') + '<section class="v-live" id="live"></section>');
      return drawLive(aid);
    }
    if (!open) {
      const ended = S.live.ended || (S.live.voting && S.live.endsAt);
      paint('closed|' + aid + (ended ? 'e' : ''), head + (ended
        ? card('⏰', '投票已截止', '这一轮你没有投票。结果请看大屏幕。')
        : card('', '投票暂未开放', '主持人开始后就可以投，请留在这个页面。')) + '<section class="v-live" id="live"></section>');
      return drawLive(aid);
    }

    const noms = nominees(S, aid);
    const key = 'open|' + aid + '|' + noms.map((n) => n.id + ':' + n.name).join(',');
    if (paint(key, head +
      `<p class="v-hint">选一位，再按下方按钮确认。<b>每人一票，投出后不能更改。</b></p>` +
      (noms.length > 10 ? `<label class="sr" for="q">搜索名字</label><input id="q" class="v-search" type="search" placeholder="搜索名字" autocomplete="off">` : '') +
      `<ul class="v-list" id="list">${noms.map((n) => `<li data-name="${esc(n.name.toLowerCase())}"><button type="button" class="v-opt" data-id="${esc(n.id)}" aria-pressed="false"><span class="dot"></span><span>${esc(n.name)}</span></button></li>`).join('')}</ul>` +
      `<p class="v-empty" id="none" hidden>没有找到这个名字。</p>` +
      `<div class="v-dock"><p class="v-status" id="status" aria-live="polite"></p><button type="button" class="v-submit" id="go" disabled>选择一位</button></div>`)) {
      wire(aid);
    }
    if (S.pick && !noms.some((n) => n.id === S.pick)) S.pick = null;
    update();
  }

  function wire(aid) {
    app.querySelector('#list').addEventListener('click', (e) => {
      const b = e.target.closest('.v-opt'); if (!b || S.sending) return;
      S.pick = b.dataset.id; S.err = ''; update();
    });
    const q = app.querySelector('#q');
    if (q) q.addEventListener('input', () => {
      const t = q.value.trim().toLowerCase(); let shown = 0;
      app.querySelectorAll('#list li').forEach((li) => { const hit = !t || li.dataset.name.includes(t); li.hidden = !hit; if (hit) shown++; });
      app.querySelector('#none').hidden = shown > 0;
    });
    app.querySelector('#go').addEventListener('click', async () => {
      if (!S.pick || S.sending) return;
      S.sending = true; S.err = ''; update();
      try {
        await Store.set(`votes/${aid}/${S.uid}`, S.pick);
      } catch (e) {
        S.err = /permission/i.test(e.message) ? '没有投进去：时间已到，或这台手机已经投过了。' : '提交失败，请再按一次。';
      }
      S.sending = false; update();
    });
  }

  function update() {
    const go = app.querySelector('#go'); if (!go) return;
    app.querySelectorAll('.v-opt').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === S.pick)));
    const st = app.querySelector('#status');
    st.className = 'v-status' + (S.err ? ' err' : '');
    st.textContent = S.err || (S.pick ? '确认后就锁定，不能改。' : '');
    go.disabled = !S.pick || S.sending;
    go.textContent = S.sending ? '提交中…' : S.pick ? `确认投给 ${nameOf(S.pick)}` : '选择一位';
  }

  // live counts on the phone (top 10), once the person has voted or voting is closed
  function drawLive(aid) {
    const el = app.querySelector('#live'); if (!el) return;
    if (S.live.reveal === false) { el.innerHTML = '<p class="v-hint">票数暂时隐藏，等主持人公布。</p>'; return; }
    const t = tally(nominees(S, aid), S.votes);
    const rows = ranked(t.rows).filter((r) => r.votes > 0).slice(0, 10);
    const max = Math.max(1, t.top);
    el.innerHTML = `<h3>实时票数 <span>共 ${t.total} 票</span></h3>` + (rows.length
      ? `<ol class="v-res">${rows.map((r) => `<li class="${r.votes === t.top ? 'lead' : ''}"><span class="f" style="width:${(r.votes / max) * 100}%"></span><span class="nm">${esc(r.name)}</span><b>${r.votes}</b></li>`).join('')}</ol>`
      : '<p class="v-hint">还没有人投票。</p>');
  }
})();
