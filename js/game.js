/*
 * Legal Document: 판사가 되어 재판을 이끄는 텍스트 게임
 * 사건 데이터는 js/cases/*.js 가 window.LD_CASES 에 넣는다.
 * 판사의 이름·자리·봉급·재산은 js/career.js, 음악과 효과음은 js/sound.js 가 맡는다.
 * 주소 끝에 #사건id(예: #boramae)를 붙이면 그 사건을, 없으면 첫 번째 사건을 연다.
 */
{
  const CASES = window.LD_CASES || [];
  const CASE = CASES.find(c => '#' + c.id === location.hash) || CASES[0];
  const CAREER = window.LD_CAREER;
  const SOUND = window.LD_SOUND;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* 받침에 따라 ‘로/으로’를 붙인다 */
  const ro = w => { const c = w.charCodeAt(w.length - 1) - 0xac00, j = c >= 0 && c < 11172 ? c % 28 : 0; return w + (j === 0 || j === 8 ? '로' : '으로'); };
  const todayKo = () => { const d = new Date(); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`; };

  const MAX_Q = 2;
  const NUM = ['①', '②', '③', '④', '⑤', '⑥', '⑦'];
  const GRADE = { '최상': 'g-top', '상': 'g-mid', '하': 'g-low' };
  const SIDE = { pros: CASE.pros, def: CASE.def };
  const ENDING_IDS = Object.keys(CASE.endings);

  const fresh = () => ({ screen: 'title', started: false, asked: { pros: [], def: [] }, open: { pros: false, def: false }, verdict: null, hr: null, tab: 'doc' });
  let S = fresh();
  let typer = null;
  let pick = null;

  const title = $('#title');
  const dIntro = $('#dlg-intro');
  const dVerdict = $('#dlg-verdict');
  const dReset = $('#dlg-reset');
  const dEnd = $('#dlg-ending');
  const dName = $('#dlg-name');
  const dGuide = $('#dlg-guide');
  const dSet = $('#dlg-set');
  const show = d => { if (!d.open) d.showModal(); };

  /* 모은 엔딩: 이 브라우저에만 남는 편의 기록 */
  const KEY = 'ld-endings-' + CASE.id;
  const seen = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const markSeen = id => { try { const a = seen(); if (!a.includes(id)) localStorage.setItem(KEY, JSON.stringify(a.concat(id))); } catch (e) { /* 저장할 수 없는 환경 */ } };

  /* 사건 기록의 {court} {unit} {rank} {name} 을 판사의 지금 자리와 이름으로 바꾼다 */
  function fill(str) {
    const p = CAREER.post(), v = { court: p.court, unit: p.unit, rank: p.rank, title: p.title, name: CAREER.profile().name || '이름 없는 판사' };
    return String(str).replace(/\{(court|unit|rank|title|name)\}/g, (_, k) => v[k]);
  }

  const evi = n => CASE.evidence.find(e => e.no === n);
  const badge = e => e.exists ? `<b class="grade ${GRADE[e.grade]}">${esc(e.grade)}</b>` : '<b class="grade g-none">없음</b>';
  const chip = n => { const e = evi(n); return `<button type="button" class="chip" data-ev="${n}">증 제${n}호 ${esc(e.short)} ${badge(e)}</button>`; };

  /* ---------- 가운데: 공판기록 ---------- */
  function renderRecord() {
    const R = CASE.record, P = CASE.people;
    $('#doc-court').textContent = fill(R.court);
    $('#doc-case').innerHTML = `<b>${esc(CASE.title)}</b><span>${esc(CASE.theme)}</span>`;
    $('#doc-cover').innerHTML = R.cover.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(fill(v))}</td></tr>`).join('');
    $('#doc-summary').textContent = R.summary;
    $('#doc-timeline').innerHTML = R.timeline.map(([t, x]) => `<li><time>${esc(t)}</time><p>${esc(x)}</p></li>`).join('');

    const card = id => {
      const p = P[id];
      return `<div class="who${p.victim ? ' victim' : ''}"><span class="tag">${esc(p.tag)}</span>` +
        `<span class="nm">${esc(p.name)}<small>${esc(p.age)}세</small></span>` +
        `<span class="rl">${esc(p.role)}</span><span class="ac">${esc(p.note)}</span></div>`;
    };
    $('#doc-rel').innerHTML = R.rel.map(row => row.label
      ? `<p class="rel-mid">${esc(row.label)}</p>`
      : `<div class="rel-row">${row.cards.map((id, i) =>
          (i ? `<span class="rel-link${row.arrow ? ' arrow' : ''}">${esc(row.links[i - 1])}</span>` : '') + card(id)).join('')}</div>`
    ).join('');
    $('#doc-counsel').innerHTML = R.counsel.map(([r, n, x]) => `<div><dt>${esc(r)} ${esc(n)}</dt><dd>${esc(x)}</dd></div>`).join('');
    $('#doc-charge').textContent = R.charge;
    $('#doc-laws').innerHTML = R.laws.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('');
    $('#doc-legend').innerHTML = R.legend.map(([g, x]) => `<div><dt>${badge({ exists: true, grade: g })}</dt><dd>${esc(x)}</dd></div>`).join('');
    $('#doc-ev').innerHTML = CASE.evidence.map(e =>
      `<tr id="ev-${e.no}"${e.exists ? '' : ' class="missing"'}>` +
      `<td data-l="번호">증 제${e.no}호</td>` +
      `<td data-l="증거와 내용"><div><span class="nm">${esc(e.name)}</span><span class="ct">${esc(e.content)}</span></div></td>` +
      `<td data-l="여부">${e.exists ? '있음' : '없음'}</td>` +
      `<td data-l="상태">${e.exists ? badge(e) : '—'}</td>` +
      `<td data-l="정확성·신뢰성">${esc(e.note)}</td></tr>`
    ).join('');
    $('#doc-issues').innerHTML = R.issues.map(x => `<li>${esc(x)}</li>`).join('');
    $('#doc-note').textContent = R.note;

    const ep = `${CASE.episode} ${CASE.title}`;
    $('#bar-case').textContent = ep;
    $('#intro-h').textContent = ep;
    $('#intro-sub').textContent = CASE.theme;
    $('#intro-lead').textContent = CASE.intro;
    $('#intro-note').textContent = R.note;
    $('#intro-role').textContent = CAREER.profile().name ? fill('{name} {rank}님, 당신이 이 사건의 재판장입니다.') : '당신은 이 사건의 재판장입니다.';
  }

  /* ---------- 양옆: 검사석과 변호인석 ---------- */
  function exHTML(side, id) {
    const P = SIDE[side], q = P.questions.find(x => x.id === id);
    return `<li class="ex"><p class="ex-q"><span class="who-l">재판장</span>${esc(q.q)}</p>` +
      `<p class="ex-a"><span class="who-l">${esc(P.title)} ${esc(P.name)}</span><span class="ex-t">${esc(q.a)}</span></p>` +
      `<p class="ex-ev">${q.ev.map(chip).join('')}</p></li>`;
  }

  function renderSide(side) {
    const P = SIDE[side];
    $(`#${side}-name`).textContent = P.name;
    $(`#${side}-gist`).innerHTML =
      `<p class="claim">${esc(P.claim)}</p><ul>${P.points.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` +
      `<p class="demand"><span>${esc(P.demandLabel)}</span>${esc(P.demand)}</p>`;
    $(`#${side}-log`).innerHTML = S.asked[side].map(id => exHTML(side, id)).join('');
    renderQs(side);
  }

  function renderQs(side) {
    const P = SIDE[side], asked = S.asked[side], left = MAX_Q - asked.length;
    const closed = left <= 0 || !!S.verdict;
    $(`#${side}-left`).textContent = S.verdict ? '심리 종결' : left > 0 ? `남은 질문 ${left}회` : '질문 기회를 다 썼습니다';
    const pip = $(`#pip-${side}`);
    pip.textContent = S.verdict ? 0 : left;
    pip.classList.toggle('zero', closed);
    $(`#${side}-toggle`).setAttribute('aria-expanded', String(S.open[side]));
    const box = $(`#${side}-qs`);
    box.hidden = !S.open[side];
    box.innerHTML = P.questions.map(q => {
      const done = asked.includes(q.id);
      const off = done || closed || !!typer;
      const tag = done ? '질문함' : closed ? '기회 없음' : '';
      return `<button type="button" class="q${done ? ' done' : ''}${!done && closed ? ' locked' : ''}" data-side="${side}" data-q="${esc(q.id)}"${off ? ' disabled' : ''}>` +
        `<span>${esc(q.q)}</span>${tag ? `<em>${tag}</em>` : ''}</button>`;
    }).join('') +
      `<p class="qs-note">${S.verdict ? '판결이 선고되어 심리가 끝났습니다.' : closed ? '질문 기회를 모두 썼습니다.' : '세 질문 가운데 두 개만 할 수 있습니다.'}</p>`;
  }

  function ask(side, id) {
    const asked = S.asked[side];
    if (typer || S.verdict || asked.includes(id) || asked.length >= MAX_Q) return;
    asked.push(id);
    const log = $(`#${side}-log`);
    log.insertAdjacentHTML('beforeend', exHTML(side, id));
    const li = log.lastElementChild, t = $('.ex-t', li), evs = $('.ex-ev', li), full = t.textContent;
    let i = 0, timer = 0;
    const end = () => {
      clearInterval(timer);
      typer = null;
      t.textContent = full;
      evs.hidden = false;
      li.classList.remove('typing');
      $('#sr').textContent = `${SIDE[side].title}: ${full}`;
      renderQs('pros');
      renderQs('def');
      li.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
    };
    typer = { done: end };
    renderQs('pros');
    renderQs('def');
    if (calm()) { end(); return; }
    t.textContent = '';
    evs.hidden = true;
    li.classList.add('typing');
    li.scrollIntoView({ block: 'nearest' });
    timer = setInterval(() => {
      i += 2;
      t.textContent = full.slice(0, i);
      if (i >= full.length) end();
    }, 26);
  }

  function toggle(side) {
    S.open[side] = !S.open[side];
    renderQs(side);
    if (S.open[side]) $(`#${side}-qs`).scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
  }

  function setTab(tab) {
    S.tab = tab;
    document.body.dataset.tab = tab;
    $$('.tabs [data-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
  }

  function focusEv(n) {
    setTab('doc');
    const row = $('#ev-' + n);
    if (!row) return;
    row.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
    row.classList.remove('flash');
    void row.offsetWidth;
    row.classList.add('flash');
    clearTimeout(row.flashTimer);
    row.flashTimer = setTimeout(() => row.classList.remove('flash'), 2200);
  }

  /* ---------- 최종 판결 ---------- */
  function updateFinal() {
    $('#final-l').textContent = S.verdict ? '판결 결과 보기' : '최종 판결';
  }

  function openVerdict() {
    if (S.verdict) { showEnding(false); return; }
    if (typer) typer.done();
    const lp = MAX_Q - S.asked.pros.length, ld = MAX_Q - S.asked.def.length;
    const warn = $('#v-warn');
    warn.hidden = !(lp || ld);
    warn.textContent = `아직 하지 않은 질문이 있습니다. 검사 ${lp}회, 변호인 ${ld}회.`;
    $('#v-list').innerHTML = '<legend class="sr">선고할 주문</legend>' + CASE.verdicts.map((v, i) =>
      `<label class="opt" for="v-${esc(v.id)}"><input type="radio" name="verdict" id="v-${esc(v.id)}" value="${esc(v.id)}">` +
      `<span class="opt-n" aria-hidden="true">${NUM[i]}</span><span class="opt-b"><b>${esc(v.label)}</b>` +
      `<span class="opt-lines">${v.lines.map(([w, x]) => `<span><i>${esc(w)}</i>${esc(x)}</span>`).join('')}</span>` +
      `<span class="opt-r">${esc(v.reason)}</span></span></label>`
    ).join('');
    pick = null;
    stage('choose');
    show(dVerdict);
  }

  function stage(s) {
    $('#v-choose').hidden = s !== 'choose';
    $('#v-confirm').hidden = s !== 'confirm';
    $('#v-list').disabled = s === 'confirm';
    $('#v-next').disabled = !pick;
    if (s === 'confirm') {
      const i = CASE.verdicts.findIndex(v => v.id === pick);
      $('#v-confirm-t').textContent = `이 주문으로 선고합니다: ${NUM[i]} ${CASE.verdicts[i].label}. 선고한 판결은 되돌릴 수 없고, 결과는 인사와 봉급에 반영됩니다.`;
      $('#v-go').focus();
    }
  }

  function pronounce() {
    if (!pick) return;
    const v = CASE.verdicts.find(x => x.id === pick);
    S.verdict = pick;
    S.hr = CAREER.apply(v.ending);
    dVerdict.close();
    updateFinal();
    renderQs('pros');
    renderQs('def');
    renderProfile(true);
    SOUND.mode('none');
    strike(() => { SOUND.sting(v.ending, calm() ? 0.5 : 0.15); showEnding(true); });
  }

  function strike(next) {
    if (calm()) { SOUND.gavel([0]); next(); return; }
    const g = $('#gavel');
    g.hidden = false;
    g.classList.remove('go');
    void g.offsetWidth;
    g.classList.add('go');
    SOUND.gavel([0.37, 0.97, 1.57]);
    setTimeout(() => { g.hidden = true; g.classList.remove('go'); next(); }, 2000);
  }

  function reviewQs() {
    let key = 0, trap = 0, totalKey = 0;
    const block = side => {
      const P = SIDE[side];
      return `<div class="rq"><h4>${esc(P.title)}에게 한 질문</h4><ul>${P.questions.map(q => {
        const did = S.asked[side].includes(q.id);
        if (q.kind === 'key') totalKey++;
        if (did && q.kind === 'key') key++;
        if (did && q.kind !== 'key') trap++;
        return `<li class="${did ? 'did' : 'skip'}"><p class="rq-tags">` +
          `<span class="tagk ${q.kind === 'key' ? 'key' : 'trap'}">${q.kind === 'key' ? '핵심 단서' : '혼란 유도'}</span>` +
          `<span class="tagd">${did ? '질문함' : '묻지 않음'}</span></p>` +
          `<p class="rq-q">${esc(q.q)}</p><p class="rq-w">${esc(q.why)}</p></li>`;
      }).join('')}</ul></div>`;
    };
    const html = block('pros') + block('def');
    const tail = trap ? `판단을 흐리는 답변을 ${trap}번 들었습니다.` : '판단을 흐리는 질문은 피했습니다.';
    return `<p class="rq-sum">핵심 단서 ${totalKey}개 가운데 ${key}개를 들었고, ${tail}</p>` + html;
  }

  /* 인사 발령 카드 */
  function renderHR() {
    const h = S.hr, box = $('.hr');
    box.hidden = !h;
    if (!h) return;
    const won = CAREER.won;
    const post = (label, p) => `<span>${esc(label)}</span><b>${esc(p.court)}</b>${esc(p.title)}`;
    const notes = {
      promote: `${ro(h.to.title)} 승진했습니다.`,
      transfer: `${ro(h.to.court)} 영전했습니다. 그곳의 ${h.to.unit}에서 다시 올라갑니다.`,
      stay: '지금 자리를 지킵니다.',
      demote: `${ro(h.to.court)} 좌천되었습니다.`,
      fired: '탄핵으로 파면되었습니다. 처음 자리에서 다시 시작합니다.'
    };
    $('#hr-date').textContent = h.date;
    $('#hr-seal').textContent = h.label;
    $('#hr-from').innerHTML = post('이전 자리', h.from);
    $('#hr-to').innerHTML = post(h.move === 'fired' ? '다시 시작' : '새 자리', h.to);
    $('#hr-note').textContent = h.note || notes[h.move] || '';
    const rows = [['이번 달 봉급', h.paid ? `+${won(h.paid)}` : '지급되지 않음', h.paid ? 'plus' : 'minus']];
    if (h.cost) rows.push([h.costLabel, `−${won(h.cost)}`, 'minus']);
    rows.push(['재산', `${won(h.assets0)} → ${won(h.assets)}`, '']);
    rows.push(['앞으로 받을 봉급', `월 ${won(h.to.pay)}`, '']);
    $('#hr-money').innerHTML = rows.map(([k, v, c]) => `<div><dt>${esc(k)}</dt><dd${c ? ` class="${c}"` : ''}>${esc(v)}</dd></div>`).join('');
  }

  function showEnding(first) {
    const v = CASE.verdicts.find(x => x.id === S.verdict);
    if (!v) return;
    const E = CASE.endings[v.ending];
    if (first) markSeen(v.ending);
    const got = new Set(seen());
    got.add(v.ending);

    $('#end-seal').textContent = E.seal;
    $('#end-k').textContent = `엔딩 ${ENDING_IDS.indexOf(v.ending) + 1}, ${E.grade}`;
    $('#end-h').textContent = E.title;
    $('#clip-d').textContent = CASE.clipDate;
    $('#clip-h').textContent = v.headline;
    $('#clip-s').textContent = v.sub;
    $('#end-story').innerHTML = E.story.map(p => `<p>${esc(p)}</p>`).join('');
    renderHR();
    $('#end-order').innerHTML = `<p class="ord-l">${NUM[CASE.verdicts.indexOf(v)]} ${esc(v.label)}</p>` +
      `<ul class="ord">${v.lines.map(([w, x]) => `<li><span>${esc(w)}</span>${esc(x)}</li>`).join('')}</ul>`;
    $('#end-review').textContent = v.review;
    $('#end-qs').innerHTML = reviewQs();
    $('#end-actual').innerHTML = CASE.actual.map(([t, x]) => `<li><time>${esc(t)}</time><p>${esc(x)}</p></li>`).join('');
    $('#end-think').innerHTML = CASE.think.map(x => `<li>${esc(x)}</li>`).join('');
    $('#end-count').textContent = `${ENDING_IDS.filter(id => got.has(id)).length}/${ENDING_IDS.length}`;
    $('#end-slots').innerHTML = ENDING_IDS.map((id, i) => got.has(id)
      ? `<li class="got${id === v.ending ? ' now' : ''}"><b>${esc(CASE.endings[id].seal)}</b><span>엔딩 ${i + 1}</span></li>`
      : `<li><b>?</b><span>엔딩 ${i + 1}</span></li>`
    ).join('');
    show(dEnd);
    dEnd.scrollTop = 0;
  }

  /* ---------- 판사 정보: 명패, 봉급, 재산 ---------- */
  function renderProfile(flash) {
    const P = CAREER.profile(), p = CAREER.post();
    $('#t-post').textContent = p.title;
    const nm = $('#t-name');
    nm.textContent = P.name || '이름을 정해 주세요';
    nm.classList.toggle('empty', !P.name);
    $('#t-court').textContent = p.court;
    const pay = `월 ${CAREER.won(p.pay)}`, assets = CAREER.won(P.assets);
    [['#t-pay', pay], ['#bar-pay', pay], ['#t-assets', assets], ['#bar-assets', assets]].forEach(([sel, txt]) => {
      const el = $(sel);
      if (flash && el.textContent !== txt) { el.classList.remove('up'); void el.offsetWidth; el.classList.add('up'); }
      el.textContent = txt;
    });
    $('#t-btn-start').textContent = S.started && !S.verdict ? '이어하기' : '게임시작';
  }

  function stampPlate() {
    const pl = $('#t-plate');
    pl.classList.remove('stamped');
    void pl.offsetWidth;
    pl.classList.add('stamped');
  }

  /* ---------- 타이틀 화면 ---------- */
  let leaveTimer = 0;
  const setInert = on => ['.bar', '.tabs', '.court'].forEach(s => { $(s).inert = on; });

  function showTitle(focus) {
    clearTimeout(leaveTimer);
    if (typer) typer.done();
    [dIntro, dVerdict, dReset, dEnd, dGuide, dSet].forEach(d => { if (d.open) d.close(); });
    S.screen = 'title';
    renderProfile();
    setInert(true);
    title.classList.remove('leaving');
    title.hidden = false;
    title.scrollTop = 0;
    SOUND.mode('title');
    syncSound();
    if (focus) $('#t-btn-start').focus({ preventScroll: true });
  }

  function hideTitle() {
    S.screen = 'court';
    setInert(false);
    SOUND.mode('court');
    clearTimeout(leaveTimer);
    if (calm()) { title.hidden = true; return; }
    title.classList.add('leaving');
    leaveTimer = setTimeout(() => { title.hidden = true; title.classList.remove('leaving'); }, 380);
  }

  function startGame() {
    if (!CAREER.profile().name) { openName(startGame); return; }
    hideTitle();
    if (S.verdict) { reset(); return; }
    renderRecord();
    if (!S.started) showIntro();
  }

  /* 이름설정: 처음에는 임명장, 그다음부터는 이름만 바꾼다 */
  let afterName = null;
  function openName(next) {
    const P = CAREER.profile(), first = !P.name;
    afterName = typeof next === 'function' ? next : null;
    dName.classList.toggle('edit', !first);
    $('#name-k').textContent = first ? '임 명 장' : '이름설정';
    $('#name-h').textContent = first ? '판사의 이름을 정해 주세요' : '이름을 바꿉니다';
    $('#name-sub').textContent = first ? '이 이름이 명패와 공판기록에 적힙니다.' : `지금 이름은 ${P.name}입니다.`;
    $('#name-post').textContent = CAREER.post().full;
    $('#name-date').textContent = todayKo();
    $('#name-help').textContent = first ? `${CAREER.NAME_MAX}자까지. 나중에 ‘이름설정’에서 바꿀 수 있습니다.` : `${CAREER.NAME_MAX}자까지 쓸 수 있습니다.`;
    $('#name-ok').textContent = first ? '임명 받기' : '저장';
    $('#name-cancel').hidden = first;
    $('#name-err').hidden = true;
    const inp = $('#name-in');
    inp.value = P.name;
    inp.removeAttribute('aria-invalid');
    show(dName);
    inp.focus();
    if (P.name) inp.select();
  }

  /* 게임설명: 판결과 인사, 재판부 승진과 봉급, 법원 서열 */
  function openGuide() {
    const P = CAREER.profile(), here = CAREER.post(), won = CAREER.won;
    $('#g-rules').innerHTML = CAREER.RULES.map(r =>
      `<tr><td><b>${esc(r.result)}</b></td><td><span class="hr-l">${esc(r.hr)}</span><span class="hr-d">${esc(r.detail)}</span></td><td>${esc(r.money)}</td></tr>`
    ).join('');
    $('#g-div-court').textContent = `(${here.court})`;
    $('#g-divs').innerHTML = CAREER.DIVS.map((d, i) => {
      const p = CAREER.post(P.court, d), now = d === P.div;
      return `<tr${now ? ' class="now"' : ''}><td class="num">${i + 1}</td><th scope="row">${esc(p.title)}${now ? '<em>지금</em>' : ''}</th><td class="pay">월 ${esc(won(p.pay))}</td></tr>`;
    }).join('');
    $('#g-courts').innerHTML = CAREER.COURTS.map((c, i) => {
      const [lo, hi] = CAREER.payRange(c.id), now = c.id === P.court;
      return `<tr${now ? ' class="now"' : ''}><td class="num">${i + 1}</td><th scope="row">${esc(c.name)}${now ? '<em>지금</em>' : ''}${c.id === CAREER.START.court ? '<i>시작</i>' : ''}</th>` +
        `<td class="pay">월 ${esc(won(lo))} ~ ${esc(won(hi))}</td></tr>`;
    }).join('');
    show(dGuide);
    dGuide.scrollTop = 0;
  }

  /* 설정: 음악 소리, 소리 켜기·끄기 */
  function syncSound() {
    const st = SOUND.settings(), locked = SOUND.locked();
    const vol = $('#set-vol');
    vol.value = st.vol;
    vol.disabled = !st.on;
    $('#set-vol-o').textContent = `${st.vol}%`;
    $('#set-on').setAttribute('aria-checked', String(st.on));
    $('#set-on-t').textContent = st.on ? '켜짐' : '꺼짐';
    $('#btn-sound').setAttribute('aria-pressed', String(st.on));
    $('#set-note').textContent = !SOUND.supported ? '이 브라우저에서는 소리를 낼 수 없습니다.'
      : st.on && locked ? '브라우저는 화면을 한 번 누르기 전까지 소리를 막습니다. 아무 곳이나 누르면 음악이 시작됩니다.' : '';
    $('#t-music').hidden = !(SOUND.supported && st.on && locked);
  }

  /* 타이틀의 글자들이 음악의 심장 박동에 맞춰 조금 흔들린다. 음악이 없으면 3.3초마다 혼자 흔들린다.
     버튼은 흔들지 않는다. CSS 등장 애니메이션과 겹치지 않도록 translate 속성만 움직인다. */
  let musicBeats = false;
  function thumpTitle(strong) {
    if (S.screen !== 'title' || title.hidden || calm() || document.hidden) return;
    const a = strong ? 2.6 : 1.6, opt = { duration: strong ? 640 : 480, easing: 'ease-out' };
    const frames = { translate: [`${a}px ${-a * 0.6}px`, `${-a}px ${a * 0.6}px`, `${a * 0.45}px 0px`, `${-a * 0.2}px 0px`, '0px 0px'] };
    try {
      $$('.t-quote, .t-id, .t-logo, .t-sub').forEach(el => el.animate(frames, opt));
      $('.t-vig').animate({ opacity: [strong ? 0.74 : 0.86, 1] }, { duration: 700, easing: 'ease-out' });
    } catch (e) { /* Web Animations를 지원하지 않는 브라우저 */ }
  }
  SOUND.on('beat', thumpTitle);
  SOUND.on('state', st => { musicBeats = st.playing; syncSound(); });
  setInterval(() => { if (!musicBeats) thumpTitle(true); }, 3333);

  /* 브라우저는 첫 입력 전에는 소리를 막는다: 첫 클릭이나 키 입력 때 소리를 깨운다 */
  const wake = () => {
    SOUND.unlock();
    if (!SOUND.locked()) {
      window.removeEventListener('pointerdown', wake, true);
      window.removeEventListener('keydown', wake, true);
    }
  };
  window.addEventListener('pointerdown', wake, true);
  window.addEventListener('keydown', wake, true);

  /* ---------- 시작과 초기화 ---------- */
  function showIntro() {
    $('#intro-go').textContent = S.started ? '기록으로 돌아가기' : '개정합니다';
    show(dIntro);
  }

  function reset() {
    if (typer) typer.done();
    [dVerdict, dReset, dEnd].forEach(d => { if (d.open) d.close(); });
    S = Object.assign(fresh(), { screen: 'court' });
    pick = null;
    renderRecord();
    renderSide('pros');
    renderSide('def');
    setTab('doc');
    updateFinal();
    renderProfile();
    ['#pane-pros', '#pane-doc', '#pane-def'].forEach(s => { $(s).scrollTop = 0; });
    SOUND.mode('court');
    showIntro();
  }

  function start(data) {
    const d = data && typeof data === 'object' ? data : {};
    const keep = side => {
      const list = d.asked && Array.isArray(d.asked[side]) ? d.asked[side] : [];
      return list.filter((id, i) => list.indexOf(id) === i && SIDE[side].questions.some(q => q.id === id)).slice(0, MAX_Q);
    };
    S = Object.assign(fresh(), {
      screen: d.screen === 'court' ? 'court' : 'title',
      started: !!d.started,
      asked: { pros: keep('pros'), def: keep('def') },
      open: { pros: !!(d.open && d.open.pros), def: !!(d.open && d.open.def) },
      verdict: CASE.verdicts.some(v => v.id === d.verdict) ? d.verdict : null,
      tab: ['pros', 'doc', 'def'].includes(d.tab) ? d.tab : 'doc'
    });
    S.hr = S.verdict && d.hr && typeof d.hr === 'object' && d.hr.from && d.hr.to ? d.hr : null;
    renderRecord();
    renderSide('pros');
    renderSide('def');
    setTab(S.tab);
    updateFinal();
    renderProfile();
    syncSound();
    if (S.screen === 'title') {
      showTitle(false);
      if (!CAREER.profile().name) {
        setTimeout(() => { if (S.screen === 'title' && !$('dialog[open]')) openName(); }, calm() ? 0 : 1100);
      }
    } else {
      title.hidden = true;
      setInert(false);
      SOUND.mode('court');
      if (!S.started) showIntro();
    }
  }

  /* ---------- 이벤트 ---------- */
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-ev], [data-q], [data-go], .tabs [data-tab], .ask-toggle, .ex.typing');
    if (!el) return;
    if (el.matches('.ex.typing')) { if (typer) typer.done(); return; }
    if (el.dataset.ev) { focusEv(Number(el.dataset.ev)); return; }
    if (el.matches('.ask-toggle')) { toggle(el.dataset.side); return; }
    if (el.dataset.q) { ask(el.dataset.side, el.dataset.q); return; }
    if (el.dataset.go) { const t = document.getElementById(el.dataset.go); if (t) t.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); return; }
    if (el.dataset.tab) setTab(el.dataset.tab);
  });

  $('#btn-final').addEventListener('click', openVerdict);
  $('#btn-help').addEventListener('click', showIntro);
  $('#btn-reset').addEventListener('click', () => show(dReset));
  $('#btn-title').addEventListener('click', () => showTitle(true));
  $('#btn-sound').addEventListener('click', () => { SOUND.setOn(!SOUND.settings().on); syncSound(); });
  $('#reset-go').addEventListener('click', reset);
  dIntro.addEventListener('close', () => { S.started = true; renderProfile(); });

  $('#v-list').addEventListener('change', e => {
    if (!e.target.matches('input[name=verdict]')) return;
    pick = e.target.value;
    $$('.opt', dVerdict).forEach(o => o.classList.toggle('on', o.contains(e.target)));
    stage('choose');
  });
  $('#v-next').addEventListener('click', () => { if (pick) stage('confirm'); });
  $('#v-back').addEventListener('click', () => stage('choose'));
  $('#v-go').addEventListener('click', pronounce);
  $('#end-close').addEventListener('click', () => dEnd.close());
  $('#end-title').addEventListener('click', () => showTitle(true));
  $('#end-again').addEventListener('click', reset);
  dEnd.addEventListener('close', () => { if (S.screen === 'court') SOUND.mode('court'); });

  $('#t-btn-start').addEventListener('click', startGame);
  $('#t-btn-name').addEventListener('click', () => openName());
  $('#t-btn-guide').addEventListener('click', openGuide);
  $('#t-btn-set').addEventListener('click', () => { syncSound(); show(dSet); });
  $('#t-music').addEventListener('click', () => { SOUND.unlock(); syncSound(); });
  $('#guide-close').addEventListener('click', () => dGuide.close());

  $('#name-form').addEventListener('submit', e => {
    e.preventDefault();
    const inp = $('#name-in'), err = $('#name-err');
    if (!CAREER.setName(inp.value)) {
      err.textContent = '이름을 한 글자 이상 입력해 주세요.';
      err.hidden = false;
      inp.setAttribute('aria-invalid', 'true');
      inp.focus();
      return;
    }
    const next = afterName;
    afterName = null;
    dName.close();
    renderProfile();
    renderRecord();
    stampPlate();
    if (next) next();
  });
  $('#name-cancel').addEventListener('click', () => dName.close());
  dName.addEventListener('close', () => { afterName = null; });

  $('#set-vol').addEventListener('input', e => { SOUND.setVol(e.target.value); $('#set-vol-o').textContent = `${SOUND.settings().vol}%`; });
  $('#set-on').addEventListener('click', () => { SOUND.setOn(!SOUND.settings().on); syncSound(); });

  /* 새 버전이 올라와도 진행 상황을 이어 가도록 상태를 넘긴다 */
  const hot = window.claude && window.claude.hot;
  if (hot && typeof hot.snapshot === 'function') hot.snapshot(() => S);
  if (hot && typeof hot.ready === 'function') hot.ready(start);
  else start(hot && hot.data ? hot.data : {});
}
