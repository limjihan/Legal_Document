/*
 * Legal Document: 판사가 되어 재판을 이끄는 텍스트 게임
 * 화면은 셋이다: 타이틀 → 로비(재판 고르기) → 법정.
 * 사건 데이터는 js/cases/*.js 가 window.LD_CASES 에 넣고, 사건의 slot 이 로비에서의 자리를 정한다.
 * 판사의 이름·자리·재판 순서·봉급·재산·명성은 js/career.js, 음악과 효과음은 js/sound.js 가 맡는다.
 */
{
  const CASES = (window.LD_CASES || []).filter(c => c && c.id && c.pros && c.def && c.verdicts && c.endings);
  const CAREER = window.LD_CAREER;
  const SOUND = window.LD_SOUND;
  let CASE = CASES[0];

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* 받침에 따라 ‘로/으로’를 붙인다 */
  const ro = w => { const c = w.charCodeAt(w.length - 1) - 0xac00, j = c >= 0 && c < 11172 ? c % 28 : 0; return w + (j === 0 || j === 8 ? '로' : '으로'); };
  const todayKo = () => { const d = new Date(); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`; };

  /* 인트로(타이틀) 애니메이션 설정. <head>의 작은 스크립트가 첫 화면 전에 같은 값을 먼저 적용한다. */
  const ANIM_KEY = 'ld-anim';
  const anim = { intro: true };
  try { const a = JSON.parse(localStorage.getItem(ANIM_KEY) || 'null'); if (a && a.intro === false) anim.intro = false; } catch (e) { /* 저장소를 쓸 수 없는 환경 */ }
  const still = () => calm() || !anim.intro;
  function setIntroAnim(on) {
    anim.intro = !!on;
    try { localStorage.setItem(ANIM_KEY, JSON.stringify(anim)); } catch (e) { /* 무시 */ }
    document.documentElement.classList.toggle('no-intro', !anim.intro);
  }
  document.documentElement.classList.toggle('no-intro', !anim.intro);

  const MAX_Q = 2;
  const NUM = ['①', '②', '③', '④', '⑤', '⑥', '⑦'];
  const GRADE = { '최상': 'g-top', '상': 'g-mid', '하': 'g-low' };
  const endingIds = () => Object.keys(CASE.endings);

  const fresh = () => ({ screen: 'title', caseId: CASE.id, started: false, asked: { pros: [], def: [] }, open: { pros: false, def: false }, verdict: null, hr: null, tab: 'doc' });
  let S = fresh();
  let typer = null;
  let pick = null;
  let flashNext = false;

  const title = $('#title');
  const lobby = $('#lobby');
  const dIntro = $('#dlg-intro');
  const dVerdict = $('#dlg-verdict');
  const dReset = $('#dlg-reset');
  const dEnd = $('#dlg-ending');
  const dName = $('#dlg-name');
  const dGuide = $('#dlg-guide');
  const dSet = $('#dlg-set');
  const DIALOGS = [dIntro, dVerdict, dReset, dEnd, dName, dGuide, dSet];
  const show = d => { if (!d.open) d.showModal(); };
  const closeAll = () => DIALOGS.forEach(d => { if (d.open) d.close(); });

  /* 모은 엔딩: 이 브라우저에만 남는 편의 기록 */
  const seenKey = () => 'ld-endings-' + CASE.id;
  const seen = () => { try { const a = JSON.parse(localStorage.getItem(seenKey()) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const markSeen = id => { try { const a = seen(); if (!a.includes(id)) localStorage.setItem(seenKey(), JSON.stringify(a.concat(id))); } catch (e) { /* 저장할 수 없는 환경 */ } };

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
    const P = CASE[side], q = P.questions.find(x => x.id === id);
    return `<li class="ex"><p class="ex-q"><span class="who-l">재판장</span>${esc(q.q)}</p>` +
      `<p class="ex-a"><span class="who-l">${esc(P.title)} ${esc(P.name)}</span><span class="ex-t">${esc(q.a)}</span></p>` +
      `<p class="ex-ev">${q.ev.map(chip).join('')}</p></li>`;
  }

  function renderSide(side) {
    const P = CASE[side];
    $(`#${side}-name`).textContent = P.name;
    $(`#${side}-gist`).innerHTML =
      `<p class="claim">${esc(P.claim)}</p><ul>${P.points.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` +
      `<p class="demand"><span>${esc(P.demandLabel)}</span>${esc(P.demand)}</p>`;
    $(`#${side}-log`).innerHTML = S.asked[side].map(id => exHTML(side, id)).join('');
    renderQs(side);
  }

  function renderQs(side) {
    const P = CASE[side], asked = S.asked[side], left = MAX_Q - asked.length;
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
      $('#sr').textContent = `${CASE[side].title}: ${full}`;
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
      $('#v-confirm-t').textContent = `이 주문으로 선고합니다: ${NUM[i]} ${CASE.verdicts[i].label}. 선고한 판결은 되돌릴 수 없고, 결과는 재산과 명성, 인사에 반영됩니다.`;
      $('#v-go').focus();
    }
  }

  function pronounce() {
    if (!pick) return;
    const v = CASE.verdicts.find(x => x.id === pick);
    S.verdict = pick;
    S.hr = CAREER.apply(CASE.id, v.ending);
    flashNext = true;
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
      const P = CASE[side];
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

  /* 지금 자리에서 한 단계 올라갈 곳(재판부, 없으면 위 법원) */
  function upName() {
    const p = CAREER.post();
    if (p.div > 1) return CAREER.post(p.courtId, p.div - 1).unit;
    const n = CAREER.nextCourt();
    return n ? n.name : '';
  }

  /* 지금 재판부의 진행을 한 문장으로 */
  function progressLine() {
    const pr = CAREER.progress(), up = upName();
    let s = `${pr.post.short} 재판 ${pr.done}/${pr.total} 완료.`;
    if (pr.complete) s += up ? ` 재판을 하나 더 끝내면 ${ro(up)} 올라갑니다.` : '';
    else if (pr.next && pr.next.case) s += ` 다음 재판: ${pr.next.case.title}.`;
    else if (pr.next) s += ' 다음 재판은 준비 중입니다.';
    return s;
  }

  /* 인사 발령 카드 */
  const SEAL_MOVE = { promote: '승진', transfer: '발령', demote: '강등' };
  const SEAL_END = { e1: '표창', e2: '유임', e3: '감봉', e4: '탄핵' };
  function hrNote(h) {
    const f = h.from, t = h.to;
    if (h.move === 'promote') return `${f.unit}의 재판을 모두 끝내고 ${ro(t.unit)} 승진했습니다. 로비에서 ${t.short} 시절의 재판이 열렸습니다.`;
    if (h.move === 'transfer') return `${f.unit}의 재판을 모두 끝내고 ${ro(t.court)} 발령되었습니다. 그곳의 ${t.unit}에서 다시 시작합니다.`;
    if (h.move === 'demote') {
      const pr = CAREER.progress();
      return `탄핵으로 ${f.unit}에서 ${ro(t.unit)} 내려갔습니다. ` + (pr.complete ? `이곳에서 재판을 하나 더 끝내면 다시 ${ro(f.unit)} 올라갑니다.` : '이곳의 남은 재판을 끝내면 다시 올라갑니다.');
    }
    if (h.note === 'floor') return `탄핵을 받았지만 ${t.unit}보다 아래 재판부는 없어 자리를 지킵니다. ${CAREER.progress().complete ? '탄핵을 받은 판결로는 승진하지 않습니다. ' : ''}${progressLine()}`;
    if (h.note === 'top') return '더 오를 자리가 없습니다. 지금 자리에서 재판을 이어 갑니다.';
    if (!h.inNow) return `지난 재판을 다시 했습니다. 재판 순서는 그대로입니다. ${progressLine()}`;
    return (h.replay ? '이미 끝낸 재판을 다시 했습니다. ' : '') + progressLine();
  }

  function renderHR() {
    const h = S.hr, box = $('.hr');
    box.hidden = !h;
    if (!h) return;
    const won = CAREER.won, same = h.move === 'stay';
    const post = (label, p) => `<span>${esc(label)}</span><b>${esc(p.court)}</b>${esc(p.title)}`;
    $('#hr-date').textContent = h.date;
    $('#hr-seal').textContent = SEAL_MOVE[h.move] || SEAL_END[h.ending] || '';
    $('.hr-card').classList.toggle('same', same);
    $('#hr-from').innerHTML = post(same ? '지금 자리' : '이전 자리', h.from);
    $('#hr-to').innerHTML = same ? '' : post('새 자리', h.to);
    $('#hr-note').textContent = hrNote(h);
    const fame = CAREER.fameLabel(h.fame), fame0 = h.fame0 ? CAREER.fameLabel(h.fame0) : '';
    const rows = [['이번 달 봉급', h.paid ? `+${won(h.paid)}` : '지급되지 않음', h.paid ? 'plus' : 'minus']];
    if (h.bonus) rows.push([h.bonusLabel, `+${won(h.bonus)}`, 'plus']);
    if (h.cost) rows.push([h.costLabel, `−${won(h.cost)}`, 'minus']);
    rows.push(['재산', `${won(h.assets0)} → ${won(h.assets)}`, '']);
    rows.push(['명성', fame0 && fame0 !== fame ? `${fame0} → ${fame}` : fame, 'f-' + (h.fame || 'none')]);
    rows.push(['앞으로 받을 봉급', `월 ${won(h.to.pay)}`, '']);
    $('#hr-money').innerHTML = rows.map(([k, v, c]) => `<div><dt>${esc(k)}</dt><dd${c ? ` class="${c}"` : ''}>${esc(v)}</dd></div>`).join('');
  }

  /* 퍼펙트 클리어: 특활비 입금, 동료들의 응원, 신문 사설, 시민단체 성명 */
  function renderPraise(E) {
    const box = $('#end-praise'), pr = E.praise, h = S.hr;
    box.hidden = !pr;
    if (!pr) return;
    const dep = $('#praise-dep');
    dep.hidden = !(h && h.bonus);
    dep.innerHTML = h && h.bonus ? `<b>입금</b>${esc(h.bonusLabel)} ${esc(CAREER.won(h.bonus))}이 들어왔습니다.<span>잔액 ${esc(CAREER.won(h.assets))}</span>` : '';
    $('#praise-msgs').innerHTML = (pr.colleagues || []).map(([who, text]) => `<li><b>${esc(who)}</b><p>${esc(text)}</p></li>`).join('');
    const n = pr.news || {}, c = pr.civic || {};
    $('#praise-news-k').textContent = n.outlet || '';
    $('#praise-news-h').textContent = n.headline || '';
    $('#praise-news-b').textContent = n.body || '';
    $('#praise-civic-b').textContent = c.body || '';
    $('#praise-civic-o').textContent = c.org || '';
    $('.news', box).hidden = !n.headline;
    $('.civic', box).hidden = !c.body;
  }

  function showEnding(first) {
    const v = CASE.verdicts.find(x => x.id === S.verdict);
    if (!v) return;
    const E = CASE.endings[v.ending], R = CAREER.RULES[v.ending], ids = endingIds();
    if (first) markSeen(v.ending);
    const got = new Set(seen());
    got.add(v.ending);

    $('#end-seal').textContent = E.seal;
    $('#end-k').textContent = `엔딩 ${ids.indexOf(v.ending) + 1}, ${E.grade}${R ? ` · ${R.clear}` : ''}`;
    $('#end-h').textContent = E.title;
    $('#clip-d').textContent = CASE.clipDate;
    $('#clip-h').textContent = v.headline;
    $('#clip-s').textContent = v.sub;
    $('#end-story').innerHTML = E.story.map(p => `<p>${esc(p)}</p>`).join('');
    renderPraise(E);
    renderHR();
    $('#end-order').innerHTML = `<p class="ord-l">${NUM[CASE.verdicts.indexOf(v)]} ${esc(v.label)}</p>` +
      `<ul class="ord">${v.lines.map(([w, x]) => `<li><span>${esc(w)}</span>${esc(x)}</li>`).join('')}</ul>`;
    $('#end-review').textContent = v.review;
    $('#end-qs').innerHTML = reviewQs();
    $('#end-actual').innerHTML = CASE.actual.map(([t, x]) => `<li><time>${esc(t)}</time><p>${esc(x)}</p></li>`).join('');
    $('#end-think').innerHTML = CASE.think.map(x => `<li>${esc(x)}</li>`).join('');
    $('#end-count').textContent = `${ids.filter(id => got.has(id)).length}/${ids.length}`;
    $('#end-slots').innerHTML = ids.map((id, i) => got.has(id)
      ? `<li class="got${id === v.ending ? ' now' : ''}"><b>${esc(CASE.endings[id].seal)}</b><span>엔딩 ${i + 1}</span></li>`
      : `<li><b>?</b><span>엔딩 ${i + 1}</span></li>`
    ).join('');
    show(dEnd);
    dEnd.scrollTop = 0;
  }

  /* ---------- 판사 정보: 명패, 봉급, 재산, 명성 ---------- */
  function renderProfile(flash) {
    const P = CAREER.profile(), p = CAREER.post();
    $('#t-post').textContent = p.title;
    $('#l-post').textContent = p.title;
    [$('#t-name'), $('#l-name')].forEach(nm => {
      nm.textContent = P.name || '이름을 정해 주세요';
      nm.classList.toggle('empty', !P.name);
    });
    $('#t-court').textContent = p.court;
    $('#l-court').textContent = p.court;
    $('#l-fame').className = 'fame f-' + (P.fame || 'none');
    $('#l-fame-v').textContent = CAREER.fameLabel(P.fame);
    const pay = `월 ${CAREER.won(p.pay)}`, assets = CAREER.won(P.assets);
    [['#t-pay', pay], ['#bar-pay', pay], ['#l-pay', pay], ['#t-assets', assets], ['#bar-assets', assets], ['#l-assets', assets]].forEach(([sel, txt]) => {
      const el = $(sel);
      if (flash && el.textContent !== txt) { el.classList.remove('up'); void el.offsetWidth; el.classList.add('up'); }
      el.textContent = txt;
    });
  }

  function stampPlate() {
    const pl = $('#t-plate');
    pl.classList.remove('stamped');
    void pl.offsetWidth;
    pl.classList.add('stamped');
  }

  /* ---------- 로비: 형사3부·2부·1부 시절의 재판 ---------- */
  const LOCK = '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></g></svg>';
  const ERA_TAG = { now: '지금', past: '지난 시절', locked: '잠김' };

  function slotHTML(b, s, fx) {
    const no = `<span class="d-no" aria-hidden="true">${s.no}</span><span class="sr">제${s.no}재판: </span>`;
    if (s.status === 'locked') {
      return `<li class="d locked">${no}<span class="d-main"><b class="d-t">잠김</b>` +
        `<span class="d-s">${b.state === 'now' ? '앞 재판을 끝내면 열립니다' : '승진하면 열립니다'}</span></span>${LOCK}</li>`;
    }
    const pop = fx && b.state === 'now' && s === b.slots.find(x => x.status === 'open' || x.status === 'soon') ? ' fresh' : '';
    if (s.status === 'soon') {
      return `<li class="d soon${pop}">${no}<span class="d-main"><b class="d-t">새 재판 준비 중</b><span class="d-s">추후 공개됩니다</span></span></li>`;
    }
    const c = s.case, live = S.caseId === c.id && S.started && !S.verdict;
    const g = s.rec ? CAREER.RULES[s.rec.last] : null;
    const st = live ? '<em class="st live">재판 중</em>' : g ? `<em class="st ${g.grade}">${esc(g.clear)}</em>` : '<em class="st new">새 사건</em>';
    const go = live ? '이어서 하기' : s.rec ? '다시 재판' : '재판 시작';
    return `<li class="d ${s.status}${live ? ' live' : ''}${pop}"><button type="button" class="d-btn" data-case="${esc(c.id)}">${no}` +
      `<span class="d-main"><b class="d-t">${esc(c.title)}</b><span class="d-s">${esc(c.theme)}</span></span>` +
      `<span class="d-side">${st}<span class="d-go">${go}</span></span></button></li>`;
  }

  function eraHTML(b, fx) {
    const meta = b.state === 'locked'
      ? `${LOCK}<span>${esc(ro(b.post.unit))} 승진하면 열립니다</span>`
      : `<span>${esc(b.post.court)} ${esc(b.post.unit)}</span><span class="era-n">재판 ${b.done}/${b.slots.length}</span>`;
    const moved = fx && fx.move !== 'stay' && b.state === 'now';
    const slotFx = fx && fx.move === 'stay' && fx.inNow && !fx.replay;
    return `<section class="era ${b.state}${moved ? ' fresh' : ''}" aria-labelledby="era-${b.div}">` +
      `<h3 class="era-tab" id="era-${b.div}">${esc(b.post.short)} 시절<span class="era-tag">${ERA_TAG[b.state]}</span></h3>` +
      `<div class="folder"><p class="era-meta">${meta}</p>` +
      `<ol class="docket">${b.slots.map(s => slotHTML(b, s, slotFx)).join('')}</ol></div></section>`;
  }

  function renderLobby() {
    const B = CAREER.board(), now = B.find(b => b.state === 'now'), nxt = CAREER.nextCourt(), up = upName();
    $('#l-next').textContent = nxt ? `다음 발령지: ${nxt.name}` : '이미 가장 높은 법원에 있습니다.';
    let msg = '';
    if (now.complete && up) msg = `${now.post.short} 재판을 모두 끝냈습니다. 재판을 하나 더 끝내면 ${ro(up)} 올라갑니다.`;
    else if (!now.slots.some(s => s.case)) msg = `${now.post.court} ${now.post.short}의 재판은 준비 중입니다.`;
    $('#l-msg').textContent = msg;
    const fx = flashNext && S.hr && !calm() ? S.hr : null;
    flashNext = false;
    $('#l-eras').innerHTML = B.map(b => eraHTML(b, fx)).join('');
  }

  /* ---------- 화면 전환: 타이틀, 로비, 법정 ---------- */
  const fades = new WeakMap();
  function reveal(el) { clearTimeout(fades.get(el)); el.classList.remove('leaving'); el.hidden = false; }
  function fadeOut(el) {
    clearTimeout(fades.get(el));
    if (el.hidden) return;
    if (calm() || (el === title && still())) { el.hidden = true; el.classList.remove('leaving'); return; }
    el.classList.add('leaving');
    fades.set(el, setTimeout(() => { el.hidden = true; el.classList.remove('leaving'); }, 380));
  }

  function setScreen(name) {
    S.screen = name;
    ['.bar', '.tabs', '.court'].forEach(s => { $(s).inert = name !== 'court'; });
    lobby.inert = name !== 'lobby';
    title.inert = name !== 'title';
  }

  function showTitle(focus) {
    closeAll();
    if (typer) typer.done();
    setScreen('title');
    renderProfile();
    reveal(title);
    title.scrollTop = 0;
    SOUND.mode('title');
    syncSound();
    if (focus) $('#t-btn-start').focus({ preventScroll: true });
  }

  function showLobby() {
    closeAll();
    if (typer) typer.done();
    const from = S.screen;
    setScreen('lobby');
    renderProfile();
    renderLobby();
    reveal(lobby);
    if (from === 'title') fadeOut(title); else title.hidden = true;
    lobby.scrollTop = 0;
    SOUND.mode('court');
    syncSound();
    const first = $('.era.now .d.live .d-btn', lobby) || $('.era.now .d.open .d-btn', lobby) || $('.d-btn', lobby) || $('#l-home');
    first.focus({ preventScroll: true });
  }

  function goCourt() {
    closeAll();
    setScreen('court');
    title.hidden = true;
    fadeOut(lobby);
    SOUND.mode('court');
    syncSound();
  }

  function renderCase() {
    renderRecord();
    renderSide('pros');
    renderSide('def');
    setTab(S.tab);
    updateFinal();
    ['#pane-pros', '#pane-doc', '#pane-def'].forEach(s => { $(s).scrollTop = 0; });
  }

  /* 로비에서 재판을 고른다: 진행 중인 재판이면 이어서, 아니면 처음부터 */
  function openCase(id) {
    const c = CASES.find(x => x.id === id);
    if (!c) return;
    const resume = S.caseId === id && S.started && !S.verdict;
    if (!resume) {
      if (typer) typer.done();
      CASE = c;
      S = Object.assign(fresh(), { screen: S.screen, caseId: id });
      pick = null;
      renderCase();
    }
    goCourt();
    if (!S.started) showIntro();
  }

  function startGame() {
    if (!CAREER.profile().name) { openName(startGame); return; }
    showLobby();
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

  /* 게임설명: 판결 결과, 재판부 승진과 봉급, 법원 서열 */
  function openGuide() {
    const P = CAREER.profile(), here = CAREER.post(), won = CAREER.won;
    $('#g-rules').innerHTML = CAREER.ENDINGS.map(e => {
      const d = CAREER.describe(e);
      return `<tr><td><em class="st ${d.grade}">${esc(d.clear)}</em><span class="hr-d">${esc(d.result)}</span></td>` +
        `<td>${esc(d.money)}</td><td>${esc(d.hr)}</td><td><b class="g-fame f-${CAREER.RULES[e].fame}">${esc(d.fame)}</b></td></tr>`;
    }).join('');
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

  /* 설정: 음악 소리, 소리 켜기·끄기, 인트로 애니메이션 */
  function syncSound() {
    const st = SOUND.settings(), locked = SOUND.locked();
    const vol = $('#set-vol');
    vol.value = st.vol;
    vol.disabled = !st.on;
    $('#set-vol-o').textContent = `${st.vol}%`;
    $('#set-on').setAttribute('aria-checked', String(st.on));
    $('#set-on-t').textContent = st.on ? '켜짐' : '꺼짐';
    $$('.snd').forEach(b => b.setAttribute('aria-pressed', String(st.on)));
    $('#set-anim').setAttribute('aria-checked', String(anim.intro));
    $('#set-anim-t').textContent = anim.intro ? '켜짐' : '꺼짐';
    const notes = [];
    if (!SOUND.supported) notes.push('이 브라우저에서는 소리를 낼 수 없습니다.');
    else if (st.on && locked) notes.push('브라우저는 화면을 한 번 누르기 전까지 소리를 막습니다. 아무 곳이나 누르면 음악이 시작됩니다.');
    if (anim.intro && calm()) notes.push('기기에서 ‘동작 줄이기’가 켜져 있어 애니메이션은 나오지 않습니다.');
    $('#set-note').textContent = notes.join(' ');
    $('#t-music').hidden = !(SOUND.supported && st.on && locked);
  }
  const openSettings = () => { syncSound(); show(dSet); };
  const toggleSound = () => { SOUND.setOn(!SOUND.settings().on); syncSound(); };

  /* 타이틀의 글자들이 음악의 심장 박동에 맞춰 조금 흔들린다. 음악이 없으면 3.3초마다 혼자 흔들린다.
     버튼은 흔들지 않는다. CSS 등장 애니메이션과 겹치지 않도록 translate 속성만 움직인다. */
  let musicBeats = false;
  function thumpTitle(strong) {
    if (S.screen !== 'title' || title.hidden || still() || document.hidden) return;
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

  /* 같은 사건을 처음부터 다시 한다 */
  function reset() {
    if (typer) typer.done();
    [dVerdict, dReset, dEnd].forEach(d => { if (d.open) d.close(); });
    S = Object.assign(fresh(), { screen: 'court', caseId: CASE.id });
    pick = null;
    renderCase();
    renderProfile();
    SOUND.mode('court');
    showIntro();
  }

  function start(data) {
    const d = data && typeof data === 'object' ? data : {};
    CASE = CASES.find(c => c.id === d.caseId) || CASES[0];
    const keep = side => {
      const list = d.asked && Array.isArray(d.asked[side]) ? d.asked[side] : [];
      return list.filter((id, i) => list.indexOf(id) === i && CASE[side].questions.some(q => q.id === id)).slice(0, MAX_Q);
    };
    S = Object.assign(fresh(), {
      screen: ['title', 'lobby', 'court'].includes(d.screen) ? d.screen : 'title',
      started: !!d.started,
      asked: { pros: keep('pros'), def: keep('def') },
      open: { pros: !!(d.open && d.open.pros), def: !!(d.open && d.open.def) },
      verdict: CASE.verdicts.some(v => v.id === d.verdict) ? d.verdict : null,
      tab: ['pros', 'doc', 'def'].includes(d.tab) ? d.tab : 'doc'
    });
    S.hr = S.verdict && d.hr && typeof d.hr === 'object' && d.hr.from && d.hr.to ? d.hr : null;
    renderCase();
    renderProfile();
    syncSound();
    if (S.screen === 'title') {
      showTitle(false);
      if (!CAREER.profile().name) {
        setTimeout(() => { if (S.screen === 'title' && !$('dialog[open]')) openName(); }, still() ? 0 : 1100);
      }
    } else if (S.screen === 'lobby') {
      title.hidden = true;
      showLobby();
    } else {
      title.hidden = true;
      lobby.hidden = true;
      setScreen('court');
      SOUND.mode('court');
      if (!S.started) showIntro();
    }
  }

  /* ---------- 이벤트 ---------- */
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-case], [data-ev], [data-q], [data-go], .tabs [data-tab], .ask-toggle, .ex.typing');
    if (!el) return;
    if (el.dataset.case) { openCase(el.dataset.case); return; }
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
  $('#btn-lobby').addEventListener('click', showLobby);
  $$('.snd').forEach(b => b.addEventListener('click', toggleSound));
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
  $('#end-lobby').addEventListener('click', showLobby);
  $('#end-again').addEventListener('click', reset);
  dEnd.addEventListener('close', () => { if (S.screen === 'court') SOUND.mode('court'); });

  $('#t-btn-start').addEventListener('click', startGame);
  $('#t-btn-name').addEventListener('click', () => openName());
  $('#t-btn-guide').addEventListener('click', openGuide);
  $('#t-btn-set').addEventListener('click', openSettings);
  $('#t-music').addEventListener('click', () => { SOUND.unlock(); syncSound(); });
  $('#guide-close').addEventListener('click', () => dGuide.close());

  $('#l-home').addEventListener('click', () => showTitle(true));
  $('#l-guide').addEventListener('click', openGuide);
  $('#l-set').addEventListener('click', openSettings);
  $('#l-tab-crim').addEventListener('click', () => { $('#l-eras').scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); });
  $('#l-tab-civil').addEventListener('click', () => {
    const m = '민사재판은 추후 공개됩니다.';
    $('#l-msg').textContent = m;
    $('#sr').textContent = m;
  });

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
  $('#set-on').addEventListener('click', toggleSound);
  $('#set-anim').addEventListener('click', () => { setIntroAnim(!anim.intro); syncSound(); });

  /* 새 버전이 올라와도 진행 상황을 이어 가도록 상태를 넘긴다 */
  const hot = window.claude && window.claude.hot;
  if (hot && typeof hot.snapshot === 'function') hot.snapshot(() => S);
  if (hot && typeof hot.ready === 'function') hot.ready(start);
  else start(hot && hot.data ? hot.data : {});
}
