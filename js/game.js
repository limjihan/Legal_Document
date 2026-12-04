/*
 * Legal Document: 판사가 되어 재판을 이끄는 텍스트 게임
 * 사건 데이터는 js/cases/*.js 가 window.LD_CASES 에 넣는다.
 * 주소 끝에 #사건id(예: #boramae)를 붙이면 그 사건을, 없으면 첫 번째 사건을 연다.
 */
{
  const CASES = window.LD_CASES || [];
  const CASE = CASES.find(c => '#' + c.id === location.hash) || CASES[0];

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const MAX_Q = 2;
  const NUM = ['①', '②', '③', '④', '⑤', '⑥', '⑦'];
  const GRADE = { '최상': 'g-top', '상': 'g-mid', '하': 'g-low' };
  const SIDE = { pros: CASE.pros, def: CASE.def };
  const ENDING_IDS = Object.keys(CASE.endings);

  const fresh = () => ({ started: false, asked: { pros: [], def: [] }, open: { pros: false, def: false }, verdict: null, tab: 'doc' });
  let S = fresh();
  let typer = null;
  let pick = null;

  const dIntro = $('#dlg-intro');
  const dVerdict = $('#dlg-verdict');
  const dReset = $('#dlg-reset');
  const dEnd = $('#dlg-ending');
  const show = d => { if (!d.open) d.showModal(); };

  /* 모은 엔딩: 이 브라우저에만 남는 편의 기록 */
  const KEY = 'ld-endings-' + CASE.id;
  const seen = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const markSeen = id => { try { const a = seen(); if (!a.includes(id)) localStorage.setItem(KEY, JSON.stringify(a.concat(id))); } catch (e) { /* 저장할 수 없는 환경 */ } };

  const evi = n => CASE.evidence.find(e => e.no === n);
  const badge = e => e.exists ? `<b class="grade ${GRADE[e.grade]}">${esc(e.grade)}</b>` : '<b class="grade g-none">없음</b>';
  const chip = n => { const e = evi(n); return `<button type="button" class="chip" data-ev="${n}">증 제${n}호 ${esc(e.short)} ${badge(e)}</button>`; };

  /* ---------- 가운데: 공판기록 ---------- */
  function renderRecord() {
    const R = CASE.record, P = CASE.people;
    $('#doc-court').textContent = R.court;
    $('#doc-case').innerHTML = `<b>${esc(CASE.title)}</b><span>${esc(CASE.theme)}</span>`;
    $('#doc-cover').innerHTML = R.cover.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('');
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
      $('#v-confirm-t').textContent = `이 주문으로 선고합니다: ${NUM[i]} ${CASE.verdicts[i].label}. 선고한 판결은 되돌릴 수 없습니다.`;
      $('#v-go').focus();
    }
  }

  function pronounce() {
    if (!pick) return;
    S.verdict = pick;
    dVerdict.close();
    updateFinal();
    renderQs('pros');
    renderQs('def');
    strike(() => showEnding(true));
  }

  function strike(next) {
    if (calm()) { next(); return; }
    const g = $('#gavel');
    g.hidden = false;
    g.classList.remove('go');
    void g.offsetWidth;
    g.classList.add('go');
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

  /* ---------- 시작과 초기화 ---------- */
  function showIntro() {
    $('#intro-go').textContent = S.started ? '기록으로 돌아가기' : '개정합니다';
    show(dIntro);
  }

  function reset() {
    if (typer) typer.done();
    [dVerdict, dReset, dEnd].forEach(d => { if (d.open) d.close(); });
    S = fresh();
    pick = null;
    renderSide('pros');
    renderSide('def');
    setTab('doc');
    updateFinal();
    ['#pane-pros', '#pane-doc', '#pane-def'].forEach(s => { $(s).scrollTop = 0; });
    showIntro();
  }

  function start(data) {
    const d = data && typeof data === 'object' ? data : {};
    const keep = side => {
      const list = d.asked && Array.isArray(d.asked[side]) ? d.asked[side] : [];
      return list.filter((id, i) => list.indexOf(id) === i && SIDE[side].questions.some(q => q.id === id)).slice(0, MAX_Q);
    };
    S = Object.assign(fresh(), {
      started: !!d.started,
      asked: { pros: keep('pros'), def: keep('def') },
      open: { pros: !!(d.open && d.open.pros), def: !!(d.open && d.open.def) },
      verdict: CASE.verdicts.some(v => v.id === d.verdict) ? d.verdict : null,
      tab: ['pros', 'doc', 'def'].includes(d.tab) ? d.tab : 'doc'
    });
    renderRecord();
    renderSide('pros');
    renderSide('def');
    setTab(S.tab);
    updateFinal();
    if (!S.started) showIntro();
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
  $('#reset-go').addEventListener('click', reset);
  dIntro.addEventListener('close', () => { S.started = true; });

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
  $('#end-again').addEventListener('click', reset);

  /* 새 버전이 올라와도 진행 상황을 이어 가도록 상태를 넘긴다 */
  const hot = window.claude && window.claude.hot;
  if (hot && typeof hot.snapshot === 'function') hot.snapshot(() => S);
  if (hot && typeof hot.ready === 'function') hot.ready(start);
  else start(hot && hot.data ? hot.data : {});
}
