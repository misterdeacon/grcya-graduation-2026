(function () {
  const { Store, list, nominees, tally, ranked, esc, isAdmin, watchCore, isOpen, timeLeft, fmt, pending, revealMs, CFG } = GRCYA;
  const root = document.getElementById('root');
  const S = { live: null, awards: null, people: null, settings: null, votes: null, uid: null, loaded: 0 };
  let unVotes = null, votesFor, built = false, closing = false, finishing = false, seeded = false;
  const MAX = 40;

  const toast = (t, long) => { const el = document.getElementById('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), long ? 6000 : 2200); };
  const run = async (fn, ok) => { try { await fn(); if (ok) toast(ok); } catch (e) { toast('没有保存：' + (/permission/i.test(e.message) ? '没有权限，请确认 Firebase Rules 已更新并发布' : e.message), true); } };
  // Two taps to confirm anything destructive (no pop-up dialogs).
  function twoTap(btn, label, fn) {
    if (btn.classList.contains('armed')) { btn.classList.remove('armed'); btn.textContent = btn.dataset.orig; clearTimeout(btn._t); return fn(); }
    btn.dataset.orig = btn.textContent; btn.classList.add('armed'); btn.textContent = label;
    btn._t = setTimeout(() => { btn.classList.remove('armed'); btn.textContent = btn.dataset.orig; }, 3000);
  }
  const minutes = () => Math.max(0.5, Number((S.settings && S.settings.minutes) || CFG.defaultMinutes || 2));

  Store.ready.then(async (uid) => {
    S.uid = uid;
    if (!(await isAdmin())) {
      const u = Store.user();
      if (u && !u.isAnonymous) await Store.signOut();   // some other kind of account: back to the login form
      return gate();
    }
    signedInBar();
    watchCore(S, () => { S.loaded++; sync(); });
  }).catch((e) => { root.innerHTML = `<div class="panel gate"><h2>连不上 Firebase</h2><p class="sub">${esc(e.message)}</p><p class="note">请检查 config.js，并确认 Firebase 已开启 Anonymous 登录。</p></div>`; });

  const authMsg = (e) => ({
    'auth/operation-not-allowed': 'Firebase 里还没开启 Email/Password 登录（Authentication → Sign-in method）。',
    'auth/invalid-credential': '邮箱或密码不对。', 'auth/invalid-login-credentials': '邮箱或密码不对。',
    'auth/wrong-password': '邮箱或密码不对。', 'auth/user-not-found': '邮箱或密码不对。', 'auth/invalid-email': '邮箱格式不对。',
    'auth/too-many-requests': '尝试太多次，请稍后再试。', 'auth/network-request-failed': '网络连接失败，请再试一次。',
    demo: '演示模式不需要登录。填好 config.js 之后登录才会生效。'
  }[e.code] || e.message);

  function gate() {
    root.innerHTML = `<div class="panel gate login">
      <h2>主持人登录</h2>
      <p class="sub">用在 Firebase 开好的主持人账号登录。投票的人不需要登录。</p>
      <form id="eForm" novalidate>
        <label for="em">邮箱</label><input type="email" id="em" autocomplete="username" required>
        <label for="pw">密码</label><input type="password" id="pw" autocomplete="current-password" required>
        <button class="btn pine" type="submit" id="eBtn">登录</button>
      </form>
      <button class="btn quiet" id="forgot" type="button">忘记密码？</button>
      <p class="err" id="err" role="alert"></p>
    </div>`;
    const err = root.querySelector('#err');
    root.querySelector('#eForm').onsubmit = async (e) => {
      e.preventDefault();
      const em = root.querySelector('#em').value.trim(), pw = root.querySelector('#pw').value, btn = root.querySelector('#eBtn');
      if (!em || !pw) { err.textContent = '请输入邮箱和密码。'; return; }
      err.textContent = ''; btn.disabled = true; btn.textContent = '登录中…';
      try { await Store.signInEmail(em, pw); location.reload(); }
      catch (x) { err.textContent = authMsg(x); btn.disabled = false; btn.textContent = '登录'; }
    };
    root.querySelector('#forgot').onclick = async () => {
      const em = root.querySelector('#em').value.trim();
      if (!em) { err.textContent = '先在上面输入邮箱，再按「忘记密码」。'; return; }
      try { await Store.resetPassword(em); err.textContent = ''; toast('如果这个邮箱有账号，重设密码的邮件已发出'); } catch (x) { err.textContent = authMsg(x); }
    };
  }

  function signedInBar() {
    const u = Store.user() || {};
    if (Store.demo || u.isAnonymous) return;
    const top = document.querySelector('.a-top');
    top.insertAdjacentHTML('beforeend', `<span class="who">${esc(u.email || u.displayName || '')}</span><button class="btn quiet out" id="logout" type="button">退出登录</button>`);
    top.querySelector('#logout').onclick = () => Store.signOut().then(() => location.reload());
  }

  function sync(changed) {
    const aid = (S.live && S.live.awardId) || null;
    if (aid !== votesFor) {
      if (unVotes) unVotes();
      votesFor = aid; S.votes = null;
      unVotes = aid ? Store.watch('votes/' + aid, (v) => { S.votes = v; renderLive(); }) : null;
    }
    if (S.loaded < 4) return;
    if (!seeded) { seeded = true; applyPreset(); }
    if (!built) build();
    renderLive(); renderLists();
  }

  // Countdown + close voting automatically when time is up (keep this page open during the event).
  setInterval(() => {
    if (!built || !S.live) return;
    const left = timeLeft(S.live);
    const clock = root.querySelector('#clock');
    clock.textContent = S.live.voting ? (isFinite(left) ? fmt(left) : '∞') : fmt(minutes() * 60000);
    clock.classList.toggle('low', S.live.voting && left <= 30000);
    const pd = S.live.pending;
    const pc = root.querySelector('#pendClock');
    if (pd) {
      const pl = Math.max(0, pd.at - Store.now());
      if (pc) pc.textContent = Math.ceil(pl / 1000);
      if (pl <= 0 && !finishing) {
        finishing = true;
        Store.update('awards/' + pd.awardId, { winner: pd.winner })
          .then(() => Store.update('live', { pending: null }))
          .catch((e) => toast('揭晓没有保存：' + e.message))
          .finally(() => { finishing = false; });
      }
    }
    if (S.live.voting && S.live.endsAt && left <= 0 && !closing) {
      closing = true;
      Store.update('live', { voting: false, ended: true }).then(() => toast('时间到，投票已自动截止')).finally(() => { closing = false; });
    }
  }, 250);

  function build() {
    built = true;
    root.innerHTML = `<main class="a-main">
      <div>
        <section class="panel" id="livePanel">
          <h2>现场控制</h2>
          <p class="sub">选好奖项后开始投票，倒计时结束会自动截止。大家的手机和大屏幕会自动跟着切换。</p>
          <div class="a-row"><label for="cur" class="sr">当前奖项</label><select id="cur"></select><button class="btn" id="next">下一个奖项</button></div>
          <div class="big-state"><span class="clock" id="clock">3:00</span><button class="btn go" id="vote"></button><button class="btn" id="extend">+30 秒</button></div>
          <div class="a-row"><button class="btn" id="reveal"></button></div>
          <div class="a-row"><label>大屏幕显示</label><span class="seg" id="layout">
            <button class="btn" data-l="bar">柱状图</button><button class="btn" data-l="donut">圆环图</button><button class="btn" data-l="board">前十榜</button><button class="btn" data-l="winners">得奖名单</button></span></div>
          <div id="tallyBox"></div>
          <div class="a-row" style="margin-top:12px"><button class="btn quiet" id="clearVotes">清空本奖项票数</button></div>
        </section>
        <section class="panel">
          <h2>颁奖结果</h2>
          <ul class="results-list" id="results"></ul>
        </section>
      </div>
      <div>
        <section class="panel">
          <h2>参与者 <span class="note" id="peopleCount"></span></h2>
          <p class="sub">所有奖项的候选人。可以一次贴多个名字，用换行或逗号分开。</p>
          <div class="a-row"><label for="addName" class="sr">名字</label><input type="text" id="addName" placeholder="输入名字" autocomplete="off"><button class="btn pine" id="addBtn">添加</button></div>
          <ul class="people" id="people"></ul>
        </section>
        <section class="panel">
          <h2>活动设置</h2>
          <div class="a-row"><label for="evtTitle" class="sr">活动名称</label><input type="text" id="evtTitle" placeholder="活动名称"><button class="btn pine" id="saveEvt">保存</button></div>
          <div class="a-row"><label for="mins">每轮投票时间</label><input type="number" id="mins" min="0.5" max="30" step="0.5"><label>分钟</label></div>
          <label class="check"><input type="checkbox" id="onePrize"><span>每人最多得一个奖<br><span class="note">已经得奖的人，不会出现在之后奖项的候选名单里，让更多人拿到奖。</span></span></label>
        </section>
        <section class="panel">
          <h2>奖项</h2>
          <p class="sub">一行一个奖项，按颁奖顺序排列。</p>
          <textarea id="awardsTxt" spellcheck="false" style="min-height:140px"></textarea>
          <div class="a-row" style="margin-top:10px"><button class="btn pine" id="saveAwards">保存奖项</button><button class="btn" id="loadDefault">载入默认奖项</button></div>
        </section>
        <section class="panel">
          <h2>重新开始</h2>
          <p class="sub">清空所有奖项的票数和得主，名单和奖项保留。</p>
          <button class="btn warn" id="resetAll">清空全部票数和得主</button>
        </section>
      </div></main>`;

    const $ = (s) => root.querySelector(s);
    const liveAward = () => S.live && S.live.awardId;
    $('#cur').onchange = (e) => run(() => Store.update('live', { awardId: e.target.value || null, voting: false, endsAt: null, ended: null, pending: null, layout: 'board' }), '已切换奖项');
    $('#next').onclick = () => {
      const as = list(S.awards); const i = as.findIndex((a) => a.id === liveAward());
      const nx = as.slice(i + 1).find((a) => !a.winner) || as[i + 1];
      if (!nx) return toast('已经是最后一个奖项');
      run(() => Store.update('live', { awardId: nx.id, voting: false, endsAt: null, ended: null, pending: null, layout: 'board' }), '下一个：' + nx.title);
    };
    $('#vote').onclick = () => {
      if (isOpen(S.live)) run(() => Store.update('live', { voting: false, ended: true }), '投票已停止');
      else run(() => Store.update('live', { voting: true, ended: null, endsAt: Store.now() + minutes() * 60000 }), `投票开始，${fmt(minutes() * 60000)}`);
    };
    $('#extend').onclick = () => {
      if (!isOpen(S.live) || !S.live.endsAt) return;
      run(() => Store.update('live', { endsAt: S.live.endsAt + 30000 }), '已加 30 秒');
    };
    $('#reveal').onclick = () => {
      const show = S.live && S.live.reveal === false;
      run(() => Store.update('live', { reveal: show }), show ? '已公布票数' : '已隐藏票数');
    };
    $('#layout').onclick = (e) => { const b = e.target.closest('[data-l]'); if (b) run(() => Store.update('live', { layout: b.dataset.l })); };
    $('#saveEvt').onclick = () => run(() => Store.update('settings', { title: $('#evtTitle').value.trim() || 'GRCYA Awards' }), '已保存');
    $('#mins').onchange = (e) => { const m = Math.min(30, Math.max(0.5, Number(e.target.value) || 3)); run(() => Store.update('settings', { minutes: m }), `每轮 ${fmt(m * 60000)}`); };
    $('#onePrize').onchange = (e) => run(() => Store.update('settings', { onePrize: e.target.checked }), e.target.checked ? '已开启：每人最多一个奖' : '已关闭：可重复得奖');
    $('#saveAwards').onclick = () => run(saveAwards, '奖项已保存');
    $('#loadDefault').onclick = () => {
      const d = CFG.defaultAwards || [];
      if (!d.length) return toast('config.js 里没有 defaultAwards');
      $('#awardsTxt').value = d.join('\n'); $('#awardsTxt').focus();
      toast('已填入 config.js 的奖项，按「保存奖项」生效');
    };

    const add = () => {
      const names = $('#addName').value.split(/[\n,，、]+/).map((x) => x.trim()).filter(Boolean);
      if (!names.length) return;
      const ps = list(S.people); const have = new Set(ps.map((p) => p.name.toLowerCase()));
      const fresh = [...new Set(names)].filter((n) => !have.has(n.toLowerCase()));
      if (!fresh.length) return toast('名单里已经有这个名字');
      if (ps.length + fresh.length > MAX) return toast(`最多 ${MAX} 人，现在还能加 ${Math.max(0, MAX - ps.length)} 人`);
      let order = ps.reduce((m, p) => Math.max(m, p.order ?? 0), -1);
      const upd = {}; fresh.forEach((n) => { upd[Store.newId()] = { name: n, order: ++order }; });
      run(() => Store.update('people', upd), fresh.length > 1 ? `已添加 ${fresh.length} 人` : `已添加 ${fresh[0]}`).then(() => { $('#addName').value = ''; $('#addName').focus(); });
    };
    $('#addBtn').onclick = add;
    $('#addName').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
    $('#addName').onpaste = () => setTimeout(() => { if (/[\n,，、]/.test($('#addName').value)) add(); });
    $('#people').onclick = (e) => {
      const b = e.target.closest('button[data-del]'); if (!b) return;
      const p = (S.people || {})[b.dataset.del]; if (!p) return;
      twoTap(b, '删除？', () => run(() => Store.remove('people/' + b.dataset.del), `已删除 ${p.name}`));
    };

    $('#clearVotes').onclick = (e) => { const aid = liveAward(); if (aid) twoTap(e.currentTarget, '再按一次确认清空', () => run(() => Store.remove('votes/' + aid), '本奖项票数已清空')); };
    $('#resetAll').onclick = (e) => twoTap(e.currentTarget, '再按一次确认清空全部', () => {
      const upd = {}; list(S.awards).forEach((a) => { upd[a.id + '/winner'] = null; });
      return run(async () => { await Store.remove('votes'); await Store.update('awards', upd); await Store.update('live', { voting: false, endsAt: null, ended: null, pending: null }); }, '已全部清空');
    });
    $('#tallyBox').onclick = (e) => {
      const aid = liveAward(); if (!aid) return;
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.crown) {
        const name = (S.people[b.dataset.crown] || {}).name;
        run(() => Store.update('live', { voting: false, ended: true, reveal: true, pending: { awardId: aid, winner: b.dataset.crown, at: Store.now() + revealMs() } }),
          `大屏幕开始倒数，${revealMs() / 1000} 秒后揭晓 ${name}`);
      } else if (b.id === 'cancelReveal') run(() => Store.update('live', { pending: null }), '已取消揭晓');
      else if (b.id === 'uncrown') run(() => Store.remove(`awards/${aid}/winner`), '已撤销得主');
    };
  }

  // Write the preset awards from config.js once per presetId (first host login, or after you change presetId).
  async function applyPreset() {
    const pid = CFG.presetId || 'default';
    if (S.settings && S.settings.presetId === pid) return;           // already applied once
    const clean = (a) => (Array.isArray(a) ? [...new Set(a.map((x) => String(x).trim()).filter(Boolean))] : []);
    const awardsIn = clean(CFG.defaultAwards), peopleIn = clean(CFG.defaultPeople).slice(0, MAX);
    if (!awardsIn.length && !peopleIn.length) return;

    // Keep existing ids (and winners) for names/titles that are already there.
    const awards = {}, byTitle = new Map(list(S.awards).map((a) => [a.title, a]));
    awardsIn.forEach((t, i) => { const o = byTitle.get(t); awards[o ? o.id : Store.newId()] = o && o.winner ? { title: t, order: i, winner: o.winner } : { title: t, order: i }; });
    const people = {}, byName = new Map(list(S.people).map((p) => [p.name.toLowerCase(), p]));
    peopleIn.forEach((n, i) => { const o = byName.get(n.toLowerCase()); people[o ? o.id : Store.newId()] = { name: n, order: i }; });

    const parts = [];
    await run(async () => {
      if (awardsIn.length) { await Store.set('awards', awards); parts.push(awardsIn.length + ' 个奖项'); }
      if (peopleIn.length) { await Store.set('people', people); parts.push(peopleIn.length + ' 位参与者'); }
      const st = { presetId: pid };
      await Store.update('live', { layout: 'board' });
      if (!S.settings || !S.settings.minutes) st.minutes = CFG.defaultMinutes || 2;
      await Store.update('settings', st);
      if (S.live && S.live.awardId && awardsIn.length && !awards[S.live.awardId]) await Store.update('live', { awardId: null, voting: false, endsAt: null, ended: null, pending: null });
      toast('已存入预设：' + parts.join('、'));
    });
  }

  async function saveAwards() {
    const old = list(S.awards); const byTitle = new Map(old.map((a) => [a.title, a]));
    const next = {};
    [...new Set(root.querySelector('#awardsTxt').value.split('\n').map((x) => x.trim()).filter(Boolean))].forEach((t, i) => {
      const o = byTitle.get(t);
      next[o ? o.id : Store.newId()] = o && o.winner ? { title: t, order: i, winner: o.winner } : { title: t, order: i };
    });
    await Store.set('awards', next);
    if (S.live && S.live.awardId && !next[S.live.awardId]) await Store.update('live', { awardId: null, voting: false, endsAt: null, ended: null });
  }

  function renderLive() {
    if (!built) return;
    const $ = (s) => root.querySelector(s);
    document.getElementById('evt').textContent = (S.settings && S.settings.title) || 'GRCYA Awards';
    const aid = S.live && S.live.awardId;
    const award = aid && S.awards && S.awards[aid];
    $('#cur').innerHTML = `<option value="">— 选择奖项 —</option>` + list(S.awards).map((a) => `<option value="${esc(a.id)}"${a.id === aid ? ' selected' : ''}>${esc(a.title)}${a.winner ? '（已颁）' : ''}</option>`).join('');

    const open = isOpen(S.live);
    const vb = $('#vote');
    vb.textContent = open ? '提前停止投票' : (S.live && S.live.ended ? '重新开始投票' : '开始投票');
    vb.className = 'btn ' + (open ? 'pine' : 'go');
    vb.disabled = !award || !!award.winner;
    $('#extend').disabled = !open || !S.live.endsAt;
    $('#reveal').textContent = S.live && S.live.reveal === false ? '公布票数' : '隐藏票数（制造悬念）';
    $('#reveal').disabled = !award;
    const lay = (S.live && S.live.layout) || 'board';
    root.querySelectorAll('#layout [data-l]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.l === lay)));
    $('#clearVotes').disabled = !award;

    const box = $('#tallyBox');
    if (!award) { box.innerHTML = '<p class="note">还没有选择奖项。</p>'; return; }
    const noms = nominees(S, aid);
    const t = tally(noms, S.votes);
    const rows = ranked(t.rows);
    const winner = award.winner && S.people && S.people[award.winner];
    const tied = t.top > 0 && rows.filter((r) => r.votes === t.top).length > 1;
    const pd = !award.winner ? pending(S, aid) : null;
    const busy = award.winner || pd;
    box.innerHTML =
      (pd ? `<div class="won-line">⏳ 倒数 <b id="pendClock">${Math.ceil(pd.left / 1000)}</b> 秒后揭晓 <b>${esc((S.people[pd.winner] || {}).name || '')}</b><span style="flex:1"></span><button class="btn quiet" id="cancelReveal">取消揭晓</button></div>` : '') +
      (award.winner ? `<div class="won-line">🏆 <b>${esc(winner ? winner.name : '（已删除）')}</b><span class="note" style="margin:0">已颁发</span><span style="flex:1"></span><button class="btn quiet" id="uncrown">撤销得主</button></div>` : '') +
      `<p class="note" style="margin:0 0 8px">${t.voters} 人投了 ${t.total} 票 · 候选 ${noms.length} 人${tied ? ' · <b style="color:var(--cran)">目前平票，请手动选择得主</b>' : ''}</p>` +
      `<div class="tally-wrap"><table class="tally"><thead><tr><th>候选人</th><th style="text-align:right">票数</th><th></th></tr></thead><tbody>` +
      rows.map((r) => `<tr class="${t.top > 0 && r.votes === t.top ? 'lead' : ''}"><td>${esc(r.name)}</td><td class="v">${r.votes}</td><td class="act">${busy || !r.votes ? '' : `<button class="btn gold" data-crown="${esc(r.id)}">颁给 TA · 倒数揭晓</button>`}</td></tr>`).join('') +
      `</tbody></table></div>`;
  }

  function renderLists() {
    const $ = (s) => root.querySelector(s);
    const ps = list(S.people), as = list(S.awards);
    $('#people').innerHTML = ps.map((p) => `<li>${esc(p.name)}<button type="button" data-del="${esc(p.id)}" aria-label="删除 ${esc(p.name)}">✕</button></li>`).join('') || '<li class="note">还没有参与者</li>';
    $('#peopleCount').textContent = `${ps.length} / ${MAX} 人`;
    if (document.activeElement !== $('#awardsTxt')) $('#awardsTxt').value = as.map((a) => a.title).join('\n');
    if (document.activeElement !== $('#evtTitle')) $('#evtTitle').value = (S.settings && S.settings.title) || '';
    if (document.activeElement !== $('#mins')) $('#mins').value = minutes();
    $('#onePrize').checked = !!(S.settings && S.settings.onePrize);
    $('#results').innerHTML = as.map((a) => {
      const w = a.winner && S.people && S.people[a.winner];
      return `<li class="${a.winner ? '' : 'tbd'}"><span>${esc(a.title)}</span><span>${a.winner ? esc(w ? w.name : '（已删除）') : '待揭晓'}</span></li>`;
    }).join('') || '<li class="tbd"><span>还没有奖项</span><span></span></li>';
  }
})();
