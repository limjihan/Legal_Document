/*
 * 판사의 경력: 법원 서열, 재판부(형사재판3부 → 2부 → 1부), 봉급과 재산.
 * 이름과 경력은 이 브라우저의 localStorage("ld-profile")에 저장된다.
 * 서열과 봉급은 게임을 위해 정한 값이며, 실제 법원 조직이나 법관 보수와는 다르다.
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
  const START = { court: 'seoul-north', div: 3, assets: 10000 };
  const MOVING_COST = 300;                  // 좌천될 때 드는 이사 비용(만원)
  const NAME_MAX = 12;
  const KEY = 'ld-profile';

  /* 만원 단위 금액을 "1억 840만원"처럼 쓴다 */
  function won(m) {
    const n = Math.round(Number(m) || 0), a = Math.abs(n);
    if (!a) return '0원';
    const eok = Math.floor(a / 10000), man = a % 10000;
    return (n < 0 ? '−' : '') + (eok ? `${eok}억` : '') + (eok && man ? ' ' : '') + (man ? `${man.toLocaleString('ko-KR')}만` : '') + '원';
  }

  /* 판결 결과(엔딩)별 인사: 게임설명 표와 인사 발령에 같이 쓴다 */
  const RULES = [
    { ending: 'e1', result: '훌륭한 판결', hr: '승진', detail: '한 단계 위로 올라갑니다. 1부에서는 한 단계 위 법원의 3부로 영전합니다.', money: '이번 달 봉급을 받습니다.' },
    { ending: 'e2', result: '적당한 판단', hr: '유임', detail: '지금 자리를 지킵니다.', money: '이번 달 봉급을 받습니다.' },
    { ending: 'e3', result: '좋지 않은 판결', hr: '좌천', detail: '한 단계 아래 법원으로 옮깁니다.', money: `봉급을 받지만 이사 비용 ${won(MOVING_COST)}이 듭니다.` },
    { ending: 'e4', result: '법을 왜곡한 판결', hr: '탄핵·파면', detail: '판사직을 잃고 처음 자리에서 다시 시작합니다.', money: '봉급 없이 재산의 절반을 잃습니다.' }
  ];

  const idx = id => Math.max(0, COURTS.findIndex(c => c.id === id));
  const pay = (court, div) => COURTS[idx(court)].base + DIV_PAY[div];

  function cleanName(s) {
    const t = String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
    return Array.from(t).slice(0, NAME_MAX).join('').trim();
  }

  function clean(d) {
    const o = d && typeof d === 'object' ? d : {};
    return {
      name: cleanName(o.name),
      court: COURTS.some(c => c.id === o.court) ? o.court : START.court,
      div: DIVS.includes(o.div) ? o.div : START.div,
      assets: Number.isFinite(o.assets) && o.assets >= 0 ? Math.round(o.assets) : START.assets,
      trials: Number.isInteger(o.trials) && o.trials >= 0 ? o.trials : 0
    };
  }

  let P = clean(null);
  try { P = clean(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { /* 저장소를 쓸 수 없는 환경: 이번 방문 동안만 기억한다 */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* 무시 */ } };

  /* 자리 하나의 이름과 봉급 */
  function post(court = P.court, div = P.div) {
    const c = COURTS[idx(court)], unit = c.unit ? c.unit(div) : `형사재판${div}부`, rank = c.rank || '부장판사';
    return { courtId: c.id, court: c.name, div, unit, rank, title: `${unit} ${rank}`, full: `${c.name} ${unit} ${rank}`, pay: pay(c.id, div), tier: idx(c.id) + 1 };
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

  /* 선고 한 번 = 한 달. 봉급을 받고 판결 결과에 따라 인사가 난다. */
  function apply(ending) {
    const from = post(), assets0 = P.assets, i = idx(P.court);
    let move = 'stay', paid = from.pay, cost = 0, costLabel = '', note = '';
    if (ending === 'e1') {
      if (P.div > 1) { P.div -= 1; move = 'promote'; }
      else if (i > 0) { P.court = COURTS[i - 1].id; P.div = 3; move = 'transfer'; }
      else note = '더 오를 자리가 없습니다.';
    } else if (ending === 'e3') {
      if (i < COURTS.length - 1) { P.court = COURTS[i + 1].id; move = 'demote'; cost = MOVING_COST; costLabel = '이사 비용'; }
      else note = '더 내려갈 법원이 없습니다.';
    } else if (ending === 'e4') {
      move = 'fired';
      paid = 0;
      cost = Math.floor(P.assets / 2);
      costLabel = '소송 비용(재산의 절반)';
      P.court = START.court;
      P.div = START.div;
    }
    P.assets = Math.max(0, P.assets + paid - cost);
    P.trials += 1;
    save();
    const label = { promote: '승진', transfer: '영전', stay: '유임', demote: '좌천', fired: '파면' }[move];
    return { ending, move, label, note, from, to: post(), paid, cost, costLabel, assets0, assets: P.assets, date: today(), trial: P.trials };
  }

  return {
    COURTS, DIVS, START, RULES, MOVING_COST, NAME_MAX,
    won, cleanName, post, setName, apply,
    profile: () => Object.assign({}, P),
    payRange: id => [pay(id, 3), pay(id, 1)]
  };
})();
