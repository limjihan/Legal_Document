/*
 * 판사의 경력: 법원 서열, 재판부(형사재판3부 → 2부 → 1부), 재판 순서, 봉급·재산·명성.
 * 이름과 경력은 이 브라우저의 localStorage("ld-profile")에 저장된다.
 * 서열과 봉급은 게임을 위해 정한 값이며, 실제 법원 조직이나 법관 보수와는 다르다.
 *
 * 재판 순서
 *   - 재판부마다 재판이 3개(SLOTS) 있다. 사건 파일의 slot: { court, div, no } 가 그 사건의 자리다.
 *   - 앞 재판을 끝내야(판결 결과와 상관없이) 다음 재판이 열린다.
 *   - 지금 재판부의 재판을 모두 끝내면 한 단계 위 재판부로 승진한다. 탄핵을 받은 판결로는 승진하지 않는다.
 *   - 형사1부의 재판을 모두 끝내면 한 단계 위 법원의 형사3부로 발령된다.
 *   - 탄핵을 받으면 한 단계 아래 재판부로 내려간다(형사3부는 그대로). 내려간 재판부는 이미 끝낸 곳이라,
 *     그곳에서 재판을 하나 더 끝내면 다시 올라간다.
 */
window.LD_CAREER = (() => {
  /* 법원 서열: 위가 높다. base는 형사재판3부 기준 월 봉급(만원). */
  const COURTS = [
    { id: 'supreme', name: '대법원', base: 1200, rank: '대법관', unit: d => `제${d}부` },
    { id: 'seoul-high', name: '서울고등법원', base: 1060 },
    { id: 'seoul-central', name: '서울중앙지방법원', base: 940 },
    { id: 'seoul-north', name: '서울북부지방법원', base: 840 },
    { id: 'suwon', name: '수원지방법원', base: 760 },
    { id: 'daejeon', name: '대전지방법원', base: 680 },
    { id: 'jeju', name: '제주지방법원', base: 600 }
  ];
  const DIVS = [1, 2, 3];                   // 1부가 가장 높다
  const DIV_PAY = { 1: 60, 2: 30, 3: 0 };   // 재판부 수당(만원)
  const SLOTS = 3;                          // 재판부마다 재판 수
  const START = { court: 'seoul-north', div: 3, assets: 10000, fame: '' };
  const NAME_MAX = 12;
  const KEY = 'ld-profile';
  const VERSION = 2;                        // 저장 형식. 1(재판 순서가 없던 때)이면 자리를 처음부터 다시 잡는다.

  /* 만원 단위 금액을 "1억 840만원"처럼 쓴다 */
  function won(m) {
    const n = Math.round(Number(m) || 0), a = Math.abs(n);
    if (!a) return '0원';
    const eok = Math.floor(a / 10000), man = a % 10000;
    return (n < 0 ? '−' : '') + (eok ? `${eok}억` : '') + (eok && man ? ' ' : '') + (man ? `${man.toLocaleString('ko-KR')}만` : '') + '원';
  }

  /* 명성: 가장 최근 판결에 대한 국민의 평가. 퍼펙트면 찬사, 보통이면 소신, 베드면 분노. */
  const FAME = { top: '국민의 찬사', mid: '소신있는 판사', bad: '국민적 분노 상태' };
  const FAME_NONE = '아직 알려지지 않음';
  const fameLabel = k => FAME[k] || FAME_NONE;

  /* 판결 결과(엔딩)별 보상과 처분: 게임설명 표, 인사 발령 카드, 로비가 같이 쓴다 */
  const RULES = {
    e1: { clear: '퍼펙트 클리어', grade: 'top', result: '훌륭한 판결', fame: 'top', bonus: { label: '특활비', amount: 500 }, praise: true },
    e2: { clear: '보통 클리어', grade: 'mid', result: '적당한 판단', fame: 'mid' },
    e3: { clear: '베드 클리어', grade: 'bad', result: '좋지 않은 판결', fame: 'bad', fine: { label: '감봉', amount: 3000 } },
    e4: { clear: '베드 클리어', grade: 'bad', result: '법을 왜곡한 판결', fame: 'bad', impeach: true, noPay: true, lose: 0.5 }
  };
  const ENDINGS = Object.keys(RULES);

  /* 게임설명 표에 쓰는 문장 */
  function describe(ending) {
    const r = RULES[ending];
    const money = r.noPay ? `봉급 없음, 재산의 ${r.lose === 0.5 ? '절반' : Math.round(r.lose * 100) + '%'}을 잃음`
      : r.bonus ? `봉급 + ${r.bonus.label} ${won(r.bonus.amount)}`
      : r.fine ? `봉급 − ${r.fine.label} ${won(r.fine.amount)}` : '봉급';
    const hr = r.impeach ? '탄핵: 한 단계 아래 재판부로 내려갑니다(형사3부는 그대로).'
      : r.praise ? '자리는 그대로. 동료들의 응원, 언론과 시민단체의 칭찬을 받습니다.'
      : r.fine ? '자리는 그대로. 감봉 징계를 받습니다.' : '자리는 그대로.';
    return { ending, clear: r.clear, grade: r.grade, result: r.result, money, hr, fame: fameLabel(r.fame) };
  }

  const idx = id => Math.max(0, COURTS.findIndex(c => c.id === id));
  const pay = (court, div) => COURTS[idx(court)].base + DIV_PAY[div];

  function cleanName(s) {
    const t = String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
    return Array.from(t).slice(0, NAME_MAX).join('').trim();
  }

  function cleanLog(o) {
    const log = Object.create(null);
    if (!o || typeof o !== 'object') return log;
    Object.keys(o).slice(0, 300).forEach(k => {
      const r = o[k];
      if (!/^[a-z0-9][\w-]{0,39}$/i.test(k) || !r || !ENDINGS.includes(r.last)) return;
      log[k] = { last: r.last, best: ENDINGS.includes(r.best) ? r.best : r.last, n: Number.isInteger(r.n) && r.n > 0 ? Math.min(r.n, 9999) : 1 };
    });
    return log;
  }

  function clean(d) {
    const o = d && typeof d === 'object' ? d : {};
    const old = o.v !== VERSION;   // 이전 형식: 이름, 재산, 재판 수만 이어받는다
    return {
      v: VERSION,
      name: cleanName(o.name),
      court: !old && COURTS.some(c => c.id === o.court) ? o.court : START.court,
      div: !old && DIVS.includes(o.div) ? o.div : START.div,
      assets: Number.isFinite(o.assets) && o.assets >= 0 ? Math.round(o.assets) : START.assets,
      fame: !old && Object.prototype.hasOwnProperty.call(FAME, o.fame) ? o.fame : START.fame,
      trials: Number.isInteger(o.trials) && o.trials >= 0 ? o.trials : 0,
      log: old ? cleanLog(null) : cleanLog(o.log)
    };
  }

  let P = clean(null);
  try { P = clean(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { /* 저장소를 쓸 수 없는 환경: 이번 방문 동안만 기억한다 */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* 무시 */ } };

  /* 자리 하나의 이름과 봉급. short는 로비에 쓰는 짧은 이름(형사3부). */
  function post(court = P.court, div = P.div) {
    const c = COURTS[idx(court)], unit = c.unit ? c.unit(div) : `형사재판${div}부`, rank = c.rank || '부장판사';
    return { courtId: c.id, court: c.name, div, unit, short: c.unit ? c.unit(div) : `형사${div}부`, rank, title: `${unit} ${rank}`, full: `${c.name} ${unit} ${rank}`, pay: pay(c.id, div), tier: idx(c.id) + 1 };
  }
  const nextCourt = () => { const i = idx(P.court); return i > 0 ? COURTS[i - 1] : null; };

  /* ---------- 재판 순서 ---------- */
  const cases = () => (Array.isArray(window.LD_CASES) ? window.LD_CASES : []);
  const caseAt = (court, div, no) => cases().find(c => c && c.slot && c.slot.court === court && c.slot.div === div && c.slot.no === no) || null;
  const record = id => P.log[id] || null;
  function divDone(court, div) {
    for (let no = 1; no <= SLOTS; no++) { const c = caseAt(court, div, no); if (!c || !record(c.id)) return false; }
    return true;
  }

  /* 로비에 그릴 재판부 세 개(3부, 2부, 1부 순서). 재판의 상태: open 열림, done 끝냄, locked 잠김, soon 준비 중 */
  function board() {
    return DIVS.slice().reverse().map(div => {
      const state = div === P.div ? 'now' : div > P.div ? 'past' : 'locked';
      const slots = [];
      let open = true;
      for (let no = 1; no <= SLOTS; no++) {
        const c = caseAt(P.court, div, no), rec = c ? record(c.id) : null;
        let status;
        if (state === 'locked') status = 'locked';
        else if (state === 'past') status = c ? (rec ? 'done' : 'open') : 'soon';
        else {
          status = !open ? 'locked' : !c ? 'soon' : rec ? 'done' : 'open';
          if (!rec) open = false;
        }
        slots.push({ no, case: c, rec, status });
      }
      const done = slots.filter(s => s.rec).length;
      return { div, post: post(P.court, div), state, slots, done, complete: done === SLOTS };
    });
  }

  /* 지금 재판부의 진행: 끝낸 수와 다음에 열린 재판 */
  function progress() {
    const b = board().find(x => x.state === 'now');
    const next = b.slots.find(s => s.status === 'open' || s.status === 'soon') || null;
    return { post: b.post, done: b.done, total: SLOTS, complete: b.complete, next: next ? { no: next.no, case: next.case } : null };
  }

  function setName(name) {
    const v = cleanName(name);
    if (!v) return false;
    P.name = v;
    save();
    return true;
  }

  function today() {
    const d = new Date();
    return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
  }

  /* 판결 한 번 = 한 달. 봉급을 받고, 판결 결과에 따라 보상·징계·명성이 바뀌고, 재판 순서에 따라 인사가 난다. */
  function apply(caseId, ending) {
    const R = RULES[ending] || RULES.e2;
    const c = cases().find(x => x && x.id === caseId), s = c && c.slot;
    const from = post(), assets0 = P.assets, fame0 = P.fame, i = idx(P.court);
    const inNow = !!s && s.court === P.court && s.div === P.div;
    const old = record(caseId);

    /* 이 재판을 끝낸 기록 */
    if (/^[a-z0-9][\w-]{0,39}$/i.test(String(caseId))) {
      const best = old && ENDINGS.indexOf(old.best) <= ENDINGS.indexOf(ending) ? old.best : ending;
      P.log[caseId] = { last: ending, best, n: (old ? old.n : 0) + 1 };
    }

    /* 돈 */
    const paid = R.noPay ? 0 : from.pay;
    const bonus = R.bonus ? R.bonus.amount : 0;
    let cost = 0, costLabel = '';
    if (R.fine) { cost = R.fine.amount; costLabel = R.fine.label; }
    if (R.lose) { cost = Math.floor(P.assets * R.lose); costLabel = '탄핵 소송 비용(재산의 절반)'; }
    P.assets = Math.max(0, P.assets + paid + bonus - cost);

    /* 명성: 이번 판결로 정해진다 */
    P.fame = R.fame;

    /* 인사 */
    let move = 'stay', note = '';
    if (R.impeach) {
      if (P.div < 3) { P.div += 1; move = 'demote'; }
      else note = 'floor';
    } else if (inNow && divDone(P.court, P.div)) {
      if (P.div > 1) { P.div -= 1; move = 'promote'; }
      else if (i > 0) { P.court = COURTS[i - 1].id; P.div = 3; move = 'transfer'; }
      else note = 'top';
    }
    P.trials += 1;
    save();

    return {
      caseId, ending, clear: R.clear, grade: R.grade, move, note, inNow, replay: !!old,
      from, to: post(), paid, bonus, bonusLabel: R.bonus ? R.bonus.label : '', cost, costLabel,
      assets0, assets: P.assets, fame0, fame: P.fame, date: today(), trial: P.trials
    };
  }

  return {
    COURTS, DIVS, SLOTS, START, RULES, ENDINGS, FAME, FAME_NONE, NAME_MAX,
    won, cleanName, post, nextCourt, setName, apply, board, progress, describe, fameLabel,
    profile: () => Object.assign({}, P, { log: Object.assign({}, P.log) }),
    payRange: id => [pay(id, 3), pay(id, 1)]
  };
})();
