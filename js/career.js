/*
 * 판사의 경력: 법원 서열, 재판부(형사재판3부 → 2부 → 1부), 재판 순서, 봉급·재산·명성.
 * 이름과 경력은 이 브라우저의 localStorage("ld-profile")에 저장된다.
 * 서열과 봉급은 게임을 위해 정한 값이며, 실제 법원 조직이나 법관 보수와는 다르다.
 *
 * 재판 순서
 *   - 재판부마다 재판이 3개(SLOTS) 있다. 사건 파일의 slot: { court, div, no } 가 그 사건의 자리다.
 *   - 앞 재판을 보통 클리어 이상(RULES 의 pass)으로 끝내야 다음 재판이 열린다. 한 번 통과한 재판은 계속 통과로 친다.
 *   - 끝낸 재판은 5분(COOL) 동안 다시 할 수 없다.
 *   - 지금 재판부의 재판을 모두 통과하면 한 단계 위 재판부로 승진한다. 통과하지 못한 판결로는 승진하지 않는다.
 *   - 형사1부의 재판을 모두 통과하면 한 단계 위 법원의 형사3부로 발령된다.
 *   - 중징계(감봉 2,000만원)를 받으면 한 단계 내려간다.
 *       형사1부 → 2부, 2부 → 3부.
 *       형사3부면 한 단계 아래 법원의 형사1부로 좌천된다.
 *       시작 자리(서울북부지방법원 형사3부)는 더 내려갈 곳이 없어 승진대상자에서 제외된다(hold):
 *       다음 승진 심사 한 번에서 빠진다.
 *     내려간 자리는 이미 통과한 곳이라, 그곳에서 재판을 하나 더 통과하면 다시 올라간다.
 *   - e5(청탁 클리어)는 승진 청탁이 통한 결과다. 승진대상자 제외가 풀리고 바로 한 단계 승진하지만 명성은 최악이 된다.
 *   - 소속사에서 받은 돈처럼 판결 밖에서 생긴 돈은 apply()의 extra, 판결 밖에서 나간 돈(뒷돈)은 costs 로 넘긴다.
 *   - marks: 재판이 끝나기 전에 한 약속(소속사와의 거래·협박, 승진 청탁). 처음부터 다시 하거나 새로고침해도 남고,
 *     그 재판을 끝내면 지워진다.
 *   - admin: 관리자 계정(설정의 코드 입력으로 켠다). 위 재판부를 포함한 모든 재판이 열리고(통과 잠금 없음),
 *     끝낸 재판도 5분을 기다리지 않고 바로 다시 할 수 있다. 승진·징계·봉급 규칙은 그대로다.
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
  const COOL = 5 * 60 * 1000;               // 끝낸 재판을 다시 하기까지 기다리는 시간(밀리초)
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

  /* 남은 시간을 "4:05"처럼 쓴다 */
  function clock(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  /* 명성: 가장 최근 판결에 대한 국민의 평가. 퍼펙트면 찬사, 보통이면 소신, 베드면 분노, 청탁이 드러나면 최악. */
  const FAME = { top: '국민의 찬사', mid: '소신있는 판사', bad: '국민적 분노 상태', worst: '최악의 판사' };
  const FAME_NONE = '아직 알려지지 않음';
  const fameLabel = k => FAME[k] || FAME_NONE;

  /* 판결 결과(엔딩)별 보상과 처분: 게임설명 표, 인사 발령 카드, 로비가 같이 쓴다.
     pass: 보통 클리어 이상이라 다음 재판이 열린다. e4는 중징계: 감봉에 더해 한 단계 내려간다(heavy).
     e5는 승진 청탁이 통한 결과: 바로 한 단계 승진(promo)하고, 명성은 최악이다. */
  const RULES = {
    e1: { clear: '퍼펙트 클리어', grade: 'top', result: '훌륭한 판결', fame: 'top', pass: true, bonus: { label: '특활비', amount: 500 }, praise: true },
    e2: { clear: '보통 클리어', grade: 'mid', result: '적당한 판단', fame: 'mid', pass: true },
    e3: { clear: '베드 클리어', grade: 'bad', result: '좋지 않은 판결', fame: 'bad', fine: { label: '감봉', amount: 3000 } },
    e4: { clear: '베드 클리어', grade: 'bad', result: '법을 왜곡한 판결', fame: 'bad', fine: { label: '중징계 감봉', amount: 2000 }, heavy: true },
    e5: { clear: '청탁 클리어', grade: 'dirty', result: '청탁으로 산 승진', fame: 'worst', pass: true, promo: true }
  };
  const ENDINGS = ['e1', 'e2', 'e3', 'e4'];        // 게임설명 표에 싣는 결과(e5는 숨겨진 길)
  const ALL = Object.keys(RULES);
  const BEST = ['e1', 'e2', 'e5', 'e3', 'e4'];     // 가장 좋았던 결과를 고르는 순서

  const idx = id => Math.max(0, COURTS.findIndex(c => c.id === id));
  const pay = (court, div) => COURTS[idx(court)].base + DIV_PAY[div];
  const FLOOR = idx(START.court);   // 이 법원의 형사3부보다 아래로는 내려가지 않는다
  /* 로비의 승진 단계에 쓰는 짧은 법원 이름(서울중앙지법) */
  const courtShort = c => c.name.replace('지방법원', '지법').replace('고등법원', '고법');

  /* 게임설명 표에 쓰는 문장 */
  function describe(ending) {
    const r = RULES[ending];
    const money = r.bonus ? `봉급 + ${r.bonus.label} ${won(r.bonus.amount)}`
      : r.fine ? `봉급 − 감봉 ${won(r.fine.amount)}` : '봉급';
    const next = r.pass ? ' 다음 재판이 열립니다.' : ' 다음 재판은 열리지 않습니다.';
    const hr = r.promo ? `청탁으로 한 단계 승진합니다. 승진대상자 제외도 풀립니다.${next}`
      : r.heavy ? `중징계: 한 단계 아래 재판부로(1부 → 2부, 2부 → 3부). 형사3부면 아래 법원으로 좌천, ${COURTS[FLOOR].name} 형사3부면 승진대상자 제외.${next}`
      : r.praise ? `자리는 그대로. 동료들의 응원, 언론과 시민단체의 칭찬을 받습니다.${next}`
      : r.fine ? `자리는 그대로. 감봉 징계를 받습니다.${next}` : `자리는 그대로.${next}`;
    return { ending, clear: r.clear, grade: r.grade, result: r.result, money, hr, fame: fameLabel(r.fame), pass: !!r.pass };
  }

  function cleanName(s) {
    const t = String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
    return Array.from(t).slice(0, NAME_MAX).join('').trim();
  }

  const ID = /^[a-z0-9][\w-]{0,39}$/i;

  function cleanLog(o) {
    const log = Object.create(null);
    if (!o || typeof o !== 'object') return log;
    Object.keys(o).slice(0, 300).forEach(k => {
      const r = o[k];
      if (!ID.test(k) || !r || !ALL.includes(r.last)) return;
      const best = ALL.includes(r.best) ? r.best : r.last;
      log[k] = {
        last: r.last, best,
        n: Number.isInteger(r.n) && r.n > 0 ? Math.min(r.n, 9999) : 1,
        at: Number.isFinite(r.at) && r.at > 0 ? r.at : 0,
        /* 통과 기록이 없던 저장본은 가장 좋았던 결과로 정한다 */
        pass: typeof r.pass === 'boolean' ? r.pass || !!RULES[best].pass : !!RULES[best].pass
      };
    });
    return log;
  }

  /* 끝내기 전에 한 약속: { 사건 id: { call: 'deal'|'threat', promo: 'asked' } } */
  const MARKS = { call: ['deal', 'threat'], promo: ['asked'] };
  function cleanMarks(o) {
    const m = Object.create(null);
    if (!o || typeof o !== 'object') return m;
    Object.keys(o).slice(0, 50).forEach(k => {
      const r = o[k];
      if (!ID.test(k) || !r || typeof r !== 'object') return;
      const v = {};
      Object.keys(MARKS).forEach(f => { if (MARKS[f].includes(r[f])) v[f] = r[f]; });
      if (Object.keys(v).length) m[k] = v;
    });
    return m;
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
      hold: !old && o.hold === true,
      admin: o.admin === true,
      trials: Number.isInteger(o.trials) && o.trials >= 0 ? o.trials : 0,
      log: old ? cleanLog(null) : cleanLog(o.log),
      marks: old ? cleanMarks(null) : cleanMarks(o.marks)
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
  /* 끝낸 재판을 다시 하기까지 남은 시간(밀리초). 시계를 되돌려도 5분을 넘지 않는다. 관리자 계정은 기다리지 않는다. */
  function cooldown(id, now = Date.now()) {
    if (P.admin) return 0;
    const r = record(id);
    return r && r.at ? Math.max(0, Math.min(COOL, r.at + COOL - now)) : 0;
  }
  function divPassed(court, div) {
    for (let no = 1; no <= SLOTS; no++) { const c = caseAt(court, div, no), r = c && record(c.id); if (!r || !r.pass) return false; }
    return true;
  }

  /* 로비에 그릴 재판부 세 개(3부, 2부, 1부 순서).
     재판부의 상태: now 지금, past 지난 시절, locked 잠김, admin 관리자 계정이라 열린 위 재판부.
     재판의 상태: open 열림, done 끝냄(pass 로 통과 여부), locked 잠김, soon 준비 중. cool 은 다시 하기까지 남은 시간.
     관리자 계정에서는 통과 잠금이 없다. */
  function board() {
    const now = Date.now();
    return DIVS.slice().reverse().map(div => {
      const state = div === P.div ? 'now' : div > P.div ? 'past' : P.admin ? 'admin' : 'locked';
      const slots = [];
      let open = true;
      for (let no = 1; no <= SLOTS; no++) {
        const c = caseAt(P.court, div, no), rec = c ? record(c.id) : null;
        let status;
        if (state === 'locked') status = 'locked';
        else if (state !== 'now') status = c ? (rec ? 'done' : 'open') : 'soon';
        else {
          status = rec ? 'done' : !open ? 'locked' : !c ? 'soon' : 'open';
          if (!(rec && rec.pass) && !P.admin) open = false;
        }
        slots.push({ no, case: c, rec, status, pass: !!(rec && rec.pass), cool: c ? cooldown(c.id, now) : 0 });
      }
      const done = slots.filter(s => s.rec).length, passed = slots.filter(s => s.pass).length;
      return { div, post: post(P.court, div), state, slots, done, passed, complete: passed === SLOTS };
    });
  }

  /* 지금 재판부의 진행: 통과한 수와 다음에 할 재판(retry: 보통 클리어 이상으로 다시 끝내야 하는 재판) */
  function progress() {
    const b = board().find(x => x.state === 'now');
    const next = b.slots.find(s => !s.pass && s.status !== 'locked') || null;
    return { post: b.post, done: b.done, passed: b.passed, total: SLOTS, complete: b.complete, hold: P.hold,
      next: next ? { no: next.no, case: next.case, retry: !!next.rec } : null };
  }

  /* 로비의 승진 안내: 다음 자리와 오르는 봉급, 승진까지 통과할 재판 수, 승진 단계 */
  function outlook() {
    const now = post(), i = idx(P.court), pr = progress();
    const up = P.div > 1 ? post(P.court, P.div - 1) : i > 0 ? post(COURTS[i - 1].id, 3) : null;
    const left = up ? (pr.complete ? 1 : SLOTS - pr.passed) + (P.hold ? 1 : 0) : 0;
    const ladder = DIVS.slice().reverse().map(d => {
      const p = post(P.court, d);
      return { label: p.short, pay: p.pay, state: d === P.div ? 'now' : d > P.div ? 'done' : 'next' };
    });
    if (i > 0) ladder.push({ label: courtShort(COURTS[i - 1]), pay: pay(COURTS[i - 1].id, 3), state: 'court' });
    return { now, up, kind: !up ? 'top' : P.div > 1 ? 'promote' : 'transfer', raise: up ? up.pay - now.pay : 0, left, done: pr.done, passed: pr.passed, total: SLOTS, complete: pr.complete, hold: P.hold, ladder };
  }

  function setName(name) {
    const v = cleanName(name);
    if (!v) return false;
    P.name = v;
    save();
    return true;
  }

  /* 관리자 계정을 켜고 끈다 */
  function setAdmin(on) {
    P.admin = !!on;
    save();
    return P.admin;
  }

  /* 초기화: 이름, 법원과 재판부, 재산, 명성, 재판 기록, 약속, 관리자 계정을 모두 지우고 처음 온 사람으로 되돌린다 */
  function wipe() {
    P = clean(null);
    undo = null;
    try { localStorage.removeItem(KEY); } catch (e) { /* 무시 */ }
  }

  function today() {
    const d = new Date();
    return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
  }

  /* ---------- 끝내기 전의 약속 ---------- */
  function mark(caseId, field, value) {
    if (!ID.test(String(caseId)) || !MARKS[field]) return;
    const m = Object.assign({}, P.marks[caseId]);
    if (MARKS[field].includes(value)) m[field] = value; else delete m[field];
    if (Object.keys(m).length) P.marks[caseId] = m; else delete P.marks[caseId];
    save();
  }
  const marks = caseId => Object.assign({}, P.marks[caseId]);

  /* 판결 한 번 = 한 달. 봉급을 받고, 판결 결과에 따라 보상·징계·명성이 바뀌고, 재판 순서에 따라 인사가 난다.
     ending은 RULES의 키(e1~e5).
     opts.extra = { label, amount }: 판결 밖에서 들어온 돈(만원)
     opts.costs = [{ label, amount }]: 판결 밖에서 나간 돈(만원)
     opts.fame: 명성을 RULES 대신 이 값으로(예: 청탁이 드러난 중징계는 worst)
     opts.revisable: 결과를 한 번 고칠 수 있게 직전 상태를 기억한다(revise). 기억은 이 화면에만 있고 저장되지 않는다. */
  let undo = null;
  function apply(caseId, ending, opts) {
    if (!RULES[ending]) ending = 'e2';
    const R = RULES[ending], o = opts && typeof opts === 'object' ? opts : {};
    const ex = o.extra && Number.isFinite(o.extra.amount) ? { label: String(o.extra.label || '기타 수입'), amount: Math.round(o.extra.amount) } : null;
    const costs = (Array.isArray(o.costs) ? o.costs : [])
      .filter(x => x && Number.isFinite(x.amount) && x.amount > 0)
      .map(x => ({ label: String(x.label || '기타 지출'), amount: Math.round(x.amount) }));
    undo = o.revisable ? { caseId: String(caseId), P: JSON.stringify(P) } : null;
    const c = cases().find(x => x && x.id === caseId), s = c && c.slot;
    const from = post(), assets0 = P.assets, fame0 = P.fame, i = idx(P.court), hold0 = P.hold;
    const inNow = !!s && s.court === P.court && s.div === P.div;
    const old = record(caseId);

    /* 이 재판을 끝낸 기록: 마지막 결과, 가장 좋았던 결과, 횟수, 끝낸 시각, 통과 여부 */
    if (ID.test(String(caseId))) {
      const best = old && BEST.indexOf(old.best) <= BEST.indexOf(ending) ? old.best : ending;
      P.log[caseId] = { last: ending, best, n: (old ? old.n : 0) + 1, at: Date.now(), pass: !!(old && old.pass) || !!R.pass };
      delete P.marks[caseId];
    }

    /* 돈 */
    const paid = from.pay;
    const bonus = R.bonus ? R.bonus.amount : 0;
    const extra = ex ? ex.amount : 0;
    const cost = R.fine ? R.fine.amount : 0, costLabel = R.fine ? R.fine.label : '';
    const spent = costs.reduce((a, x) => a + x.amount, 0);
    P.assets = Math.max(0, P.assets + paid + bonus + extra - cost - spent);

    /* 명성: 이번 판결로 정해진다 */
    P.fame = o.fame && FAME[o.fame] ? o.fame : R.fame;

    /* 인사.
       move: stay 그대로, promote 승진, transfer 위 법원으로 발령,
             demote 아래 재판부로 강등, down 아래 법원으로 좌천, hold 승진대상자 제외
       note: held 승진대상자 제외로 이번 승진 심사에서 빠짐, top 더 오를 자리가 없음, deal 청탁으로 승진 */
    let move = 'stay', note = '';
    const up = () => {
      if (P.div > 1) { P.div -= 1; move = 'promote'; }
      else if (i > 0) { P.court = COURTS[i - 1].id; P.div = 3; move = 'transfer'; }
      else note = 'top';
    };
    if (R.heavy) {
      if (P.div < 3) { P.div += 1; move = 'demote'; }
      else if (i < FLOOR) { P.court = COURTS[i + 1].id; P.div = 1; move = 'down'; }
      else { P.hold = true; move = 'hold'; }
    } else if (R.promo && inNow) {
      P.hold = false;
      up();
      if (!note) note = 'deal';
    } else if (inNow && R.pass && divPassed(P.court, P.div)) {
      if (P.hold) { P.hold = false; note = 'held'; }
      else up();
    }
    P.trials += 1;
    save();

    return {
      caseId, ending, clear: R.clear, grade: R.grade, heavy: !!R.heavy, pass: !!R.pass, passed0: !!(old && old.pass), move, note, inNow, replay: !!old,
      from, to: post(), paid, bonus, bonusLabel: R.bonus ? R.bonus.label : '', extra, extraLabel: ex ? ex.label : '',
      cost, costLabel, costs, assets0, assets: P.assets, fame0, fame: P.fame, hold0, hold: P.hold, date: today(), trial: P.trials
    };
  }

  /* revisable 로 반영한 직전 결과를 되돌리고 다른 결과로 다시 반영한다(감찰에 걸린 뒤 뒷돈을 건넨 경우).
     고칠 수 있는 결과가 없으면 null */
  function revise(caseId, ending, opts) {
    if (!undo || undo.caseId !== String(caseId)) return null;
    let back = null;
    try { back = clean(JSON.parse(undo.P)); } catch (e) { back = null; }
    undo = null;
    if (!back) return null;
    P = back;
    return apply(caseId, ending, Object.assign({}, opts, { revisable: false }));
  }

  return {
    COURTS, DIVS, SLOTS, COOL, START, RULES, ENDINGS, FAME, FAME_NONE, NAME_MAX,
    won, clock, cleanName, post, nextCourt, setName, setAdmin, wipe, apply, revise, board, progress, outlook, describe, fameLabel,
    cooldown, mark, marks, played: id => !!record(id),
    profile: () => Object.assign({}, P, { log: Object.assign({}, P.log), marks: Object.assign({}, P.marks) }),
    payRange: id => [pay(id, 3), pay(id, 1)]
  };
})();
