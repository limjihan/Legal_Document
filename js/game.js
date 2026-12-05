/*
 * Legal Document: 판사가 되어 재판을 이끄는 텍스트 게임
 * 화면은 셋이다: 타이틀 → 로비(재판 고르기) → 법정.
 * 사건 데이터는 js/cases/*.js 가 window.LD_CASES 에 넣고, 사건의 slot 이 로비에서의 자리를 정한다.
 * 판사의 이름·자리·재판 순서·봉급·재산·명성은 js/career.js, 음악과 효과음은 js/sound.js 가 맡는다.
 * 사건에 call 이 있으면 재판 중에 청탁 전화가 걸려 온다(받기·거절 → 승낙·거절 → 감찰, 거래, 협박).
 * 사건에 promoDeal 이 있고 판사가 승진대상자에서 제외되어 있으면 변호인석에 ‘승진 청탁하기’가 뜬다
 * (메신저로 청탁 → 무죄를 선고하면 승진, 또는 감찰에 걸려 뒷돈 나누기 → 승진이나 중징계).
 * 그 재판을 한 번 끝낸 뒤 다시 할 때와 관리자 계정에서는 제외 여부와 상관없이 뜬다.
 * 끝낸 재판은 5분 동안 다시 할 수 없고, 보통 클리어 이상으로 끝내야 다음 재판이 열린다(js/career.js).
 * 설정의 코드 입력에 관리자 코드를 넣으면 관리자 계정이 되어 이 두 제한이 풀린다.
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
  /* 엔딩이 따르는 경력 규칙(e1~e5). 청탁 전화와 승진 청탁에서 갈라지는 엔딩은 rule 로 정한다. */
  const ruleOf = id => (CASE.endings[id] && CASE.endings[id].rule) || id;

  /* S.end: 재판이 끝난 엔딩(e1~e4, 그리고 caught, leak, promo, bribe, busted, expose). S.verdict: 선고한 주문(감찰로 끝나면 없음).
     S.call: 청탁 전화. none 아직 안 옴, missed 받지 않음, refused 거절, deal 거래, threat 협박, caught 감찰
     S.promo: 승진 청탁. none 하지 않음, asked 청탁함. S.bribe: 감찰에 걸린 뒤 건넨 뒷돈 { pol, insp, result }
     S.panel: 합의부 재판의 합의 { pick 재판장이 고른 주문, a 찬성률, used 쓴 설득, votes 표결, pass 통과, final 선고한 주문 } */
  const fresh = () => ({ screen: 'title', caseId: CASE.id, started: false, asked: { pros: [], def: [] }, open: { pros: false, def: false }, verdict: null, end: null, call: 'none', promo: 'none', bribe: null, panel: null, hr: null, tab: 'doc' });
  const CALL_STATES = ['none', 'missed', 'refused', 'deal', 'threat', 'caught'];
  let S = fresh();
  let typer = null;
  let pick = null;
  let flashNext = false;
  const over = () => !!S.end;

  const title = $('#title');
  const lobby = $('#lobby');
  const dIntro = $('#dlg-intro');
  const dVerdict = $('#dlg-verdict');
  const dReset = $('#dlg-reset');
  const dEnd = $('#dlg-ending');
  const dName = $('#dlg-name');
  const dGuide = $('#dlg-guide');
  const dSet = $('#dlg-set');
  const dCall = $('#dlg-call');
  const dChat = $('#dlg-chat');
  const dBribe = $('#dlg-bribe');
  const dPanel = $('#dlg-panel');
  const DIALOGS = [dIntro, dVerdict, dReset, dEnd, dName, dGuide, dSet, dCall, dChat, dBribe, dPanel];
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
  /* 결정적 증거: evidence[].by 가 있는 증거는 그 질문을 해야 법정에 제출되어 공판기록에 더해진다 */
  const askedAny = id => S.asked.pros.includes(id) || S.asked.def.includes(id);
  const shownEv = e => !e.by || askedAny(e.by);
  const subOf = q => CASE.evidence.filter(e => e.by && e.by === q.id);
  const sideOf = id => (CASE.pros.questions.some(q => q.id === id) ? 'pros' : 'def');
  /* 받침에 따라 ‘이/가’를 붙인다 */
  const ga = w => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c < 11172 && c % 28 ? '이' : '가'); };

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
    renderEv();
    $('#doc-issues').innerHTML = R.issues.map(x => `<li>${esc(x)}</li>`).join('');
    /* 피고인의 최후진술(있는 사건만) */
    const F = Array.isArray(R.finals) ? R.finals : [];
    $('#doc-finals-wrap').hidden = !F.length;
    $('#doc-finals').innerHTML = F.map(([who, say]) => `<div><dt>${esc(who)}</dt><dd>${esc(say)}</dd></div>`).join('');
    $('.docnav [data-go="sec-finals"]').hidden = !F.length;
    $('#doc-note').textContent = R.note;

    const ep = `${CASE.episode} ${CASE.title}`;
    $('#bar-case').textContent = ep;
    $('#intro-h').textContent = ep;
    $('#intro-sub').textContent = CASE.theme;
    $('#intro-lead').textContent = CASE.intro;
    $('#intro-note').textContent = R.note;
    $('#intro-panel').hidden = !CASE.panel;
    $('#intro-role').textContent = CAREER.profile().name ? fill('{name} {rank}님, 당신이 이 사건의 재판장입니다.') : '당신은 이 사건의 재판장입니다.';
  }

  /* 증거 목록. 검사나 변호인이 법정에서 새로 낸 증거는 그 질문을 한 뒤에만 ‘법정 제출’로 끝에 더한다. */
  function renderEv() {
    $('#doc-ev').innerHTML = CASE.evidence.filter(shownEv).map(e =>
      `<tr id="ev-${e.no}" class="${[e.exists ? '' : 'missing', e.by ? 'sub' : ''].join(' ').trim()}">` +
      `<td data-l="번호">증 제${e.no}호${e.by ? `<span class="ev-by">${esc(CASE[sideOf(e.by)].title)} 법정 제출</span>` : ''}</td>` +
      `<td data-l="증거와 내용"><div><span class="nm">${esc(e.name)}</span><span class="ct">${esc(e.content)}</span></div></td>` +
      `<td data-l="여부">${e.exists ? '있음' : '없음'}</td>` +
      `<td data-l="상태">${e.exists ? badge(e) : '—'}</td>` +
      `<td data-l="정확성·신뢰성">${esc(e.note)}</td></tr>`
    ).join('');
  }

  /* ---------- 양옆: 검사석과 변호인석 ---------- */
  function exHTML(side, id) {
    const P = CASE[side], q = P.questions.find(x => x.id === id);
    const sub = new Set(subOf(q).map(e => e.no)), neu = q.ev.filter(n => sub.has(n)), old = q.ev.filter(n => !sub.has(n));
    return `<li class="ex"><p class="ex-q"><span class="who-l">재판장</span>${esc(q.q)}</p>` +
      `<p class="ex-a"><span class="who-l">${esc(P.title)} ${esc(P.name)}</span><span class="ex-t">${esc(q.a)}</span></p>` +
      (q.extra ? `<p class="ex-x"><b>덤 정보</b><span>${esc(q.extra)}</span></p>` : '') +
      (neu.length ? `<div class="ex-sub"><p class="ex-sub-k">${esc(ga(P.title))} 새 증거를 냈습니다 · 공판기록에 더해짐</p><p class="ex-ev">${neu.map(chip).join('')}</p></div>` : '') +
      (old.length ? `<p class="ex-ev">${old.map(chip).join('')}</p>` : '') + '</li>';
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

  /* 승진 청탁하기: 승진대상자에서 제외되어 있을 때 변호인석에 뜬다. 이미 청탁했거나, 이 재판을 한 번 끝낸 뒤 다시 하거나,
     관리자 계정이면 제외 여부와 상관없이 뜬다(제외가 풀린 뒤 다시 해도 버튼이 사라지지 않는다). */
  function promoShown() {
    if (!CASE.promoDeal || over()) return false;
    const P = CAREER.profile();
    return S.promo === 'asked' || P.hold || P.admin || CAREER.played(CASE.id);
  }

  function renderQs(side) {
    const P = CASE[side], asked = S.asked[side], left = MAX_Q - asked.length;
    const closed = left <= 0 || over();
    $(`#${side}-left`).textContent = over() ? '심리 종결' : left > 0 ? `남은 질문 ${left}회` : '질문 기회를 다 썼습니다';
    const pip = $(`#pip-${side}`);
    pip.textContent = over() ? 0 : left;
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
    }).join('') + (side === 'def' && promoShown()
      ? `<button type="button" class="q promo-q" data-promo="1"${S.promo === 'asked' || typer ? ' disabled' : ''}><span>승진 청탁하기</span>${S.promo === 'asked' ? '<em>청탁함</em>' : ''}</button>` : '') +
      `<p class="qs-note">${S.verdict ? '판결이 선고되어 심리가 끝났습니다.' : over() ? '재판이 중단되어 심리가 끝났습니다.' : closed ? '질문 기회를 모두 썼습니다.' : '세 질문 가운데 두 개만 할 수 있습니다.'}</p>`;
  }

  function ask(side, id) {
    const asked = S.asked[side];
    if (typer || over() || asked.includes(id) || asked.length >= MAX_Q) return;
    asked.push(id);
    const log = $(`#${side}-log`);
    log.insertAdjacentHTML('beforeend', exHTML(side, id));
    const li = log.lastElementChild, t = $('.ex-t', li), more = $$('.ex-x, .ex-sub, .ex-ev', li), ext = $('.ex-x', li), full = t.textContent;
    const P = CASE[side], got = subOf(P.questions.find(q => q.id === id));
    let i = 0, timer = 0;
    const end = () => {
      clearInterval(timer);
      typer = null;
      t.textContent = full;
      more.forEach(x => { x.hidden = false; });
      li.classList.remove('typing');
      /* 결정적 증거: 답변이 끝나면 새 증거가 공판기록에 더해진다 */
      if (got.length) {
        renderEv();
        got.forEach(e => flashRow(e.no));
        if (S.tab !== 'doc') $('#doc-new').hidden = false;
      }
      $('#sr').textContent = `${P.title}: ${full}` + (ext ? ` 덤 정보: ${$('span', ext).textContent}` : '') +
        (got.length ? ` ${ga(P.title)} 새 증거를 냈습니다. ${got.map(e => `증 제${e.no}호 ${e.name}`).join(', ')}. 공판기록 증거 목록에 더해졌습니다.` : '');
      renderQs('pros');
      renderQs('def');
      li.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
      queueRing();
    };
    typer = { done: end };
    renderQs('pros');
    renderQs('def');
    if (calm()) { end(); return; }
    t.textContent = '';
    more.forEach(x => { x.hidden = true; });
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
    if (tab === 'doc') $('#doc-new').hidden = true;
  }

  function flashRow(n) {
    const row = $('#ev-' + n);
    if (!row) return null;
    row.classList.remove('flash');
    void row.offsetWidth;
    row.classList.add('flash');
    clearTimeout(row.flashTimer);
    row.flashTimer = setTimeout(() => row.classList.remove('flash'), 2200);
    return row;
  }

  function focusEv(n) {
    setTab('doc');
    const row = flashRow(n);
    if (row) row.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
  }

  /* ---------- 최종 판결 ---------- */
  function updateFinal() {
    $('#final-l').textContent = !over() ? '최종 판결' : S.verdict ? '판결 결과 보기' : '결과 보기';
  }

  function openVerdict() {
    if (over()) { showEnding(false); return; }
    if (typer) typer.done();
    if (ringDue()) { ring(openVerdict); return; }
    const lp = MAX_Q - S.asked.pros.length, ld = MAX_Q - S.asked.def.length;
    const warn = $('#v-warn');
    warn.hidden = !(lp || ld);
    warn.textContent = `아직 하지 않은 질문이 있습니다. 검사 ${lp}회, 변호인 ${ld}회.`;
    const cw = $('#v-call'), pl = pledge();
    cw.hidden = !pl;
    cw.classList.toggle('promo', !!pl && pl.kind === 'promo');
    cw.innerHTML = pl ? `<b>${esc(pl.label)}</b>${esc(pl.warn)}` : '';
    const K = CASE.panel, vp = $('#v-panel');
    vp.hidden = !K;
    vp.innerHTML = K ? `<b>합의부 재판</b>‘선고합니다’를 누르면 합의실에서 ${K.judges.map(j => `${j.seat} ${j.name}`).join(', ')} 판사와 합의합니다. 재판장을 포함해 과반수(2명)가 찬성해야 고른 주문대로 선고되고, 과반수를 얻지 못하면 두 배석판사가 고른 주문으로 선고되어 징계를 받습니다.` : '';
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
      $('#v-confirm-t').textContent = CASE.panel
        ? `이 주문으로 선고합니다: ${NUM[i]} ${CASE.verdicts[i].label}. 선고하기 전에 합의실에서 배석판사들과 합의합니다. 합의실에 들어가면 되돌릴 수 없고, 결과는 재산과 명성, 인사에 반영됩니다.`
        : `이 주문으로 선고합니다: ${NUM[i]} ${CASE.verdicts[i].label}. 선고한 판결은 되돌릴 수 없고, 결과는 재산과 명성, 인사에 반영됩니다.`;
      $('#v-go').focus();
    }
  }

  /* 소속사가 원한 판결(강도윤 무죄)인가 */
  const acquits = id => !!(CASE.call && (CASE.call.acquit || []).includes(id));
  /* 청탁한 정치인이 원한 판결(강태준 무죄)인가 */
  const pleases = id => !!(CASE.promoDeal && (CASE.promoDeal.acquit || []).includes(id));

  /* 재판이 끝나기 전에 한 약속: 소속사와의 거래·협박, 승진 청탁. 판결 선고 창, 위쪽 막대, 처음부터 창이 같이 쓴다. */
  /* 이 사건이 지금 재판부의 재판인가(아니면 청탁이 통해도 자리는 그대로다) */
  const caseHere = () => { const s = CASE.slot, p = CAREER.post(); return !!s && s.court === p.courtId && s.div === p.div; };
  const promoWarn = () => {
    const D = CASE.promoDeal;
    return !caseHere() && D.warnPast ? D.warnPast : String(D.warn || '').replace('{up}', ro(upName() || '위 자리'));
  };
  function pledge() {
    if (over()) return null;
    const C = CASE.call;
    if (C && (S.call === 'deal' || S.call === 'threat')) return { kind: S.call, label: S.call === 'deal' ? '소속사와의 약속' : '소속사의 협박', warn: (C.warn && C.warn[S.call]) || '' };
    if (CASE.promoDeal && S.promo === 'asked') return { kind: 'promo', label: '승진 청탁', warn: promoWarn() };
    return null;
  }

  /* ‘선고합니다’: 합의부 재판이면 합의실부터 연다 */
  function pronounce() {
    if (!pick || over()) return;
    if (CASE.panel) { openPanel(); return; }
    const caught = settle(pick);
    dVerdict.close();
    strike(() => (caught ? openBribe() : finish(S.end)));
  }

  /* 주문을 확정하고 결과(재산·명성·인사)를 바로 반영한다. 새로고침해도 결과는 그대로 남는다. 감찰에 걸렸으면 true. */
  function settle(id) {
    const v = CASE.verdicts.find(x => x.id === id), C = CASE.call, D = CASE.promoDeal;
    let end = v.ending, opts = {}, caught = false;
    if (C && (S.call === 'deal' || S.call === 'threat')) {
      if (!acquits(v.id)) end = 'leak';                       // 약속을 어기면 소속사가 녹음을 언론에 넘긴다
      else if (S.call === 'deal') opts.extra = { label: '소속사에서 받은 돈', amount: C.amount };
    }
    if (D && S.promo === 'asked') {
      if (!pleases(v.id)) end = 'expose';                     // 무죄가 아니면 정치인 측이 청탁 메시지를 언론에 넘긴다
      else if (Math.random() < D.odds) end = 'promo';         // 청탁이 통해 승진
      else { end = 'busted'; caught = true; }                 // 감찰에 걸림: 뒷돈을 나눠 건넬 기회가 있다
    }
    const E = CASE.endings[end];
    if (E.fame) opts.fame = E.fame;
    /* 감찰에 걸리면 중징계를 먼저 반영해 두고(새로고침해도 그대로 남는다), 뒷돈이 통하면 그때 고친다 */
    if (caught) opts.revisable = true;
    S.verdict = id;
    S.end = end;
    S.hr = CAREER.apply(CASE.id, ruleOf(end), opts);
    flashNext = true;
    afterTrial();
    return caught;
  }

  /* 엔딩 전에 속보를 띄우고, 결과 음악과 함께 엔딩을 연다 */
  function finish(end) {
    const E = CASE.endings[end];
    newsFlash(E && E.news, () => { SOUND.sting(ruleOf(end), calm() ? 0.5 : 0.15); showEnding(true); });
  }

  /* ---------- 합의: 배석판사 두 명과의 합의(CASE.panel) ----------
     ‘선고합니다’를 누르면 합의실이 열린다. 두 배석판사의 처음 찬성률은 start 범위에서 저마다 무작위로 정한다.
     설득 방법(moves) 셋을 한 번씩, 모두 rounds 번 쓸 수 있고, 설득할 때마다 배석판사마다 step 범위에서 무작위로 찬성률이 오른다.
     표결에서 배석판사는 저마다 찬성률의 확률로 찬성한다. 재판장을 포함해 과반수(2명)면 고른 주문대로 선고하고,
     두 배석판사가 모두 반대하면 그들이 베드 클리어(e3·e4) 주문 가운데 하나를 무작위로 골라 그 주문으로 선고된다.
     표결 결과는 그 자리에서 경력에 반영한다(새로고침해도 남는다). panelStage: talk 설득 중, vote 표결 중, result 결과 */
  let panelStage = '', panelTimer = 0, panelBusy = false, panelFlush = null, panelShown = [];
  const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const vLabel = id => { const i = CASE.verdicts.findIndex(v => v.id === id); return i < 0 ? '' : `${NUM[i]} ${CASE.verdicts[i].label}`; };
  const fmtPanel = (str, o) => String(str || '').replace(/\{(\w+)\}/g, (m, k) => (k in o ? o[k] : m));

  function openPanel() {
    const K = CASE.panel;
    if (!pick || over() || !K) return;
    S.panel = { pick, a: K.judges.map(() => rint(K.start[0], K.start[1])), used: [], votes: null, pass: null, final: null };
    panelShown = S.panel.a.slice();
    panelStage = 'talk';
    if (dVerdict.open) dVerdict.close();
    dPanel.dataset.stage = 'talk';
    $('#pn-sub').textContent = `재판장 의견: ${vLabel(pick)}. 재판장을 포함한 세 판사 가운데 과반수(2명)가 찬성해야 이 주문으로 선고합니다.`;
    $('#pn-judges').innerHTML = K.judges.map((j, i) =>
      `<li class="pj" data-j="${i}"><span class="pj-av" aria-hidden="true">${esc(j.name.charAt(0))}</span>` +
      `<p class="pj-id"><b>${esc(j.name)}</b><span>${esc(j.seat)} 판사 · ${esc(j.note)}</span></p>` +
      `<div class="pj-meter" aria-hidden="true"><span class="pj-yes"></span></div>` +
      `<p class="pj-num"></p><em class="pj-vote" hidden></em></li>`).join('');
    K.judges.forEach((j, i) => meter(i, panelShown[i]));
    $('#pn-log').innerHTML = '';
    $('#pn-go').hidden = true;
    show(dPanel);
    runLines([{ type: 'sys', text: '합의실. 두 배석판사와 마주 앉았습니다.' }]
      .concat(K.judges.map((j, i) => ({ type: 'j', j: i, text: K.open[j.id], wait: 700 }))), () => {
      const b = $('.pn-m:not(:disabled)', dPanel);
      if (b) b.focus();
    });
    $('#sr').textContent = `합의실. ${$('#pn-sub').textContent}`;
  }

  /* 배석판사 카드의 찬성률 막대와 숫자 */
  function meter(i, v) {
    panelShown[i] = v;
    const li = $(`.pj[data-j="${i}"]`, dPanel);
    if (!li) return;
    $('.pj-yes', li).style.width = `${v}%`;
    $('.pj-num', li).innerHTML = `<b>찬성 ${v}%</b><span>반대 ${100 - v}%</span>`;
  }

  function stamp(i, yes) {
    const li = $(`.pj[data-j="${i}"]`, dPanel), em = li && $('.pj-vote', li);
    if (!em) return;
    em.hidden = false;
    em.className = 'pj-vote ' + (yes ? 'yes' : 'no');
    em.textContent = yes ? '찬성' : '반대';
  }

  /* 설득 버튼, 남은 횟수, 표결 버튼을 지금 단계에 맞춘다 */
  function syncPanel() {
    const K = CASE.panel, p = S.panel;
    if (!K || !p) return;
    const left = K.rounds - p.used.length, talk = panelStage === 'talk';
    $('#pn-left').textContent = !talk ? '표결했습니다' : left > 0 ? `남은 설득 ${left}번 · 설득 방법을 고르세요` : '설득을 모두 마쳤습니다. 표결하세요.';
    $('#pn-moves').innerHTML = K.moves.map(m => {
      const used = p.used.includes(m.id), off = used || !talk || left <= 0 || panelBusy;
      return `<button type="button" class="pn-m${used ? ' used' : ''}" data-move="${esc(m.id)}"${off ? ' disabled' : ''}>` +
        `<b>${esc(m.label)}</b><span>${used ? '설득함' : esc(m.hint)}</span></button>`;
    }).join('');
    const vb = $('#pn-vote');
    vb.hidden = !talk;
    vb.disabled = panelBusy;
    vb.className = left <= 0 ? 'primary' : 'plain';
    $('#pn-go').hidden = panelStage !== 'result' || panelBusy;
  }

  /* 대화창에 한 줄씩 띄운다. wait 가 있으면 상대가 말하는 동안 점 세 개를 보여 준다. Esc는 남은 줄을 한꺼번에 띄운다. */
  function runLines(lines, done) {
    clearTimeout(panelTimer);
    const log = $('#pn-log');
    let i = 0;
    const untype = () => $$('.typing', log).forEach(x => x.remove());
    /* 버튼 줄이 바뀌면 대화창 높이도 바뀌므로, 마지막 줄이 보이도록 다시 내린다 */
    const fin = () => { panelBusy = false; panelFlush = null; syncPanel(); if (done) done(); log.scrollTop = log.scrollHeight; };
    const step = () => {
      untype();
      while (i < lines.length && (calm() || !lines[i].wait)) addLine(lines[i++]);
      if (i >= lines.length) { fin(); return; }
      const L = lines[i];
      if (L.type === 'j') log.insertAdjacentHTML('beforeend', `<li class="m them typing" aria-hidden="true"><i></i><i></i><i></i></li>`);
      log.scrollTop = log.scrollHeight;
      panelTimer = setTimeout(() => { untype(); addLine(lines[i++]); step(); }, L.wait);
    };
    panelBusy = true;
    panelFlush = () => { clearTimeout(panelTimer); untype(); while (i < lines.length) addLine(lines[i++]); fin(); };
    syncPanel();
    step();
  }

  function addLine(L) {
    const K = CASE.panel, log = $('#pn-log');
    if (L.apply) L.apply();
    if (L.type === 'me') log.insertAdjacentHTML('beforeend', `<li class="m me"><span class="sr">재판장(나): </span>${esc(L.text)}</li>`);
    else if (L.type === 'j') {
      const j = K.judges[L.j];
      log.insertAdjacentHTML('beforeend', `<li class="m them"><b class="m-who">${esc(j.seat)} ${esc(j.name)}</b>${esc(L.text)}</li>`);
    } else log.insertAdjacentHTML('beforeend', `<li class="m sys${L.cls ? ' ' + L.cls : ''}">${esc(L.text)}</li>`);
    log.scrollTop = log.scrollHeight;
  }

  /* 설득: 고른 방법으로 말하면 두 배석판사의 찬성률이 저마다 step 범위에서 무작위로 오른다 */
  function persuade(id) {
    const K = CASE.panel, p = S.panel, M = K && K.moves.find(m => m.id === id);
    if (!M || panelStage !== 'talk' || panelBusy || p.used.includes(id) || p.used.length >= K.rounds) return;
    p.used.push(id);
    const mid = (K.step[0] + K.step[1]) / 2, lines = [{ type: 'me', text: M.say }];
    K.judges.forEach((j, i) => {
      const g = rint(K.step[0], K.step[1]), from = p.a[i], to = Math.min(100, from + g);
      p.a[i] = to;
      lines.push({ type: 'j', j: i, text: M.reply[j.id][g >= mid ? 1 : 0], wait: 900 });
      lines.push({ type: 'sys', cls: 'up', text: `${j.name} 판사 찬성 ${from}% → ${to}% · 반대 ${100 - from}% → ${100 - to}%`, apply: () => meter(i, to) });
    });
    runLines(lines, () => {
      const left = K.rounds - p.used.length;
      $('#sr').textContent = K.judges.map((j, i) => `${j.name} 판사 찬성 ${p.a[i]}%`).join(', ') + (left > 0 ? `. 남은 설득 ${left}번.` : '. 설득을 모두 마쳤습니다.');
      const b = left > 0 ? $('.pn-m:not(:disabled)', dPanel) : $('#pn-vote');
      if (b) b.focus();
    });
  }

  /* 표결: 배석판사마다 찬성률의 확률로 찬성한다. 결과는 곧바로 경력에 반영한다. */
  function panelVote() {
    const K = CASE.panel, p = S.panel;
    if (!K || !p || panelStage !== 'talk' || panelBusy) return;
    panelStage = 'vote';
    dPanel.dataset.stage = 'vote';
    p.votes = p.a.map(x => Math.random() * 100 < x);
    p.pass = p.votes.some(Boolean);
    if (p.pass) p.final = p.pick;
    else {
      const bad = CASE.verdicts.filter(v => v.id !== p.pick && ['e3', 'e4'].includes(ruleOf(v.ending)));
      p.final = bad.length ? bad[Math.floor(Math.random() * bad.length)].id : p.pick;
    }
    const caught = settle(p.final);
    panelStage = 'result';
    p.caught = caught;
    const yes = 1 + p.votes.filter(Boolean).length;
    const lines = [{ type: 'me', text: K.vote }]
      .concat(K.judges.map((j, i) => ({ type: 'j', j: i, text: (p.votes[i] ? K.yes : K.no)[j.id], wait: 1000, apply: () => stamp(i, p.votes[i]) })))
      .concat([{ type: 'sys', cls: p.pass ? 'pass' : 'fail', wait: 500,
        text: p.pass ? `찬성 ${yes}(재판장 포함), 반대 ${3 - yes}. 과반수로 합의가 이루어졌습니다. 재판장의 의견대로 선고합니다.`
          : '찬성 1(재판장), 반대 2. 재판장의 의견은 과반수를 얻지 못했습니다.' }]);
    if (!p.pass) {
      lines.push({ type: 'j', j: 0, text: fmtPanel(K.fail, { verdict: vLabel(p.final) }), wait: 1100 });
      lines.push({ type: 'sys', cls: 'fail', text: `다수 의견에 따라 ‘${vLabel(p.final)}’ 주문으로 선고됩니다. 판결의 책임은 재판장에게 돌아옵니다.` });
    }
    runLines(lines, () => {
      dPanel.dataset.stage = p.pass ? 'pass' : 'fail';
      $('#sr').textContent = $('#pn-log').lastElementChild.textContent;
      $('#pn-go').focus();
    });
  }

  /* 합의를 마치고 선고한다 */
  function endPanel() {
    if (panelStage !== 'result') return;
    if (panelFlush) panelFlush();
    panelStage = '';
    const caught = !!(S.panel && S.panel.caught);
    if (dPanel.open) dPanel.close();
    strike(() => (caught ? openBribe() : finish(S.end)));
  }

  /* 합의 결과를 이야기 앞에 덧붙인다 */
  function panelStory() {
    const K = CASE.panel, p = S.panel;
    if (!K || !p || !p.votes || !K.story) return [];
    const yes = K.judges.filter((j, i) => p.votes[i]).map(j => j.name).join('·');
    return [fmtPanel(p.pass ? K.story.pass : K.story.fail, { yes, pick: vLabel(p.pick), final: vLabel(p.final) })];
  }
  const panelFailed = () => !!(CASE.panel && S.panel && S.panel.votes && !S.panel.pass);

  /* ---------- 청탁 전화 ----------
     질문 답변을 call.after 번 들으면 잠시 뒤 휴대전화가 울린다. 그 전에 ‘최종 판결’을 누르면 선고 전에 울린다.
     ring 울림(받기·거절) → offer 청탁(승낙·거절) → result 통화 결과. 승낙하면 odds 에 따라 감찰·거래·협박으로 갈린다. */
  let ringTimer = 0, ringLoop = 0, afterCall = null, callStage = '';
  const ringDue = () => !!CASE.call && S.call === 'none' && !over() && S.screen === 'court';

  function queueRing() {
    clearTimeout(ringTimer);
    if (!ringDue() || S.asked.pros.length + S.asked.def.length < (CASE.call.after || 0)) return;
    const tryRing = () => {
      if (!ringDue()) return;
      if (typer || $('dialog[open]') || !$('#gavel').hidden) { ringTimer = setTimeout(tryRing, 1500); return; }
      ring(null);
    };
    ringTimer = setTimeout(tryRing, calm() ? 700 : 1800);
  }

  function ring(next) {
    clearTimeout(ringTimer);
    if (!ringDue()) { if (next) next(); return; }
    afterCall = typeof next === 'function' ? next : null;
    callView('ring');
    show(dCall);
    $('#sr').textContent = `전화가 왔습니다. ${CASE.call.caller}.`;
    clearInterval(ringLoop);
    let n = 0;
    SOUND.sting('ring', 0.05);
    ringLoop = setInterval(() => {
      if (callStage !== 'ring' || !dCall.open || ++n >= 6) { clearInterval(ringLoop); return; }
      SOUND.sting('ring', 0.05);
    }, 2600);
  }

  /* 통화 화면을 단계에 맞게 그린다. kind: refuse, deal, threat, caught */
  function callView(stage, kind) {
    const C = CASE.call, caught = kind === 'caught';
    callStage = stage;
    dCall.dataset.stage = stage;
    dCall.dataset.kind = kind || '';
    $('#call-k').textContent = stage === 'ring' ? '전화가 왔습니다' : stage === 'offer' ? '통화 중' : caught ? '다시 전화가 왔습니다' : '통화가 끝났습니다';
    $('#call-h').textContent = stage === 'ring' ? C.caller : caught ? '법원 감찰부' : C.who;
    $('#call-sub').textContent = stage === 'ring' ? '재판 도중에 휴대전화가 울립니다.' : stage === 'offer' ? C.sub || '' : '';
    $('#call-sub').hidden = !$('#call-sub').textContent;
    const line = $('#call-line');
    line.hidden = stage === 'ring';
    line.textContent = stage === 'offer' ? C.offer : stage === 'result' ? C.replies[kind] || '' : '';
    const w = $('#call-warn'), warn = stage === 'result' && C.warn ? C.warn[kind] : '';
    w.hidden = !warn;
    w.textContent = warn || '';
    const no = $('#call-no'), yes = $('#call-yes');
    no.hidden = stage === 'result';
    $('#call-no-t').textContent = '거절';
    $('#call-yes-t').textContent = stage === 'ring' ? '받기' : stage === 'offer' ? '승낙' : caught ? '감찰부로 가기' : afterCall ? '판결 선고하러 가기' : '재판으로 돌아가기';
    (stage === 'result' ? yes : no).focus();
  }

  function acceptCall() {
    const o = CASE.call.odds || {}, r = Math.random(), a = o.caught || 0, b = a + (o.deal || 0);
    const kind = r < a ? 'caught' : r < b ? 'deal' : 'threat';
    S.call = kind;
    if (kind !== 'caught') CAREER.mark(CASE.id, 'call', kind);   // 처음부터 다시 하거나 새로고침해도 약속은 남는다
    if (kind === 'caught') {
      /* 감찰에 걸리면 그 자리에서 재판이 끝난다: 결과를 먼저 반영해 두고, 통화 화면을 닫으면 속보와 엔딩으로 */
      S.end = 'caught';
      S.hr = CAREER.apply(CASE.id, ruleOf('caught'));
      flashNext = true;
      afterTrial();
      SOUND.sting('ring', 0.05);
    }
    renderCallTag();
    callView('result', kind);
    $('#sr').textContent = $('#call-line').textContent;
  }

  /* 통화를 마친다. 감찰이면 속보와 엔딩, 아니면 미뤄 둔 일(판결 선고 창 열기)을 잇는다 */
  function endCall() {
    const next = afterCall;
    callStage = '';
    afterCall = null;
    clearInterval(ringLoop);
    if (dCall.open) dCall.close();
    if (S.end === 'caught') { finish('caught'); return; }
    if (next && !over()) next();
  }

  /* 거절 버튼과 Esc: 울릴 때는 받지 않기, 청탁에는 거절, 결과 화면에서는 계속 */
  function callNo() {
    if (callStage === 'ring') { S.call = 'missed'; endCall(); }
    else if (callStage === 'offer') { S.call = 'refused'; callView('result', 'refuse'); $('#sr').textContent = $('#call-line').textContent; }
    else if (callStage === 'result') endCall();
  }
  function callYes() {
    if (callStage === 'ring') { clearInterval(ringLoop); callView('offer'); $('#sr').textContent = CASE.call.offer; }
    else if (callStage === 'offer') acceptCall();
    else if (callStage === 'result') endCall();
  }

  /* 소속사와 약속했거나 협박을 받았거나 승진 청탁을 했으면 위쪽 막대에 표시해 둔다 */
  function renderCallTag() {
    const t = $('#bar-call'), pl = pledge();
    t.hidden = !pl;
    t.textContent = pl ? pl.label : '';
    t.title = pl ? pl.warn : '';
    t.classList.toggle('promo', !!pl && pl.kind === 'promo');
  }

  /* 재판이 끝난 뒤 화면을 정리한다 */
  function afterTrial() {
    clearTimeout(ringTimer);
    renderCallTag();
    updateFinal();
    renderQs('pros');
    renderQs('def');
    renderProfile(true);
    SOUND.mode('none');
  }

  /* ---------- 승진 청탁: 변호인과의 메신저 ----------
     첫 메시지를 보내는 순간 청탁한 것이 되고(S.promo = 'asked', 경력에도 약속으로 남는다), 그 전에는 그만둘 수 있다. */
  let chatAt = 0, chatTimer = 0;
  /* 대화 한 줄. {why} 에는 청탁하는 이유(승진대상자 제외 중인지에 따라)가 들어간다. */
  function chatLine() {
    const D = CASE.promoDeal, L = D.chat[chatAt];
    if (!L) return null;
    const W = D.why ? (CAREER.profile().hold ? D.why.hold : D.why.free) || '' : '';
    return [L[0], String(L[1]).replace(/\s*\{why\}\s*/, W ? ` ${W} ` : ' ').trim()];
  }

  function openChat() {
    if (!promoShown() || S.promo === 'asked' || typer) return;
    const D = CASE.promoDeal;
    chatAt = 0;
    clearTimeout(chatTimer);
    $('#chat-h').textContent = D.who;
    $('#chat-sub').textContent = D.sub;
    $('#chat-log').innerHTML = `<li class="m sys">${esc(D.note)}</li>`;
    $('#chat-warn').hidden = true;
    $('#chat-done').hidden = true;
    $('#chat-no').hidden = false;
    chatCompose();
    show(dChat);
    $('#chat-send').focus();
  }

  /* 보낼 차례면 입력창에 메시지를 띄운다 */
  function chatCompose() {
    const L = chatLine(), mine = !!L && L[0] === 'me';
    $('#chat-in').hidden = !mine;
    $('#chat-draft').textContent = mine ? L[1] : '';
  }

  function bubble(who, text) {
    const log = $('#chat-log');
    log.insertAdjacentHTML('beforeend', `<li class="m ${who}"><span class="sr">${who === 'me' ? '나' : esc(CASE.promoDeal.who)}: </span>${esc(text)}</li>`);
    log.scrollTop = log.scrollHeight;
  }

  function chatSend() {
    const L = chatLine();
    if (!dChat.open || !L || L[0] !== 'me') return;
    if (S.promo !== 'asked') {
      S.promo = 'asked';
      CAREER.mark(CASE.id, 'promo', 'asked');
      $('#chat-no').hidden = true;
      renderQs('def');
      renderCallTag();
    }
    bubble('me', L[1]);
    chatAt++;
    chatReply();
  }

  /* 상대가 입력 중이라는 표시를 잠깐 보여 준 뒤 답장을 띄운다 */
  function chatReply() {
    const L = chatLine();
    $('#chat-in').hidden = true;
    if (!L) { chatEnd(); return; }
    if (L[0] === 'me') { chatCompose(); $('#chat-send').focus(); return; }
    const log = $('#chat-log');
    log.insertAdjacentHTML('beforeend', '<li class="m them typing" aria-hidden="true"><i></i><i></i><i></i></li>');
    log.scrollTop = log.scrollHeight;
    chatTimer = setTimeout(() => {
      $$('.typing', log).forEach(x => x.remove());
      bubble('them', L[1]);
      chatAt++;
      chatReply();
    }, calm() ? 0 : 1100);
  }

  function chatEnd() {
    const w = $('#chat-warn');
    w.textContent = promoWarn();
    w.hidden = false;
    $('#chat-done').hidden = false;
    $('#chat-done').focus();
    $('#sr').textContent = `승진 청탁을 했습니다. ${w.textContent}`;
  }

  /* 남은 대화를 한꺼번에 보여 준다(Esc로 닫을 때) */
  function chatSkip() {
    clearTimeout(chatTimer);
    $$('.typing', $('#chat-log')).forEach(x => x.remove());
    for (let L = chatLine(); L; L = chatLine()) { bubble(L[0], L[1]); chatAt++; }
  }

  /* ---------- 감찰과 뒷돈 ----------
     청탁하고 무죄를 선고했는데 감찰에 걸리면, 중징계를 먼저 반영해 두고 뒷돈을 나눠 건넬 기회를 준다.
     강태준 측(pol)과 감찰단 수사관(insp)에게 각각 need 이상을 건네면 결과를 청탁 클리어로 고친다(CAREER.revise).
     모자라면 건넨 돈만 잃고 중징계는 그대로다. 한도는 budget과 (선고 전 재산 + 이번 달 봉급) 가운데 적은 쪽이다. */
  let bribeStage = '', bribeCap = 0;
  const give = { pol: 0, insp: 0 };

  function openBribe() {
    const B = CASE.promoDeal.bribe, h = S.hr;
    bribeStage = 'give';
    give.pol = 0;
    give.insp = 0;
    bribeCap = Math.min(B.budget, Math.floor(Math.max(0, h.assets0 + h.paid) / B.step) * B.step);
    dBribe.dataset.stage = 'give';
    $('#bribe-h').textContent = '감찰에 걸렸습니다';
    $('#bribe-lead').textContent = B.notice;
    $('#bribe-hints').innerHTML = B.hints.map(x => `<li>${esc(x)}</li>`).join('');
    $('#bribe-hints').hidden = false;
    ['pol', 'insp'].forEach(k => {
      $(`#br-${k}-l`).textContent = B.to[k].label;
      $(`#br-${k}-s`).textContent = B.to[k].sub;
      $(`.br-b[data-br="${k}"][data-d="-1"]`, dBribe).setAttribute('aria-label', `${B.to[k].label}: ${CAREER.won(B.step)} 줄이기`);
      $(`.br-b[data-br="${k}"][data-d="1"]`, dBribe).setAttribute('aria-label', `${B.to[k].label}: ${CAREER.won(B.step)} 늘리기`);
    });
    $('#bribe-cap').textContent = CAREER.won(bribeCap);
    $('#bribe-unit').textContent = `${CAREER.won(B.step)} 단위로 나눠 건넵니다. 다 건네지 않아도 됩니다.`;
    $('#bribe-give').hidden = false;
    $('#bribe-res').hidden = true;
    $('#bribe-no').hidden = false;
    $('#bribe-go').textContent = '건네기';
    syncBribe();
    show(dBribe);
    dBribe.scrollTop = 0;
    SOUND.sting('ring', 0.05);
    $('#sr').textContent = `법원 감찰단. ${B.notice}`;
    $('#bribe-no').focus();
  }

  function syncBribe() {
    const won = CAREER.won, B = CASE.promoDeal.bribe, sum = give.pol + give.insp;
    ['pol', 'insp'].forEach(k => {
      $(`#br-${k}`).textContent = won(give[k]);
      $(`.br-b[data-br="${k}"][data-d="-1"]`, dBribe).disabled = give[k] <= 0;
      $(`.br-b[data-br="${k}"][data-d="1"]`, dBribe).disabled = sum + B.step > bribeCap;
    });
    $('#br-sum').textContent = won(sum);
    $('#br-left').textContent = `남은 한도 ${won(bribeCap - sum)}`;
    $('#bribe-go').disabled = bribeStage === 'give' && sum <= 0;
  }

  function stepBribe(k, d) {
    const B = CASE.promoDeal.bribe, v = give[k] + d * B.step;
    if (bribeStage !== 'give' || !(k in give) || v < 0 || give.pol + give.insp + d * B.step > bribeCap) return;
    give[k] = v;
    syncBribe();
  }

  /* pay: 고른 돈을 건넨다. false 면 건네지 않고 감찰을 받는다. */
  function settleBribe(pay) {
    if (bribeStage !== 'give') return;
    const B = CASE.promoDeal.bribe, won = CAREER.won;
    let pol = pay ? give.pol : 0, insp = pay ? give.insp : 0;
    let ok = pol >= B.need.pol && insp >= B.need.insp;
    let result = !(pol + insp) ? 'refuse' : ok ? 'ok' : insp < B.need.insp ? 'insp' : 'pol';
    if (pol + insp) {
      const costs = [];
      if (pol) costs.push({ label: B.to.pol.cost, amount: pol });
      if (insp) costs.push({ label: B.to.insp.cost, amount: insp });
      const h = ok ? CAREER.revise(CASE.id, ruleOf('bribe'), { costs })
        : CAREER.revise(CASE.id, ruleOf('busted'), { fame: CASE.endings.busted.fame, costs });
      if (h) { S.hr = h; if (ok) S.end = 'bribe'; }
      else { pol = 0; insp = 0; ok = false; result = 'refuse'; }   // 고칠 수 없으면(새로고침 등) 감찰 결과가 그대로 남는다
    }
    S.bribe = { pol, insp, result };
    bribeStage = 'result';
    dBribe.dataset.stage = ok ? 'ok' : 'fail';
    $('#bribe-h').textContent = ok ? '뒷돈을 건넸습니다' : '감찰을 받습니다';
    $('#bribe-give').hidden = true;
    $('#bribe-hints').hidden = true;
    $('#bribe-res').textContent = B.results[result] + (!ok && pol + insp ? ' ' + B.results.lost.replace('{amount}', won(pol + insp)) : '');
    $('#bribe-res').hidden = false;
    $('#bribe-no').hidden = true;
    $('#bribe-go').disabled = false;
    $('#bribe-go').textContent = '판결 결과 보기';
    $('#bribe-go').focus();
    renderProfile(true);
    $('#sr').textContent = $('#bribe-res').textContent;
  }

  function endBribe() {
    bribeStage = '';
    if (dBribe.open) dBribe.close();
    finish(S.end);
  }

  /* 속보: 엔딩 전에 신문 기사가 화면에 뜬다. 누르거나 키를 누르면 넘어간다. */
  function newsFlash(N, next) {
    const box = $('#newsflash');
    if (!N || calm()) { next(); return; }
    $('#nf-k').textContent = N.outlet;
    $('#nf-h').textContent = N.headline;
    $('#nf-s').textContent = N.sub || '';
    $('#sr').textContent = `속보. ${N.outlet}. ${N.headline}`;
    box.hidden = false;
    box.classList.remove('go');
    void box.offsetWidth;
    box.classList.add('go');
    let done = false, t = 0;
    const go = () => {
      if (done) return;
      done = true;
      clearTimeout(t);
      box.removeEventListener('click', go);
      window.removeEventListener('keydown', go, true);
      box.hidden = true;
      box.classList.remove('go');
      next();
    };
    t = setTimeout(go, 3400);
    box.addEventListener('click', go);
    window.addEventListener('keydown', go, true);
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

  /* 질문의 종류: 핵심 단서(기록의 증거), 결정적 증거(물으면 새 증거가 법정에 제출된다), 혼란 유도 */
  const KIND = { key: '핵심 단서', deci: '결정적 증거', trap: '혼란 유도' };
  function reviewQs() {
    const got = { key: 0, deci: 0, trap: 0 }, all = { key: 0, deci: 0, trap: 0 };
    const block = side => {
      const P = CASE[side];
      return `<div class="rq"><h4>${esc(P.title)}에게 한 질문</h4><ul>${P.questions.map(q => {
        const did = S.asked[side].includes(q.id), k = KIND[q.kind] ? q.kind : 'trap', subs = subOf(q);
        all[k]++;
        if (did) got[k]++;
        return `<li class="${did ? 'did' : 'skip'}"><p class="rq-tags">` +
          `<span class="tagk ${k}">${KIND[k]}</span>` +
          (q.extra ? '<span class="tagk extra">덤 정보</span>' : '') +
          `<span class="tagd">${did ? '질문함' : '묻지 않음'}</span></p>` +
          `<p class="rq-q">${esc(q.q)}</p><p class="rq-w">${esc(q.why)}</p>` +
          (subs.length ? `<p class="rq-s"><b>${did ? '제출된 증거' : '묻지 않아 제출되지 않은 증거'}</b>${subs.map(e => `증 제${e.no}호 ${esc(e.name)}(${esc(e.grade || '없음')})`).join(', ')}</p>` : '') +
          (q.extra ? `<p class="rq-x"><b>덤 정보</b>${esc(q.extra)}</p>` : '') + '</li>';
      }).join('')}</ul></div>`;
    };
    const html = block('pros') + block('def');
    const heard = all.deci
      ? `핵심 단서 ${all.key}개 가운데 ${got.key}개를 들었고, 결정적 증거 ${all.deci}개 가운데 ${got.deci}개를 제출받았습니다.`
      : `핵심 단서 ${all.key}개 가운데 ${got.key}개를 들었습니다.`;
    const tail = got.trap ? `판단을 흐리는 답변을 ${got.trap}번 들었습니다.` : '판단을 흐리는 질문은 피했습니다.';
    return `<p class="rq-sum">${heard} ${tail}</p>` + html;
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
    let s = `${pr.post.short} 재판 ${pr.passed}/${pr.total} 통과.`;
    if (pr.complete) s += !up ? '' : pr.hold ? ` 승진대상자에서 제외되어 있어 재판을 두 번 더 통과해야 ${ro(up)} 올라갑니다.` : ` 재판을 한 번 더 통과하면 ${ro(up)} 올라갑니다.`;
    else if (pr.next && pr.next.case) s += pr.next.retry ? ` 다시 통과해야 할 재판: ${pr.next.case.title}.` : ` 다음 재판: ${pr.next.case.title}.`;
    else if (pr.next) s += ' 다음 재판은 준비 중입니다.';
    return s;
  }

  /* 이번 결과로 다음 재판이 열렸는지(보통 클리어 이상이어야 통과) */
  const COOL_MIN = Math.round(CAREER.COOL / 60000);
  function gateLine(h) {
    if (h.pass) return !h.replay ? '' : h.passed0 ? '이미 끝낸 재판을 다시 했습니다. ' : '이번에는 통과했습니다. ';
    if (h.passed0) return '이미 통과한 재판이라 재판 순서는 그대로입니다. ';
    const c = CASES.find(x => x.id === h.caseId), last = !!c && c.slot.no >= CAREER.SLOTS;
    if (CAREER.profile().admin) return `보통 클리어에 못 미쳐 이 재판을 통과하지 못했습니다. 관리자 계정이라 ${last ? '' : '다음 재판도 열려 있고, '}이 재판을 바로 다시 할 수 있습니다. `;
    return `보통 클리어에 못 미쳐 ${last ? '이 재판을 통과하지 못했습니다' : '다음 재판이 열리지 않았습니다'}. ${COOL_MIN}분 뒤에 이 재판을 다시 할 수 있습니다. `;
  }

  /* 인사 발령 카드 */
  const SEAL_MOVE = { promote: '승진', transfer: '발령', demote: '강등', down: '좌천', hold: '중징계' };
  const SEAL_END = { e1: '표창', e2: '유임', e3: '감봉', e4: '중징계', e5: '청탁' };
  function hrNote(h) {
    const f = h.from, t = h.to, back = () => CAREER.progress().complete;
    if (h.note === 'deal') {
      const how = (S.end === 'bribe' ? '뒷돈으로 감찰을 덮었습니다. ' : '승진 청탁이 통했습니다. ') + (h.hold0 ? '승진대상자 제외가 풀리고 ' : '');
      if (h.move === 'promote') return `${how}${ro(t.unit)} 승진했습니다. 로비에서 ${t.short} 시절의 재판이 열렸습니다.`;
      if (h.move === 'transfer') return `${how}${ro(t.court)} 발령되었습니다. 그곳의 ${t.unit}에서 다시 시작합니다.`;
    }
    if (h.move === 'promote') return `${f.unit}의 재판을 모두 통과하고 ${ro(t.unit)} 승진했습니다. 로비에서 ${t.short} 시절의 재판이 열렸습니다.`;
    if (h.move === 'transfer') return `${f.unit}의 재판을 모두 통과하고 ${ro(t.court)} 발령되었습니다. 그곳의 ${t.unit}에서 다시 시작합니다.`;
    if (h.move === 'demote') return `중징계로 ${f.unit}에서 ${ro(t.unit)} 강등되었습니다. ` + (back() ? `이곳에서 재판을 한 번 더 통과하면 다시 ${ro(f.unit)} 올라갑니다.` : '이곳의 남은 재판을 통과하면 다시 올라갑니다.');
    if (h.move === 'down') return `중징계로 한 단계 아래 법원인 ${t.court} ${ro(t.unit)} 좌천되었습니다. ` + (back() ? `이곳에서 재판을 한 번 더 통과하면 다시 ${ro(f.court)} 올라갑니다.` : '이곳의 남은 재판을 통과하면 다시 올라갑니다.');
    if (h.move === 'hold') return `중징계를 받았지만 ${f.court} ${f.unit}보다 아래 자리는 없어, 내려가는 대신 승진대상자에서 제외되었습니다. ${gateLine(h)}${progressLine()}`;
    if (h.note === 'held') return `승진대상자에서 제외되어 이번 승진 심사에서 빠졌습니다. 이제 다시 승진대상자입니다. ${progressLine()}`;
    if (h.note === 'top') return '더 오를 자리가 없습니다. 지금 자리에서 재판을 이어 갑니다.';
    if (!h.inNow) return `${h.ending === 'e5' ? '지난 시절의 재판이라 청탁이 통해도 지금 자리는 그대로입니다.' : '지난 재판을 다시 했습니다. 재판 순서는 그대로입니다.'} ${progressLine()}`;
    return gateLine(h) + progressLine();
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
    const hold = h.move === 'hold';
    $('#hr-from').innerHTML = post(same || hold ? '지금 자리' : '이전 자리', h.from);
    $('#hr-to').innerHTML = same ? '' : hold ? '<span>인사 조치</span><b>승진대상자 제외</b>다음 승진 심사 한 번에서 빠집니다' : post('새 자리', h.to);
    $('#hr-note').textContent = (panelFailed() && CASE.panel.hr ? CASE.panel.hr + ' ' : '') + hrNote(h);
    const fame = CAREER.fameLabel(h.fame), fame0 = h.fame0 ? CAREER.fameLabel(h.fame0) : '';
    const rows = [['이번 달 봉급', h.paid ? `+${won(h.paid)}` : '지급되지 않음', h.paid ? 'plus' : 'minus']];
    if (h.bonus) rows.push([h.bonusLabel, `+${won(h.bonus)}`, 'plus']);
    if (h.extra) rows.push([h.extraLabel, `+${won(h.extra)}`, 'dirty']);
    if (h.cost) rows.push([h.costLabel, `−${won(h.cost)}`, 'minus']);
    (h.costs || []).forEach(c => rows.push([c.label, `−${won(c.amount)}`, 'dirty-out']));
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

  /* 청탁 전화에 어떻게 응했는지 이야기 끝에 한 줄 덧붙인다 */
  function callStory() {
    const C = CASE.call;
    if (!C || !C.story || S.end === 'caught' || S.end === 'leak') return [];
    if (S.call === 'missed' || S.call === 'refused') return [C.story[S.call]];
    if (S.call === 'deal' && acquits(S.verdict)) return [C.story.paid];
    if (S.call === 'threat' && acquits(S.verdict)) return [C.story.complied];
    return [];
  }

  /* 감찰에 걸린 뒤 뒷돈을 어떻게 했는지 이야기 앞에 덧붙인다 */
  function promoStory() {
    const D = CASE.promoDeal, b = S.bribe;
    if (!D || !D.bribe || !b) return [];
    const R = D.bribe.results, won = CAREER.won, sum = b.pol + b.insp;
    if (b.result === 'ok') return [R.paid.replace('{pol}', won(b.pol)).replace('{insp}', won(b.insp))];
    return [R[b.result] + (sum ? ' ' + R.lost.replace('{amount}', won(sum)) : '')];
  }

  function showEnding(first) {
    const id = S.end, E = CASE.endings[id];
    if (!E) return;
    const v = CASE.verdicts.find(x => x.id === S.verdict) || null, R = CAREER.RULES[ruleOf(id)], ids = endingIds();
    if (first) markSeen(id);
    const got = new Set(seen());
    got.add(id);

    $('#end-seal').textContent = E.seal;
    $('#end-k').textContent = `엔딩 ${ids.indexOf(id) + 1}, ${E.grade}${R ? ` · ${R.clear}` : ''}`;
    $('#end-h').textContent = E.title;
    const N = E.news;
    $('#clip-d').textContent = N ? `${N.outlet} · ${N.date || CASE.clipDate}` : CASE.clipDate;
    $('#clip-h').textContent = N ? N.headline : v ? v.headline : '';
    $('#clip-s').textContent = N ? N.sub || '' : v ? v.sub : '';
    $('#clip-b').textContent = N ? N.body || '' : '';
    $('#clip-b').hidden = !(N && N.body);
    $('.clip').classList.toggle('scoop', !!N);
    $('#end-story').innerHTML = panelStory().concat(promoStory(), E.story, callStory()).map(p => `<p>${esc(p)}</p>`).join('');
    renderPraise(E);
    renderHR();
    $('#end-order').innerHTML = v
      ? `<p class="ord-l">${NUM[CASE.verdicts.indexOf(v)]} ${esc(v.label)}</p>` +
        `<ul class="ord">${v.lines.map(([w, x]) => `<li><span>${esc(w)}</span>${esc(x)}</li>`).join('')}</ul>` +
        (panelFailed() ? `<p class="ord-min">합의에서 과반수를 얻지 못해 두 배석판사가 고른 주문으로 선고되었습니다. 재판장의 의견(소수의견): ${esc(vLabel(S.panel.pick))}</p>` : '')
      : '<p class="ord-l">선고하지 못했습니다</p>';
    $('#end-review').textContent = v ? v.review : '감찰이 시작되면서 사건은 다른 재판부로 재배당되었습니다. 기록을 다시 읽고 처음부터 재판할 수 있습니다.';
    const mine = panelFailed() ? CASE.verdicts.find(x => x.id === S.panel.pick) : null, rm = $('#end-review-min');
    rm.hidden = !mine;
    rm.innerHTML = mine ? `<b>재판장의 의견(소수의견) ${esc(vLabel(mine.id))}</b>${esc(mine.review)}` : '';
    $('#end-qs').innerHTML = reviewQs();
    $('#end-actual-h').textContent = CASE.actualTitle || '실제 사건의 판결';
    $('#end-actual').classList.toggle('terms', !!CASE.actualTitle);
    $('#end-actual').innerHTML = (CASE.actual || []).map(([t, x]) => `<li>${CASE.actualTitle ? `<b class="tk">${esc(t)}</b>` : `<time>${esc(t)}</time>`}<p>${esc(x)}</p></li>`).join('');
    $('#end-think').innerHTML = CASE.think.map(x => `<li>${esc(x)}</li>`).join('');
    $('#end-count').textContent = `${ids.filter(x => got.has(x)).length}/${ids.length}`;
    $('#end-slots').innerHTML = ids.map((x, i) => got.has(x)
      ? `<li class="got${x === id ? ' now' : ''}"><b>${esc(CASE.endings[x].seal)}</b><span>엔딩 ${i + 1}</span></li>`
      : `<li><b>?</b><span>엔딩 ${i + 1}</span></li>`
    ).join('');
    syncAgain();
    show(dEnd);
    dEnd.scrollTop = 0;
  }

  /* ---------- 판사 정보: 명패, 소속, 승진, 봉급, 재산, 명성 ---------- */
  function renderProfile(flash) {
    const P = CAREER.profile(), p = CAREER.post();
    $('#t-post').textContent = p.title;
    [$('#t-name'), $('#l-name')].forEach(nm => {
      nm.textContent = P.name || '이름을 정해 주세요';
      nm.classList.toggle('empty', !P.name);
    });
    $('#t-court').textContent = p.court;
    $('#t-admin').hidden = !P.admin;
    $('#l-admin').hidden = !P.admin;
    renderBelong(P);
    $('#l-fame').className = 'fame f-' + (P.fame || 'none');
    $('#l-fame-v').textContent = CAREER.fameLabel(P.fame);
    const pay = `월 ${CAREER.won(p.pay)}`, assets = CAREER.won(P.assets);
    [['#t-pay', pay], ['#bar-pay', pay], ['#l-pay', pay], ['#t-assets', assets], ['#bar-assets', assets], ['#l-assets', assets]].forEach(([sel, txt]) => {
      const el = $(sel);
      if (flash && el.textContent !== txt) { el.classList.remove('up'); void el.offsetWidth; el.classList.add('up'); }
      el.textContent = txt;
    });
  }

  /* 로비의 소속 카드: 법원과 재판부를 크게, 그 아래 다음 승진과 승진 사다리 */
  function renderBelong(P) {
    const o = CAREER.outlook(), won = CAREER.won, now = o.now;
    $('#l-court').textContent = now.court;
    $('#l-div').textContent = now.short;
    $('#l-rank').textContent = now.rank;
    $('#l-hold').hidden = !o.hold;
    $('#l-up-k').textContent = o.kind === 'transfer' ? '다음 발령' : o.kind === 'top' ? '최고 자리' : '다음 승진';
    $('#l-up-to').textContent = o.kind === 'transfer' ? `${o.up.court} ${o.up.short}` : o.up ? o.up.short : '더 오를 자리가 없습니다';
    $('#l-up-pay').hidden = !(o.up && o.raise > 0);
    $('#l-up-pay').textContent = o.up && o.raise > 0 ? `봉급 월 +${won(o.raise)}` : '';
    $('#l-ladder').innerHTML = o.ladder.map(x =>
      `<li class="lad-${x.state}"${x.state === 'now' ? ' aria-current="step"' : ''}><b>${esc(x.label)}</b><span>${esc(won(x.pay))}</span>` +
      `${x.state === 'now' ? '<em>지금</em>' : x.state === 'court' ? '<em>발령</em>' : ''}</li>`).join('');
    const n = $('#l-up-n');
    n.hidden = !o.up;
    n.innerHTML = o.up ? `${o.kind === 'transfer' ? '발령' : '승진'}까지 남은 재판 <b>${o.left}</b>개` +
      (o.hold ? '<span>승진대상자 제외로 한 번 더</span>' : '') : '';
  }

  function stampPlate() {
    const pl = $('#t-plate');
    pl.classList.remove('stamped');
    void pl.offsetWidth;
    pl.classList.add('stamped');
  }

  /* ---------- 로비: 형사3부·2부·1부 시절의 재판 ---------- */
  const LOCK = '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></g></svg>';
  const ERA_TAG = { now: '지금', past: '지난 시절', locked: '잠김', admin: '관리자' };

  function slotHTML(b, s, fx) {
    const no = `<span class="d-no" aria-hidden="true">${s.no}</span><span class="sr">제${s.no}재판: </span>`;
    if (s.status === 'locked') {
      return `<li class="d locked">${no}<span class="d-main"><b class="d-t">잠김</b>` +
        `<span class="d-s">${b.state === 'now' ? '앞 재판을 보통 클리어 이상으로 끝내면 열립니다' : '승진하면 열립니다'}</span></span>${LOCK}</li>`;
    }
    const pop = fx && b.state === 'now' && s === b.slots.find(x => x.status === 'open' || x.status === 'soon') ? ' fresh' : '';
    if (s.status === 'soon') {
      return `<li class="d soon${pop}">${no}<span class="d-main"><b class="d-t">새 재판 준비 중</b><span class="d-s">추후 공개됩니다</span></span></li>`;
    }
    const c = s.case, live = S.caseId === c.id && S.started && !over();
    /* 끝낸 지 5분이 안 된 재판은 다시 할 수 없다. 방금 끝낸 재판이면 결과만 다시 볼 수 있다. */
    const cool = !live && s.cool > 0, view = cool && S.caseId === c.id && over(), wait = cool && !view;
    const retry = b.state === 'now' && !!s.rec && !s.pass;
    const g = s.rec ? CAREER.RULES[s.rec.last] : null;
    const st = live ? '<em class="st live">재판 중</em>' : g ? `<em class="st ${g.grade}">${esc(g.clear)}</em>` : '<em class="st new">새 사건</em>';
    const go = live ? '이어서 하기' : view ? '결과 보기' : wait ? '' : retry ? '다시 도전' : s.rec ? '다시 재판' : '재판 시작';
    const timer = cool ? `<span class="d-wait">다시 재판까지 <span data-cool="${esc(c.id)}">${CAREER.clock(s.cool)}</span></span>` : '';
    return `<li class="d ${s.status}${live ? ' live' : ''}${cool ? ' cool' : ''}${retry ? ' retry' : ''}${pop}">` +
      `<button type="button" class="d-btn" data-case="${esc(c.id)}"${wait ? ' disabled' : ''}>${no}` +
      `<span class="d-main"><b class="d-t">${esc(c.title)}</b><span class="d-s">${esc(c.theme)}</span></span>` +
      `<span class="d-side">${st}${timer}${go ? `<span class="d-go">${go}</span>` : ''}</span></button></li>`;
  }

  function eraHTML(b, fx) {
    const meta = b.state === 'locked'
      ? `${LOCK}<span>${esc(ro(b.post.unit))} 승진하면 열립니다</span>`
      : `<span>${esc(b.post.court)} ${esc(b.post.unit)}</span><span class="era-n">통과 ${b.passed}/${b.slots.length}</span>`;
    const moved = fx && fx.move !== 'stay' && b.state === 'now';
    const slotFx = fx && fx.move === 'stay' && fx.inNow && fx.pass && !fx.passed0;
    return `<section class="era ${b.state}${moved ? ' fresh' : ''}" aria-labelledby="era-${b.div}">` +
      `<h3 class="era-tab" id="era-${b.div}">${esc(b.post.short)} 시절<span class="era-tag">${ERA_TAG[b.state]}</span></h3>` +
      `<div class="folder"><p class="era-meta">${meta}</p>` +
      `<ol class="docket">${b.slots.map(s => slotHTML(b, s, slotFx)).join('')}</ol></div></section>`;
  }

  function renderLobby() {
    const B = CAREER.board(), now = B.find(b => b.state === 'now'), nxt = CAREER.nextCourt(), up = upName(), pr = CAREER.progress();
    $('#l-next').textContent = nxt ? `형사1부 재판을 모두 통과하면 ${ro(nxt.name)} 발령됩니다.` : '이미 가장 높은 법원에 있습니다.';
    let msg = '';
    if (now.complete && up) msg = CAREER.profile().hold
      ? `${now.post.short} 재판을 모두 통과했지만 승진대상자에서 제외되어 있습니다. 재판을 두 번 더 통과하면 ${ro(up)} 올라갑니다.`
      : `${now.post.short} 재판을 모두 통과했습니다. 재판을 한 번 더 통과하면 ${ro(up)} 올라갑니다.`;
    else if (!now.slots.some(s => s.case)) msg = `${now.post.court} ${now.post.short}의 재판은 준비 중입니다.`;
    else if (pr.next && pr.next.retry && pr.next.case && !CAREER.profile().admin) msg = `‘${pr.next.case.title}’ 재판을 보통 클리어 이상으로 끝내야 다음 재판이 열립니다.`;
    $('#l-msg').textContent = msg;
    const fx = flashNext && S.hr && !calm() ? S.hr : null;
    flashNext = false;
    $('#l-eras').innerHTML = B.map(b => eraHTML(b, fx)).join('');
  }

  /* ---------- 끝낸 재판의 5분 대기 ----------
     엔딩의 ‘다시 재판하기’와 처음부터 창의 ‘다시 시작’은 남은 시간을 보여 주며 잠기고,
     로비의 남은 시간은 1초마다 줄어들다가 0이 되면 재판 목록을 다시 그린다. */
  function syncAgain() {
    const left = over() ? CAREER.cooldown(CASE.id) : 0, t = left ? `다시 재판까지 ${CAREER.clock(left)}` : '';
    const again = $('#end-again'), go = $('#reset-go'), w = $('#reset-wait');
    again.disabled = !!left;
    again.textContent = t || '다시 재판하기';
    go.disabled = !!left;
    w.hidden = !left;
    w.textContent = left ? `끝낸 재판은 ${COOL_MIN}분 동안 다시 할 수 없습니다. ${t}` : '';
  }

  function tick() {
    if (S.screen === 'lobby' && !lobby.hidden) {
      let due = false;
      $$('[data-cool]', lobby).forEach(el => {
        const ms = CAREER.cooldown(el.dataset.cool);
        if (!ms) due = true;
        el.textContent = CAREER.clock(ms);
      });
      if (due) {
        const f = document.activeElement, id = f && $('#l-eras').contains(f) && f.dataset ? f.dataset.case : '';
        renderLobby();
        const b = id && $(`.d-btn[data-case="${id}"]`, lobby);
        if (b) b.focus({ preventScroll: true });
      }
    }
    if (dEnd.open || dReset.open) syncAgain();
  }
  setInterval(tick, 1000);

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
    queueRing();
  }

  function renderCase() {
    renderRecord();
    renderSide('pros');
    renderSide('def');
    setTab(S.tab);
    updateFinal();
    renderCallTag();
    ['#pane-pros', '#pane-doc', '#pane-def'].forEach(s => { $(s).scrollTop = 0; });
  }

  /* 로비에서 재판을 고른다: 진행 중인 재판이면 이어서, 아니면 처음부터 */
  function openCase(id) {
    const c = CASES.find(x => x.id === id);
    if (!c) return;
    const resume = S.caseId === id && S.started && !over();
    if (!resume && CAREER.cooldown(id) > 0) {
      /* 끝낸 지 5분이 안 됐다: 방금 끝낸 재판이면 결과만 다시 보여 준다 */
      if (S.caseId === id && over()) { goCourt(); showEnding(false); }
      return;
    }
    if (!resume) {
      if (typer) typer.done();
      clearTimeout(ringTimer);
      CASE = c;
      S = Object.assign(fresh(), { screen: S.screen, caseId: id });
      restoreMarks();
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
  /* 코드 입력: 관리자 코드를 넣고 엔터를 누르면 관리자 계정이 된다. 공백은 무시하고 ‘관리자코드’ 없이 숫자만 넣어도 된다.
     초기화 코드를 넣으면 이 브라우저에 저장한 것을 모두 지우고 처음 온 사람의 상태로 돌아간다. */
  const ADMIN_CODES = ['관리자코드5678', '5678'];
  const RESET_CODES = ['초기화345'];
  const codeOf = v => String(v == null ? '' : v).normalize('NFC').replace(/\s+/g, '');
  function syncCode(msg, kind) {
    const on = !!CAREER.profile().admin, m = $('#code-msg');
    $('#code-on').hidden = !on;
    m.textContent = msg || '';
    m.className = 'code-msg' + (kind ? ' ' + kind : '');
    if (kind === 'err') $('#code-in').setAttribute('aria-invalid', 'true'); else $('#code-in').removeAttribute('aria-invalid');
  }
  /* 관리자 계정을 켜거나 끈 뒤 로비, 명패, 법정의 청탁 버튼을 다시 그린다 */
  function afterAdmin() {
    renderProfile();
    if (S.screen === 'lobby') renderLobby();
    renderQs('def');
  }
  function submitCode() {
    const inp = $('#code-in'), v = codeOf(inp.value);
    if (!v) { syncCode('코드를 입력해 주세요.', 'err'); inp.focus(); return; }
    if (RESET_CODES.includes(v)) { wipeAll(); return; }
    if (!ADMIN_CODES.includes(v)) { syncCode('맞지 않는 코드입니다.', 'err'); inp.select(); return; }
    inp.value = '';
    if (CAREER.profile().admin) { syncCode('이미 관리자 계정입니다.', 'ok'); return; }
    CAREER.setAdmin(true);
    afterAdmin();
    syncCode('관리자 계정이 되었습니다. 3부~1부의 모든 재판이 열리고, 끝낸 재판도 바로 다시 할 수 있습니다.', 'ok');
  }
  /* 초기화: 경력(이름·자리·재산·명성·재판 기록·관리자 계정), 모은 엔딩, 소리와 애니메이션 설정까지
     이 게임이 이 브라우저에 저장한 것(ld-로 시작하는 키)을 모두 지우고 타이틀로 돌아간다. 되돌릴 수 없다. */
  function wipeAll() {
    closeAll();   // 열려 있던 창의 마무리(뒷돈·합의 등)가 먼저 끝나야 그 결과까지 지울 수 있다
    CAREER.wipe();
    SOUND.reset();
    try {
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('ld-')) keys.push(k); }
      keys.forEach(k => localStorage.removeItem(k));
    } catch (e) { /* 저장소를 쓸 수 없는 환경 */ }
    anim.intro = true;
    document.documentElement.classList.remove('no-intro');
    clearTimeout(ringTimer);
    pick = null;
    start({});
    openSettings();
    $('#code-in').focus();
    syncCode('모든 기록을 지웠습니다. 이름, 경력, 재산, 재판 기록, 모은 엔딩, 관리자 계정과 설정이 처음 상태로 돌아갔습니다.', 'ok');
  }
  function adminOff() {
    CAREER.setAdmin(false);
    afterAdmin();
    syncCode('관리자 계정을 껐습니다. 통과 잠금과 5분 대기가 다시 적용됩니다.', '');
    $('#code-in').focus();
  }
  const openSettings = () => { syncSound(); $('#code-in').value = ''; syncCode(); show(dSet); };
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

  /* 선고 전에 한 약속(소속사와의 거래·협박, 승진 청탁)은 경력에 남아, 새로고침하거나 처음부터 다시 해도 이어진다 */
  function restoreMarks() {
    if (over()) return;
    const m = CAREER.marks(CASE.id);
    if (CASE.call && (m.call === 'deal' || m.call === 'threat') && !['deal', 'threat', 'caught'].includes(S.call)) S.call = m.call;
    if (CASE.promoDeal && m.promo === 'asked') S.promo = 'asked';
  }

  /* 같은 사건을 처음부터 다시 한다. 선고 전에 받은 전화와 한 약속은 지워지지 않고, 선고한 뒤 다시 하면 새 재판이다.
     끝낸 재판은 5분이 지나야 다시 할 수 있다. */
  function reset() {
    if (over() && CAREER.cooldown(CASE.id) > 0) { syncAgain(); return; }
    if (typer) typer.done();
    clearTimeout(ringTimer);
    [dVerdict, dReset, dEnd].forEach(d => { if (d.open) d.close(); });
    const call = over() ? 'none' : S.call, promo = over() ? 'none' : S.promo;
    S = Object.assign(fresh(), { screen: 'court', caseId: CASE.id, call, promo });
    restoreMarks();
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
      call: CASE.call && CALL_STATES.includes(d.call) ? d.call : 'none',
      promo: CASE.promoDeal && d.promo === 'asked' ? 'asked' : 'none',
      bribe: d.bribe && typeof d.bribe === 'object' && ['ok', 'refuse', 'insp', 'pol'].includes(d.bribe.result)
        ? { pol: Math.max(0, Number(d.bribe.pol) || 0), insp: Math.max(0, Number(d.bribe.insp) || 0), result: d.bribe.result } : null,
      tab: ['pros', 'doc', 'def'].includes(d.tab) ? d.tab : 'doc'
    });
    /* 엔딩: 선고했으면 저장된 엔딩(없으면 주문의 엔딩), 선고 없이 끝났으면 감찰뿐이다 */
    if (S.verdict) S.end = d.end && CASE.endings[d.end] ? d.end : CASE.verdicts.find(v => v.id === S.verdict).ending;
    else if (S.call === 'caught' && CASE.endings.caught) S.end = 'caught';
    S.hr = over() && d.hr && typeof d.hr === 'object' && d.hr.from && d.hr.to ? d.hr : null;
    /* 합의: 선고까지 마친 합의만 이어 간다(설득 중이던 합의는 판결 선고 창부터 다시) */
    const pn = d.panel, okV = id => CASE.verdicts.some(v => v.id === id);
    S.panel = CASE.panel && S.verdict && pn && typeof pn === 'object' && okV(pn.pick) && Array.isArray(pn.votes)
      ? { pick: pn.pick, a: Array.isArray(pn.a) ? pn.a.map(x => Math.max(0, Math.min(100, Number(x) || 0))) : [], used: [], votes: pn.votes.map(Boolean), pass: !!pn.pass, final: S.verdict } : null;
    restoreMarks();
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
      queueRing();
    }
  }

  /* ---------- 이벤트 ---------- */
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-case], [data-ev], [data-q], [data-promo], [data-go], .tabs [data-tab], .ask-toggle, .ex.typing');
    if (!el) return;
    if (el.dataset.case) { openCase(el.dataset.case); return; }
    if (el.dataset.promo) { openChat(); return; }
    if (el.matches('.ex.typing')) { if (typer) typer.done(); return; }
    if (el.dataset.ev) { focusEv(Number(el.dataset.ev)); return; }
    if (el.matches('.ask-toggle')) { toggle(el.dataset.side); return; }
    if (el.dataset.q) { ask(el.dataset.side, el.dataset.q); return; }
    if (el.dataset.go) { const t = document.getElementById(el.dataset.go); if (t) t.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); return; }
    if (el.dataset.tab) setTab(el.dataset.tab);
  });

  $('#btn-final').addEventListener('click', openVerdict);
  $('#btn-help').addEventListener('click', showIntro);
  $('#btn-reset').addEventListener('click', () => {
    const pl = pledge(), rc = $('#reset-call');
    rc.hidden = !pl;
    rc.classList.toggle('promo', !!pl && pl.kind === 'promo');
    rc.textContent = pl ? `${pl.label}은 처음부터 다시 해도 지워지지 않습니다.` : '';
    syncAgain();
    show(dReset);
  });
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
  /* 합의실: Esc는 말하는 중인 대사를 한꺼번에 띄울 뿐 합의를 그만두지 않는다(합의실에 들어가면 되돌릴 수 없다) */
  $('#pn-moves').addEventListener('click', e => { const b = e.target.closest('[data-move]'); if (b && !b.disabled) persuade(b.dataset.move); });
  $('#pn-vote').addEventListener('click', panelVote);
  $('#pn-go').addEventListener('click', endPanel);
  /* Esc: 말하는 중이면 남은 줄을 한꺼번에 띄우고, 표결이 끝났으면 선고하러 간다. 설득 중에는 합의실을 떠날 수 없다. */
  dPanel.addEventListener('cancel', e => { e.preventDefault(); if (panelFlush) panelFlush(); else if (panelStage === 'result') endPanel(); });
  /* 다른 길로 닫히면: 표결 전이면 합의를 없던 것으로, 표결 뒤면 선고로 잇는다 */
  dPanel.addEventListener('close', () => {
    clearTimeout(panelTimer);
    if (panelStage === 'talk') { panelStage = ''; panelBusy = false; panelFlush = null; if (!over()) S.panel = null; }
    else if (panelStage === 'result') endPanel();
  });
  $('#call-no').addEventListener('click', callNo);
  $('#call-yes').addEventListener('click', callYes);
  dCall.addEventListener('cancel', e => { e.preventDefault(); callNo(); });
  /* 다른 길로 통화 화면이 닫히면(화면 이동 등) 안전한 쪽으로 정리한다 */
  dCall.addEventListener('close', () => {
    clearInterval(ringLoop);
    if (!callStage) return;
    if (callStage === 'ring') S.call = 'missed';
    else if (callStage === 'offer') S.call = 'refused';
    callStage = '';
    afterCall = null;
    if (S.end === 'caught' && S.screen === 'court') endCall();
  });
  /* 승진 청탁 메신저: 보내기 전에는 그만둘 수 있고, 보낸 뒤 Esc는 남은 대화를 건너뛰고 닫는다 */
  $('#chat-send').addEventListener('click', chatSend);
  $('#chat-no').addEventListener('click', () => dChat.close());
  $('#chat-done').addEventListener('click', () => dChat.close());
  dChat.addEventListener('cancel', () => { if (S.promo === 'asked') chatSkip(); });
  dChat.addEventListener('close', () => {
    clearTimeout(chatTimer);
    if (S.screen !== 'court') return;
    const t = $('#def-toggle');
    if (t && !t.closest('[inert]')) t.focus({ preventScroll: true });
  });

  /* 감찰과 뒷돈: Esc는 건네지 않기, 결과 화면에서는 판결 결과로 */
  $('#bribe-no').addEventListener('click', () => settleBribe(false));
  $('#bribe-go').addEventListener('click', () => { if (bribeStage === 'give') settleBribe(true); else endBribe(); });
  dBribe.addEventListener('click', e => {
    const b = e.target.closest('.br-b');
    if (b && !b.disabled) stepBribe(b.dataset.br, Number(b.dataset.d));
  });
  dBribe.addEventListener('cancel', e => {
    e.preventDefault();
    if (bribeStage === 'give') settleBribe(false);
    else if (bribeStage === 'result') endBribe();
  });
  /* 다른 길로 닫히면(화면 이동 등) 건네지 않은 것으로 정리한다. 결과는 ‘판결 결과 보기’로 볼 수 있다. */
  dBribe.addEventListener('close', () => {
    if (bribeStage === 'give') settleBribe(false);
    bribeStage = '';
  });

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
  $('#code-form').addEventListener('submit', e => { e.preventDefault(); submitCode(); });
  $('#code-off').addEventListener('click', adminOff);

  /* 새 버전이 올라와도 진행 상황을 이어 가도록 상태를 넘긴다 */
  const hot = window.claude && window.claude.hot;
  if (hot && typeof hot.snapshot === 'function') hot.snapshot(() => S);
  if (hot && typeof hot.ready === 'function') hot.ready(start);
  else start(hot && hot.data ? hot.data : {});
}
