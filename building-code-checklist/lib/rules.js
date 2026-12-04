// 법규 검토 항목 규칙
// 각 항목은 { group 구분, item 항목, refs 근거 조문, ordinance 관련 조례, evaluate 판정 } 으로 이루어진다.
// - refs[].expect: 실행할 때 법령 API에서 받은 현행 원문에 이 문구가 있는지 자동 대조한다.
//   대조에 실패하면 화면에 "원문과 다를 수 있음"으로 표시된다.
// - 판정 문구는 AI가 조문을 요약한 것으로, 반드시 원문(화면의 "원문 보기")과 함께 검토해야 한다.
import { ZONES } from './zones.js';

// ───────── 법령명 (국가법령정보센터 정식 명칭) ─────────
export const L = {
  국계법: '국토의 계획 및 이용에 관한 법률',
  국계령: '국토의 계획 및 이용에 관한 법률 시행령',
  건축법: '건축법',
  건축령: '건축법 시행령',
  피난규칙: '건축물의 피난ㆍ방화구조 등의 기준에 관한 규칙',
  설비규칙: '건축물의 설비기준 등에 관한 규칙',
  주차법: '주차장법',
  주차령: '주차장법 시행령',
  주차규칙: '주차장법 시행규칙',
  편의법: '장애인ㆍ노인ㆍ임산부 등의 편의증진 보장에 관한 법률',
  편의령: '장애인ㆍ노인ㆍ임산부 등의 편의증진 보장에 관한 법률 시행령',
  소방법: '소방시설 설치 및 관리에 관한 법률',
  소방령: '소방시설 설치 및 관리에 관한 법률 시행령',
  화재예방령: '화재의 예방 및 안전관리에 관한 법률 시행령',
  화재예방법: '화재의 예방 및 안전관리에 관한 법률',
  녹색법: '녹색건축물 조성 지원법',
  녹색령: '녹색건축물 조성 지원법 시행령',
  // 2026.9.18. 「재생에너지 개발ㆍ이용ㆍ보급 촉진법」으로 제명 변경 (옛 이름도 함께 검색)
  신재생법: ['재생에너지 개발ㆍ이용ㆍ보급 촉진법', '신에너지 및 재생에너지 개발ㆍ이용ㆍ보급 촉진법'],
  신재생령: ['재생에너지 개발ㆍ이용ㆍ보급 촉진법 시행령', '신에너지 및 재생에너지 개발ㆍ이용ㆍ보급 촉진법 시행령'],
  친환경차법: '환경친화적 자동차의 개발 및 보급 촉진에 관한 법률',
  친환경차령: '환경친화적 자동차의 개발 및 보급 촉진에 관한 법률 시행령',
  지하안전령: '지하안전관리에 관한 특별법 시행령',
  개발제한령: '개발제한구역의 지정 및 관리에 관한 특별조치법 시행령',
};

// ───────── 도우미 ─────────
const n = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const fmt = (v, d = 2) => (v == null ? '-' : Number(v).toLocaleString('ko-KR', { maximumFractionDigits: d }));
const is = (c, use, subs) => c.use === use && (!subs || subs.includes(c.sub));
const any = (c, list) => list.some(([u, s]) => is(c, u, s));
const need = (...vals) => vals.every((v) => v != null);
const R = (status, ...lines) => ({ status, lines: lines.flat().filter(Boolean) });
const COND = (...lines) => R('조건부', ...lines);

// 다중이용 건축물 (건축법 시행령 제2조제17호)
const BIG_USES = [['문화및집회시설', ['공연장', '집회장', '관람장', '전시장']], ['종교시설'], ['판매시설'], ['운수시설'], ['의료시설'], ['숙박시설', ['관광숙박시설']]];
export function isMultiUse(c) {
  if (c.floorsAbove != null && c.floorsAbove >= 16) return true;
  if (c.useArea != null && c.useArea >= 5000 && any(c, BIG_USES)) return true;
  return false;
}
// 준다중이용 건축물 (건축법 시행령 제2조제17호의2)
const SEMI_USES = [...BIG_USES, ['교육연구시설'], ['노유자시설'], ['운동시설'], ['위락시설'], ['관광휴게시설'], ['장례시설']];
export function isSemiMultiUse(c) {
  return !isMultiUse(c) && c.useArea != null && c.useArea >= 1000 && any(c, SEMI_USES);
}

// 입력값 정리
export function makeContext(input = {}, site = {}) {
  const c = {
    use: input.use || '',
    sub: input.sub || '',
    gfa: n(input.gfa),
    floorsAbove: n(input.floorsAbove),
    floorsBelow: n(input.floorsBelow) ?? 0,
    maxFloorArea: n(input.maxFloorArea),
    assemblyArea: n(input.assemblyArea),
    seats: n(input.seats),
    height: n(input.height),
    households: n(input.households),
    excavation: n(input.excavation),
    fireproof: input.fireproof !== false && input.fireproof !== 'false',
    isPublic: input.isPublic === true || input.isPublic === 'true',
    site,
    siteArea: n(input.siteArea) ?? n(site.area),
    zone: input.zone || site.zone || null,
    districts: site.districts || [],
  };
  c.useArea = n(input.useArea) ?? c.gfa;
  c.zoneInfo = c.zone ? ZONES[c.zone] : null;
  return c;
}

// ───────── 항목 ─────────
export const RULES = [
  // ── 대지 · 용도지역 ──
  {
    id: 'zone-use', group: '용도지역', item: '용도지역 안에서의 건축 가능 여부',
    refs: (c) => [
      { law: L.국계법, ref: '제76조' },
      { law: L.국계령, ref: '제71조' },
      ...(c.zoneInfo ? [{ law: L.국계령, ref: `별표 ${c.zoneInfo.table}`, expect: [c.zone] }] : []),
    ],
    ordinance: { kinds: ['도시계획 조례'], title: /건축할 수 있는 건축물|건축제한|용도지역 안에서의 건축/ },
    evaluate: (c) => {
      if (!c.zone) return R('확인필요', '용도지역을 찾지 못했습니다. 토지이음(eum.go.kr)에서 확인하세요.');
      return R('확인필요',
        `${c.zone}: 국토계획법 시행령 별표 ${c.zoneInfo.table}에서 '${c.use}${c.sub ? ' (' + c.sub + ')' : ''}' 허용 여부 확인`,
        '별표의 "도시·군계획조례가 정하는 바에 따라 건축할 수 있는 건축물"이면 도시계획조례 확인',
        c.districts.length ? `함께 지정된 지역·지구·구역: ${c.districts.join(', ')} (각 지구·구역의 행위제한 별도 확인)` : '');
    },
  },
  {
    id: 'districts', group: '용도지역', item: '용도지구·용도구역 및 기타 규제',
    refs: (c) => [
      { law: L.국계법, ref: '제76조' },
      ...(c.districts.some((d) => /개발제한구역/.test(d)) ? [{ law: L.개발제한령, ref: '별표 2' }] : []),
    ],
    evaluate: (c) => {
      if (!c.districts.length) return R('해당없음', '토지이용계획에서 추가 지구·구역이 조회되지 않았습니다 (토지이음에서 재확인 권장).');
      const notes = [];
      for (const d of c.districts) {
        if (/개발제한구역/.test(d)) notes.push('개발제한구역: 개발제한구역법에 따른 행위허가 대상. 건폐율·용적률·층수는 같은 법 시행령 별표 2 기준 확인');
        else if (/지구단위계획/.test(d)) notes.push('지구단위계획구역: 지구단위계획 결정도서(건폐율·용적률·높이·용도·건축선 등)가 우선 적용');
        else if (/방화지구/.test(d)) notes.push('방화지구: 건축법 제51조에 따라 주요구조부·외벽 내화구조 등');
        else if (/고도지구/.test(d)) notes.push('고도지구: 도시·군관리계획으로 정한 최고 높이 확인');
        else if (/경관지구/.test(d)) notes.push('경관지구: 도시계획조례의 건축 제한(높이·규모·형태) 확인');
        else if (/가로구역별 최고높이/.test(d)) notes.push('가로구역별 최고높이 제한지역: 지정·공고된 최고높이 확인 (건축법 제60조)');
        else if (/^건축선$/.test(d)) notes.push('건축선 지정: 지정 건축선 위치 확인 (건축법 제46조)');
        else if (/역사문화환경보존지역|문화유산/.test(d)) notes.push(`${d}: 문화유산 관련 법령의 현상변경 허가 기준 확인`);
        else if (/경관관리/.test(d)) notes.push(`${d}: 경관 조례·경관계획 심의 대상 여부 확인`);
        else if (/(가축사육제한|비행안전|문화|군사|상대보호|절대보호|교육환경|하천|수도|소하천|도로구역|접도구역)/.test(d)) notes.push(`${d}: 개별 법령의 행위제한 확인`);
      }
      return R('확인필요', `조회된 지역·지구·구역: ${c.districts.join(', ')}`, notes);
    },
  },
  {
    id: 'bcr', group: '건폐율 / 용적률', item: '건축물의 건폐율',
    refs: (c) => [
      { law: L.국계법, ref: '제77조' },
      { law: L.국계령, ref: '제84조', expect: c.zoneInfo ? [new RegExp(`${c.zone}[^0-9]{0,15}${c.zoneInfo.bcr}퍼센트`)] : [] },
      { law: L.건축법, ref: '제55조' },
    ],
    ordinance: { kinds: ['도시계획 조례'], title: /건폐율/ },
    evaluate: (c) => {
      if (!c.zoneInfo) return R('확인필요', '용도지역 확인 후 판단');
      const lim = c.zoneInfo.bcr;
      return R('해당',
        `${c.zone} 법정 상한 ${lim}% (시행령 제84조). 실제 적용값은 도시계획조례 확인`,
        c.siteArea ? `대지면적 ${fmt(c.siteArea)}㎡ × ${lim}% = ${fmt(c.siteArea * lim / 100)}㎡ 이하 (시행령 상한 기준)` : '대지면적 확인 필요',
        c.districts.some((d) => /개발제한구역|지구단위/.test(d)) ? '개발제한구역 또는 지구단위계획구역은 별도 기준 우선' : '');
    },
  },
  {
    id: 'far', group: '건폐율 / 용적률', item: '건축물의 용적률',
    refs: (c) => [
      { law: L.국계법, ref: '제78조' },
      { law: L.국계령, ref: '제85조', expect: c.zoneInfo ? [new RegExp(`${c.zone}\\s*:?\\s*${c.zoneInfo.far[0]}퍼센트 이상 ${c.zoneInfo.far[1]}퍼센트 이하`)] : [] },
      { law: L.건축법, ref: '제56조' },
    ],
    ordinance: { kinds: ['도시계획 조례'], title: /용적률/ },
    evaluate: (c) => {
      if (!c.zoneInfo) return R('확인필요', '용도지역 확인 후 판단');
      const [lo, hi] = c.zoneInfo.far;
      return R('해당',
        `${c.zone} 시행령 범위 ${lo}~${hi}% (제85조). 실제 적용값은 도시계획조례 확인`,
        c.siteArea ? `대지면적 ${fmt(c.siteArea)}㎡ × ${hi}% = ${fmt(c.siteArea * hi / 100)}㎡ 이하 (지상층 연면적, 시행령 상한 기준)` : '',
        '용적률 산정 시 지하층, 지상 부속 주차장, 피난안전구역 등은 연면적에서 제외 (건축법 시행령 제119조제1항제4호)');
    },
  },
  {
    id: 'height', group: '높이제한', item: '건축물의 높이 제한 (가로구역·층수)',
    refs: [{ law: L.건축법, ref: '제60조' }, { law: L.건축령, ref: '제82조' }],
    ordinance: { kinds: ['건축 조례'], title: /높이/ },
    evaluate: (c) => R('확인필요',
      '가로구역별 최고높이가 지정·공고된 지역인지 확인 (건축법 제60조, 조례)',
      c.zone === '제1종일반주거지역' ? '제1종일반주거지역: 시행령 별표 4에 따른 층수 제한(4층 이하 등) 확인' : '',
      c.districts.some((d) => /가로구역별 최고높이/.test(d)) ? '→ 대지가 가로구역별 최고높이 제한지역에 포함됨: 지정 높이 확인 필수' : '',
      c.districts.some((d) => /고도지구|경관지구|비행안전|대공방어/.test(d)) ? '고도지구·경관지구·비행안전구역·대공방어협조구역 높이 제한 확인' : ''),
  },
  {
    id: 'sunlight', group: '높이제한', item: '일조 등의 확보를 위한 건축물의 높이제한',
    refs: [{ law: L.건축법, ref: '제61조' }, { law: L.건축령, ref: '제86조', expect: ['정북', '10미터'] }],
    ordinance: { kinds: ['건축 조례'], title: /일조/ },
    evaluate: (c) => {
      if (!c.zoneInfo) return R('확인필요', '용도지역 확인 후 판단');
      if (c.zoneInfo.exclusiveOrGeneralRes) {
        return R('해당', `${c.zone}: 정북방향 인접대지경계선으로부터`,
          '높이 10m 이하 부분: 1.5m 이상 이격', '높이 10m 초과 부분: 해당 부분 높이의 1/2 이상 이격',
          is(c, '공동주택') ? '공동주택은 채광창 방향 이격거리 기준(시행령 제86조제3항) 추가 확인' : '');
      }
      return R('해당없음', `${c.zone}: 전용·일반주거지역이 아님 (정북일조 기준 미적용)`,
        is(c, '공동주택') ? '단, 공동주택은 상업지역 외 인동간격 기준 확인(시행령 제86조제3항)' : '');
    },
  },
  {
    id: 'road', group: '대지', item: '대지와 도로의 관계 / 건축선',
    refs: [{ law: L.건축법, ref: '제44조' }, { law: L.건축령, ref: '제28조', expect: ['6미터', '4미터'] }, { law: L.건축법, ref: '제46조' }],
    evaluate: (c) => {
      const big = c.gfa != null && (c.gfa >= (is(c, '공장') ? 3000 : 2000));
      return R(c.gfa == null ? '조건부' : '해당',
        '대지는 2m 이상 도로에 접해야 함 (건축법 제44조)',
        big ? `연면적 ${fmt(c.gfa)}㎡ → 너비 6m 이상 도로에 4m 이상 접해야 함 (시행령 제28조제2항, 연면적 2천㎡(공장 3천㎡) 이상)` : '연면적 2천㎡(공장 3천㎡) 이상이면 너비 6m 이상 도로에 4m 이상 접해야 함',
        '소요너비 4m 미만 도로는 도로 중심선에서 2m 후퇴한 선이 건축선 (건축법 제46조)',
        c.site.roadSide ? `토지특성 도로접면: ${c.site.roadSide}` : '');
    },
  },
  {
    id: 'setback', group: '대지안의 공지', item: '건축선 및 인접대지경계선으로부터 이격거리',
    refs: [{ law: L.건축법, ref: '제58조' }, { law: L.건축령, ref: '제80조의2' }, { law: L.건축령, ref: '별표 2' }],
    ordinance: { kinds: ['건축 조례'], title: /대지\s*안의\s*공지|대지안의 공지/ },
    evaluate: () => R('확인필요', '시행령 별표 2의 대상 용도·규모 범위에서 조례로 정한 이격거리 적용', '조례 원문(별표 포함)에서 용도·규모별 거리 확인'),
  },
  {
    id: 'landscape', group: '대지안의 공지', item: '대지의 조경',
    refs: [{ law: L.건축법, ref: '제42조' }, { law: L.건축령, ref: '제27조', expect: ['녹지지역'] }],
    ordinance: { kinds: ['건축 조례'], title: /조경/ },
    evaluate: (c) => {
      if (c.siteArea != null && c.siteArea < 200) return R('해당없음', `대지면적 ${fmt(c.siteArea)}㎡ < 200㎡ (건축법 제42조제1항)`);
      const lines = ['면적 200㎡ 이상 대지: 조례 기준에 따른 조경면적 확보'];
      if (c.zoneInfo?.group === '녹지') return R('조건부', `${c.zone}: 녹지지역 건축물은 조경 조치 예외 (시행령 제27조제1항제1호)`, '단 다른 법령(개발제한구역 형질변경 등)에 따른 조경 의무 별도 확인');
      if (['관리', '농림', '자연환경보전'].includes(c.zoneInfo?.group)) lines.push(`${c.zone}: 지구단위계획구역이 아니면 예외 대상 해당 여부 확인 (시행령 제27조제1항)`);
      return R('해당', lines, '조례의 연면적별 조경 비율 확인', '옥상조경은 면적의 2/3를 조경면적으로 산정, 전체 조경면적의 50% 한도 (시행령 제27조제3항)');
    },
  },
  {
    id: 'open-space', group: '대지안의 공지', item: '공개공지',
    refs: [{ law: L.건축법, ref: '제43조' }, { law: L.건축령, ref: '제27조의2', expect: ['5천제곱미터'] }],
    ordinance: { kinds: ['건축 조례'], title: /공개\s*공지/ },
    evaluate: (c) => {
      const zoneOk = c.zoneInfo && (c.zoneInfo.generalRes || ['준주거지역', '준공업지역'].includes(c.zone) || c.zoneInfo.group === '상업');
      const useOk = any(c, [['문화및집회시설'], ['종교시설'], ['판매시설'], ['운수시설'], ['업무시설'], ['숙박시설']]);
      if (c.zoneInfo && !zoneOk) return R('해당없음', `${c.zone}: 공개공지 대상 지역(일반주거·준주거·상업·준공업지역) 아님`);
      if (!useOk) return R('확인필요', '시행령 대상 용도 아님. 다중이용 건축물 등 조례로 정한 대상인지 확인');
      if (c.useArea == null) return COND('해당 용도 바닥면적 합계 5천㎡ 이상이면 대상');
      if (c.useArea >= 5000) return R('해당', `해당 용도 바닥면적 ${fmt(c.useArea)}㎡ ≥ 5천㎡`, c.siteArea ? `대지면적의 10% 이하 범위에서 조례 비율 (최대 ${fmt(c.siteArea * 0.1)}㎡)` : '대지면적의 10% 이하 범위에서 조례 비율');
      return R('해당없음', `해당 용도 바닥면적 ${fmt(c.useArea)}㎡ < 5천㎡ (조례로 대상을 넓힌 경우 확인)`);
    },
  },

  // ── 피난 ──
  {
    id: 'direct-stair', group: '피난', item: '직통계단의 설치',
    refs: [{ law: L.건축법, ref: '제49조' }, { law: L.건축령, ref: '제34조', expect: ['30미터', '50미터'] }],
    evaluate: (c) => {
      const dist = c.fireproof ? '50m (주요구조부 내화구조·불연재료, 16층 이상 공동주택의 16층 이상 층은 40m)' : '30m';
      const lines = [`거실 각 부분에서 직통계단까지 보행거리 ${dist} 이하`];
      let th = null; let label = '';
      if (any(c, [['제2종근린생활시설', ['공연장', '종교집회장']], ['문화및집회시설', ['공연장', '집회장', '관람장']], ['종교시설'], ['위락시설', ['주점영업']], ['장례시설']])) { th = 200; label = '그 층 관람실·집회실 바닥면적 합계'; }
      else if (any(c, [['단독주택', ['다중주택', '다가구주택']], ['제2종근린생활시설', ['학원']], ['판매시설'], ['운수시설'], ['의료시설'], ['교육연구시설', ['학원']], ['노유자시설', ['아동 관련 시설', '노인복지시설']], ['수련시설', ['유스호스텔']], ['숙박시설']])) { th = 200; label = '그 층 거실 바닥면적 합계'; }
      else if (any(c, [['공동주택'], ['업무시설', ['오피스텔']]])) { th = 300; label = '그 층 거실 바닥면적 합계'; }
      else { th = 400; label = '3층 이상 층의 거실 바닥면적 합계'; }
      lines.push(`2개소 이상 설치 대상: ${label} ${th}㎡ 이상 (시행령 제34조제2항)`, '지하층 거실 바닥면적 합계 200㎡ 이상인 층도 2개소 이상');
      const area = label.includes('관람실') ? c.assemblyArea : c.maxFloorArea;
      if (area != null) lines.push(area >= th ? `→ 입력값 ${fmt(area)}㎡: 2개소 이상 설치` : `→ 입력값 ${fmt(area)}㎡: 2개소 의무 없음`);
      return R('해당', lines);
    },
  },
  {
    id: 'site-path', group: '피난', item: '대지 안의 피난 및 소화에 필요한 통로',
    refs: [{ law: L.건축령, ref: '제41조', expect: ['0.9미터', '3미터', '1.5미터'] }, { law: L.건축령, ref: '제2조' }],
    evaluate: (c) => {
      let w = '1.5m';
      if (is(c, '단독주택')) w = '0.9m';
      else if (any(c, [['문화및집회시설'], ['종교시설'], ['의료시설'], ['위락시설'], ['장례시설']])) w = c.useArea == null ? '3m (바닥면적 합계 500㎡ 이상) 또는 1.5m' : (c.useArea >= 500 ? '3m' : '1.5m');
      const fire = isMultiUse(c) || isSemiMultiUse(c) || (c.floorsAbove != null && c.floorsAbove >= 11);
      return R('해당', `주된 출구·피난계단에서 도로·공지까지 통로 유효너비 ${w} 이상`,
        fire ? '다중이용·준다중이용 또는 11층 이상 → 소방자동차 접근 가능 통로 설치 (시행령 제41조제2항)' : '소방자동차 접근 통로: 다중이용·준다중이용·11층 이상 건축물일 때 대상',
        isMultiUse(c) ? '※ 입력값 기준 다중이용 건축물' : isSemiMultiUse(c) ? '※ 입력값 기준 준다중이용 건축물' : '');
    },
  },
  {
    id: 'corridor', group: '피난', item: '복도의 너비',
    refs: [{ law: L.건축령, ref: '제48조' }, { law: L.피난규칙, ref: '제15조의2', expect: ['1.5미터', '1.8미터', '2.4미터'] }],
    evaluate: (c) => {
      const lines = [];
      if (any(c, [['문화및집회시설', ['공연장', '집회장', '관람장', '전시장']], ['종교시설'], ['노유자시설', ['아동 관련 시설', '노인복지시설']], ['수련시설', ['생활권 수련시설']], ['위락시설'], ['장례시설']])) {
        lines.push('관람실·집회실에 접하는 복도: 해당 층 해당 용도 바닥면적 500㎡ 미만 1.5m / 500~1,000㎡ 1.8m / 1,000㎡ 이상 2.4m 이상');
        if (is(c, '문화및집회시설', ['공연장'])) lines.push('공연장 개별 관람실(300㎡ 이상) 바깥쪽 양쪽·뒤쪽에 복도 설치 (제15조의2제3항)');
      }
      if (is(c, '교육연구시설', ['학교'])) lines.push('유치원·초·중·고: 양옆 거실 2.4m, 기타 1.8m 이상');
      else if (any(c, [['공동주택'], ['업무시설', ['오피스텔']]])) lines.push('공동주택·오피스텔: 양옆 거실 1.8m, 기타 1.2m 이상');
      else lines.push(`해당 층 거실 바닥면적 합계 200㎡ 이상: 양옆 거실 ${is(c, '의료시설') ? '1.8m(의료시설)' : '1.5m'}, 기타 1.2m 이상`);
      return R('해당', lines);
    },
  },
  {
    id: 'evac-stair', group: '피난', item: '피난계단 / 특별피난계단',
    refs: [{ law: L.건축법, ref: '제49조' }, { law: L.건축령, ref: '제35조', expect: ['5층 이상', '11층'] }, { law: L.피난규칙, ref: '제9조' }],
    evaluate: (c) => {
      if (c.floorsAbove == null) return COND('5층 이상 또는 지하 2층 이하 층의 직통계단은 피난계단 또는 특별피난계단', '11층(공동주택 16층) 이상 또는 지하 3층 이하 층은 특별피난계단');
      const lines = [];
      const special = c.floorsAbove >= (is(c, '공동주택') ? 16 : 11) || c.floorsBelow >= 3;
      const evac = c.floorsAbove >= 5 || c.floorsBelow >= 2;
      if (special) lines.push(`특별피난계단 대상: ${is(c, '공동주택') ? '16' : '11'}층 이상 층 또는 지하 3층 이하 층 (바닥면적 400㎡ 미만 층 제외)`);
      if (evac) lines.push('5층 이상 또는 지하 2층 이하 층 직통계단: 피난계단 또는 특별피난계단 (5층 이상 층 바닥면적 합계 200㎡ 이하 등 예외 확인)');
      if (evac && is(c, '판매시설')) lines.push('판매시설: 직통계단 중 1개소 이상 특별피난계단 (제35조제3항)');
      if (c.floorsAbove >= 5 && any(c, [['문화및집회시설', ['전시장', '동·식물원']], ['판매시설'], ['운수시설'], ['운동시설'], ['위락시설'], ['관광휴게시설'], ['수련시설', ['생활권 수련시설']]])) lines.push('5층 이상 층 해당 용도 바닥면적 합계 2천㎡ 초과 시 2천㎡마다 피난계단 1개소 추가 (제35조제5항)');
      return lines.length ? R('해당', lines) : R('해당없음', `지상 ${c.floorsAbove}층 / 지하 ${c.floorsBelow}층`);
    },
  },
  {
    id: 'outdoor-stair', group: '피난', item: '옥외 피난계단',
    refs: [{ law: L.건축령, ref: '제36조', expect: ['3층 이상'] }],
    evaluate: (c) => {
      const perf = any(c, [['제2종근린생활시설', ['공연장']], ['문화및집회시설', ['공연장']], ['위락시설', ['주점영업']]]);
      const assem = is(c, '문화및집회시설', ['집회장']);
      if (!perf && !assem) return R('해당없음', '대상 용도(공연장·주점·집회장) 아님');
      if (c.floorsAbove != null && c.floorsAbove < 3) return R('해당없음', '3층 미만 건축물');
      const th = perf ? 300 : 1000;
      return COND(`3층 이상 층(피난층 제외)으로 그 층 거실 바닥면적 합계 ${th}㎡ 이상인 층 → 직통계단 외 옥외피난계단 별도 설치`,
        c.maxFloorArea != null ? `→ 입력값 ${fmt(c.maxFloorArea)}㎡: ${c.maxFloorArea >= th ? '설치 대상' : '대상 아님'}` : '');
    },
  },
  {
    id: 'auditorium-exit', group: '피난', item: '관람실 등으로부터의 출구',
    refs: [{ law: L.건축령, ref: '제38조' }, { law: L.피난규칙, ref: '제10조', expect: ['1.5미터', '0.6미터'] }],
    evaluate: (c) => {
      const tgt = any(c, [['제2종근린생활시설', ['공연장', '종교집회장']], ['문화및집회시설', ['공연장', '집회장', '관람장']], ['종교시설'], ['위락시설'], ['장례시설']]);
      if (!tgt) return R('해당없음', '대상 용도 아님');
      const lines = ['관람실·집회실에서 바깥쪽으로의 출구 문은 안여닫이 금지'];
      if (any(c, [['문화및집회시설', ['공연장']]])) {
        lines.push('개별 관람실 300㎡ 이상: 출구 2개소 이상, 각 유효너비 1.5m 이상');
        if (c.assemblyArea != null) lines.push(`출구 유효너비 합계 ≥ ${fmt(c.assemblyArea)}㎡ ÷ 100 × 0.6 = ${fmt(c.assemblyArea / 100 * 0.6)}m`);
        else lines.push('출구 유효너비 합계 ≥ 관람실 바닥면적 100㎡당 0.6m');
      }
      return R('해당', lines);
    },
  },
  {
    id: 'exterior-exit', group: '피난', item: '건축물 바깥쪽으로의 출구',
    refs: [{ law: L.건축령, ref: '제39조' }, { law: L.피난규칙, ref: '제11조' }],
    evaluate: (c) => {
      const tgt = any(c, [['제2종근린생활시설', ['공연장', '종교집회장', '인터넷컴퓨터게임시설제공업소']], ['문화및집회시설', ['공연장', '집회장', '관람장']], ['종교시설'], ['판매시설'], ['업무시설', ['공공업무시설']], ['위락시설'], ['교육연구시설', ['학교']], ['장례시설']]) || (is(c, '창고시설') && c.gfa >= 5000);
      if (!tgt) return R('확인필요', '시행령 제39조 대상 용도 아님. 승강기 설치 건축물이면 대상');
      const lines = ['피난층 계단 → 바깥쪽 출구 보행거리: 직통계단 보행거리 이하, 거실 → 출구는 그 2배 이하'];
      if (any(c, [['문화및집회시설'], ['종교시설'], ['장례시설'], ['위락시설']])) lines.push('바깥쪽 출구 문 안여닫이 금지');
      if (any(c, [['문화및집회시설', ['공연장', '집회장']]])) lines.push('관람실 바닥면적 합계 300㎡ 이상: 주된 출구 외 보조출구·비상구 2개소 이상');
      if (is(c, '판매시설')) lines.push('판매시설 피난층 출구 유효너비 합계 ≥ 최대층 해당 용도 바닥면적 100㎡당 0.6m');
      lines.push('출입문 유리는 안전유리 / 대상 건축물은 경사로 설치 여부 확인 (규칙 제11조제5항)');
      return R('해당', lines);
    },
  },
  {
    id: 'rooftop', group: '피난', item: '옥상광장 등의 설치',
    refs: [{ law: L.건축령, ref: '제40조', expect: ['1.2미터'] }],
    evaluate: (c) => {
      const lines = ['옥상광장·2층 이상 노대 주위 난간 높이 1.2m 이상'];
      const useHit = any(c, [['제2종근린생활시설', ['공연장', '종교집회장', '인터넷컴퓨터게임시설제공업소']], ['문화및집회시설', ['공연장', '집회장', '관람장']], ['종교시설'], ['판매시설'], ['위락시설', ['주점영업']], ['장례시설']]);
      if (useHit) {
        if (c.floorsAbove == null) lines.push('5층 이상 층이 해당 용도이면 피난용 옥상광장 설치 + 비상문자동개폐장치');
        else if (c.floorsAbove >= 5) lines.push('5층 이상 층이 해당 용도 → 피난용 옥상광장 설치 + 옥상 출입문 비상문자동개폐장치');
      }
      if (c.floorsAbove != null && c.floorsAbove >= 11) lines.push('11층 이상 층 바닥면적 합계 1만㎡ 이상이면 헬리포트 또는 구조공간 / 경사지붕 대피공간 (제40조제4항)');
      return R(lines.length > 1 ? '해당' : '해당(난간)', lines);
    },
  },
  {
    id: 'fire-comp', group: '방화', item: '방화구획',
    refs: [{ law: L.건축령, ref: '제46조', expect: ['1천 제곱미터'] }, { law: L.피난규칙, ref: '제14조', expect: ['3천제곱미터'] }],
    evaluate: (c) => {
      if (c.gfa != null && c.gfa <= 1000) return R('해당없음', `연면적 ${fmt(c.gfa)}㎡ ≤ 1천㎡`);
      return R(c.gfa == null ? '조건부' : '해당', '주요구조부 내화구조·불연재료 + 연면적 1천㎡ 초과 시',
        '10층 이하 층: 바닥면적 1천㎡(스프링클러 등 설치 시 3천㎡) 이내마다', '매 층마다 (지하 1층 → 지상 직접 연결 경사로 제외)',
        c.floorsAbove >= 11 ? '11층 이상 층: 200㎡(스프링클러 600㎡) 이내, 내장 불연재료면 500㎡(1,500㎡) 이내' : '',
        '방화구획용 방화문은 60+ 또는 60분 방화문, 상시 닫힘 또는 연기·불꽃 감지 자동 닫힘');
    },
  },
  {
    id: 'ceiling', group: '방화', item: '거실의 반자 높이',
    refs: [{ law: L.건축령, ref: '제50조' }, { law: L.피난규칙, ref: '제16조', expect: ['2.1미터', '4미터'] }],
    evaluate: (c) => {
      if (any(c, [['공장'], ['창고시설'], ['위험물저장및처리시설'], ['동물및식물관련시설'], ['자원순환관련시설'], ['묘지관련시설']])) return R('해당없음', '시행령 제50조 제외 용도');
      const lines = ['거실 반자 높이 2.1m 이상'];
      if (any(c, [['문화및집회시설', ['공연장', '집회장', '관람장']], ['종교시설'], ['장례시설'], ['위락시설']])) lines.push('관람실·집회실 바닥면적 200㎡ 이상: 반자 높이 4m 이상 (노대 아래 2.7m 이상)');
      return R('해당', lines);
    },
  },
  {
    id: 'daylight', group: '방화', item: '거실의 채광 및 환기 / 배연설비',
    refs: [{ law: L.건축령, ref: '제51조' }, { law: L.피난규칙, ref: '제17조' }, { law: L.설비규칙, ref: '제14조' }],
    evaluate: (c) => {
      const lines = [];
      if (any(c, [['단독주택'], ['공동주택'], ['교육연구시설', ['학교']], ['의료시설'], ['숙박시설']])) lines.push('거실 채광창 면적 바닥면적의 1/10 이상, 환기창 1/20 이상 (주택 거실, 학교 교실, 병실, 숙박 객실)');
      const smoke = any(c, [['제2종근린생활시설', ['공연장', '종교집회장', '인터넷컴퓨터게임시설제공업소', '다중생활시설']], ['문화및집회시설'], ['종교시설'], ['판매시설'], ['운수시설'], ['의료시설'], ['교육연구시설', ['연구소']], ['노유자시설', ['아동 관련 시설', '노인복지시설']], ['수련시설', ['유스호스텔']], ['운동시설'], ['업무시설'], ['숙박시설'], ['위락시설'], ['관광휴게시설'], ['장례시설']]);
      if (smoke) {
        if (c.floorsAbove == null) lines.push('6층 이상 건축물이면 거실에 배연설비 설치');
        else if (c.floorsAbove >= 6) lines.push('6층 이상 건축물 → 거실에 배연설비 설치 (피난층 거실 제외)');
        else lines.push(`배연설비: 6층 미만(${c.floorsAbove}층)으로 해당없음`);
      }
      if (any(c, [['의료시설', ['요양병원', '정신병원']], ['노유자시설', ['노인복지시설']]])) lines.push('요양병원·정신병원·노인요양시설 등은 층수 무관 배연설비 대상 여부 확인');
      return lines.length ? R('해당', lines) : R('해당없음', '채광·환기 및 배연설비 대상 용도 아님');
    },
  },
  {
    id: 'fire-window', group: '방화', item: '소방관 진입창',
    refs: [{ law: L.건축법, ref: '제49조' }, { law: L.건축령, ref: '제51조' }, { law: L.피난규칙, ref: '제18조의2', expect: ['40미터'] }],
    evaluate: (c) => {
      if (c.floorsAbove != null && c.floorsAbove < 2) return R('해당없음', '단층 건축물');
      return R('해당', '2층 이상 11층 이하 층마다 1개소 이상 (벽면 길이 40m 이상이면 40m 이내마다 추가)',
        '창 크기: 폭 90cm·높이 1.2m 이상, 실내 바닥에서 창 아랫부분 80cm 이내', '외부에서 주야간 식별 표시',
        is(c, '공동주택', ['아파트']) ? '아파트는 대피공간 또는 비상용승강기 설치 시 제외 (시행령 제51조제4항)' : '');
    },
  },
  {
    id: 'fireproof', group: '내화구조', item: '건축물의 내화구조',
    refs: [{ law: L.건축법, ref: '제50조' }, { law: L.건축령, ref: '제56조' }],
    evaluate: (c) => {
      if (c.floorsAbove != null && (c.floorsAbove >= 3 || c.floorsBelow >= 1) && !is(c, '단독주택')) {
        return R('해당', '3층 이상 건축물 또는 지하층이 있는 건축물 → 주요구조부와 지붕 내화구조 (시행령 제56조제1항제5호, 예외 용도 확인)');
      }
      const lines = ['용도·규모별 대상 (시행령 제56조제1항)'];
      if (any(c, [['문화및집회시설', ['공연장', '집회장', '관람장']], ['종교시설'], ['위락시설', ['주점영업']], ['장례시설']])) lines.push('관람실·집회실 바닥면적 합계 200㎡(옥외관람석 1천㎡) 이상이면 대상');
      if (any(c, [['문화및집회시설', ['전시장', '동·식물원']], ['판매시설'], ['운수시설'], ['수련시설'], ['운동시설'], ['위락시설'], ['창고시설'], ['위험물저장및처리시설'], ['자동차관련시설'], ['방송통신시설'], ['관광휴게시설']])) lines.push('해당 용도 바닥면적 합계 500㎡ 이상이면 대상');
      if (is(c, '공장')) lines.push('공장 바닥면적 합계 2천㎡ 이상이면 대상 (화재위험 적은 공장 예외)');
      return R(c.floorsAbove == null ? '조건부' : '확인필요', lines);
    },
  },
  {
    id: 'firewall', group: '내화구조', item: '대규모 건축물의 방화벽',
    refs: [{ law: L.건축법, ref: '제50조' }, { law: L.건축령, ref: '제57조', expect: ['1천 제곱미터'] }],
    evaluate: (c) => {
      if (c.gfa != null && c.gfa < 1000) return R('해당없음', `연면적 ${fmt(c.gfa)}㎡ < 1천㎡`);
      if (c.fireproof) return R('해당없음', '주요구조부 내화구조 또는 불연재료 → 방화벽 제외 (시행령 제57조제1항 단서)');
      return R('해당', '연면적 1천㎡ 이상: 방화벽으로 구획, 각 구획 바닥면적 합계 1천㎡ 미만');
    },
  },
  {
    id: 'finish', group: '건축재료', item: '내부·외부 마감재료',
    refs: [{ law: L.건축법, ref: '제52조' }, { law: L.건축령, ref: '제61조' }, { law: L.피난규칙, ref: '제24조' }],
    evaluate: (c) => {
      const lines = [];
      lines.push('내부 마감: 시행령 제61조제1항 대상(공연장·문화집회·종교·판매·운수·의료·위락·숙박·6층 이상 건축물 등)은 거실 벽·반자 불연·준불연·난연, 복도·계단 등은 불연·준불연 (규칙 제24조)');
      const outer = (c.floorsAbove != null && c.floorsAbove >= 3) || (c.height != null && c.height >= 9) || any(c, [['의료시설'], ['교육연구시설'], ['노유자시설'], ['수련시설']]);
      lines.push(outer ? '외벽 마감: 3층 이상 또는 높이 9m 이상 등 → 불연 또는 준불연재료 (시행령 제61조제2항)' : '외벽 마감: 3층 이상·높이 9m 이상·의료·교육연구·노유자·수련시설 등이면 불연·준불연재료');
      return R(c.floorsAbove == null ? '조건부' : '해당', lines);
    },
  },
  {
    id: 'basement', group: '지하층', item: '지하층의 구조 및 설비',
    refs: [{ law: L.건축법, ref: '제53조' }, { law: L.피난규칙, ref: '제25조', expect: ['50제곱미터'] }],
    evaluate: (c) => {
      if (!c.floorsBelow) return R('해당없음', '지하층 없음');
      return R('해당', '거실 바닥면적 50㎡ 이상 층: 직통계단 외 비상탈출구·환기통 (직통계단 2개소 이상이면 제외)',
        '공연장·집회장·관람장 등 해당 용도 바닥면적 50㎡(일부 200㎡) 이상 층: 직통계단 2개소 이상',
        '바닥면적 1천㎡ 이상 층: 방화구획 부분마다 피난·특별피난계단 1개소 이상', '바닥면적 300㎡ 이상 층: 식수공급 급수전 1개소 이상');
    },
  },

  // ── 건축설비 ──
  {
    id: 'elevator', group: '건축설비', item: '승용승강기의 설치',
    refs: [{ law: L.건축법, ref: '제64조' }, { law: L.건축령, ref: '제89조' }, { law: L.설비규칙, ref: '제5조' }, { law: L.설비규칙, ref: '별표 1의2' }],
    evaluate: (c) => {
      if (c.floorsAbove == null || c.gfa == null) return COND('6층 이상 + 연면적 2천㎡ 이상이면 설치 의무 (층수 6층인 건축물로서 각 층 거실 바닥면적 300㎡ 이내마다 직통계단 1개소 이상이면 예외)');
      if (c.floorsAbove < 6 || c.gfa < 2000) return R('해당없음', `지상 ${c.floorsAbove}층, 연면적 ${fmt(c.gfa)}㎡ (6층 이상 + 2천㎡ 이상 아님)`, '장애인 편의시설 기준에 따른 승강기 설치 의무는 별도 확인');
      let f = '1대 + 3천㎡ 초과 3천㎡마다 1대';
      if (any(c, [['문화및집회시설', ['공연장', '집회장', '관람장']], ['판매시설'], ['의료시설']])) f = '3천㎡ 이하 2대, 초과 시 2대 + 2천㎡마다 1대';
      else if (any(c, [['문화및집회시설', ['전시장', '동·식물원']], ['업무시설'], ['숙박시설'], ['위락시설']])) f = '3천㎡ 이하 1대, 초과 시 1대 + 2천㎡마다 1대';
      return R('해당', `6층 이상 거실 바닥면적 합계 기준 대수: ${f} (설비규칙 별표 1의2)`, '8인승 이상 15인승 이하는 1대, 16인승 이상은 2대로 산정');
    },
  },
  {
    id: 'emergency-elevator', group: '건축설비', item: '비상용승강기',
    refs: [{ law: L.건축법, ref: '제64조' }, { law: L.건축령, ref: '제90조', expect: ['31미터'] }, { law: L.설비규칙, ref: '제10조' }],
    evaluate: (c) => {
      if (c.height == null) return COND('높이 31m 초과 건축물이면 설치 (31m 넘는 각 층 최대 바닥면적 1,500㎡ 이하 1대, 초과 시 3천㎡마다 1대 추가)');
      if (c.height <= 31) return R('해당없음', `높이 ${fmt(c.height)}m ≤ 31m`);
      return R('해당', '31m 넘는 각 층 중 최대 바닥면적 1,500㎡ 이하: 1대 이상, 초과: 1대 + 3천㎡마다 1대', '승강장·승강로 구조는 설비규칙 제10조', '10층 이상 공동주택 등은 피난용승강기(제64조제3항) 확인');
    },
  },
  {
    id: 'lightning', group: '건축설비', item: '피뢰설비',
    refs: [{ law: L.건축령, ref: '제87조' }, { law: L.설비규칙, ref: '제20조', expect: ['20미터'] }],
    evaluate: (c) => (c.height == null ? COND('높이 20m 이상 건축물(또는 낙뢰 우려 건축물)이면 피뢰설비 설치') : c.height >= 20 ? R('해당', `높이 ${fmt(c.height)}m ≥ 20m → 피뢰설비 설치`) : R('해당없음', `높이 ${fmt(c.height)}m < 20m`)),
  },
  {
    id: 'structure', group: '건축설비', item: '구조안전 확인 / 내진설계',
    refs: [{ law: L.건축법, ref: '제48조' }, { law: L.건축령, ref: '제32조', expect: ['200제곱미터', '13미터'] }],
    evaluate: (c) => {
      const hit = (c.floorsAbove != null && c.floorsAbove >= 2) || (c.gfa != null && c.gfa >= 200) || (c.height != null && c.height >= 13) || is(c, '단독주택') || is(c, '공동주택');
      if (!hit && (c.floorsAbove == null || c.gfa == null)) return COND('2층 이상(목구조 3층) 또는 연면적 200㎡(목구조 500㎡) 이상, 높이 13m 이상 등이면 구조안전 확인(내진능력 공개) 대상');
      return hit ? R('해당', '구조안전 확인 대상 → 내진설계 및 착공신고 시 구조안전 확인서류 제출', '6층 이상 등은 건축구조기술사 협력 (시행령 제91조의3)') : R('해당없음', '대상 규모 미만');
    },
  },

  // ── 장애인 ──
  {
    id: 'accessibility', group: '장애인', item: '장애인 등 편의시설',
    refs: [{ law: L.편의법, ref: '제7조' }, { law: L.편의령, ref: '제3조' }, { law: L.편의령, ref: '제4조' }, { law: L.편의령, ref: '별표 1' }, { law: L.편의령, ref: '별표 2' }],
    evaluate: (c) => R(is(c, '단독주택') ? '해당없음' : '확인필요',
      is(c, '단독주택') ? '단독주택은 편의시설 설치 대상시설 아님' : `'${c.use}${c.sub ? ' (' + c.sub + ')' : ''}' 대상시설 여부와 규모 기준: 시행령 별표 1`,
      '설치해야 하는 편의시설 종류(의무/권장)와 세부 기준: 시행령 별표 2 (주출입구 접근로, 장애인전용주차구역, 높이차이 제거, 출입구, 승강기, 화장실 등)',
      is(c, '문화및집회시설') && c.seats != null ? `관람석·열람석: 전체 좌석의 1% 이상 장애인 관람석 → ${Math.ceil(c.seats * 0.01)}석 이상 (별표 2 기준 확인)` : ''),
  },
  {
    id: 'bf', group: '인증', item: '장애물 없는 생활환경(BF) 인증',
    refs: [{ law: L.편의법, ref: '제10조의2' }, { law: L.편의령, ref: '제5조의2' }],
    evaluate: (c) => (c.isPublic
      ? R('해당', '국가·지방자치단체(공공기관 포함)가 신축하는 공공건물 및 공중이용시설 → BF 인증 의무 (등급은 발주 지침 확인)')
      : R('확인필요', '민간 건축물: 의무 대상 아님(일부 공중이용시설 예외 확인), 자율 인증 가능')),
  },
  {
    id: 'crime', group: '인증', item: '범죄예방 건축기준',
    refs: [{ law: L.건축법, ref: '제53조의2' }, { law: L.건축령, ref: '제63조의2' }],
    evaluate: (c) => {
      const hit = any(c, [['단독주택', ['다가구주택']], ['공동주택', ['아파트', '연립주택', '다세대주택']], ['제1종근린생활시설', ['소매점']], ['제2종근린생활시설', ['다중생활시설']], ['문화및집회시설', ['공연장', '집회장', '관람장', '전시장']], ['교육연구시설', ['학교', '교육원·직업훈련소', '학원']], ['노유자시설'], ['수련시설'], ['업무시설', ['오피스텔']], ['숙박시설', ['다중생활시설']]]);
      return hit ? R('해당', '시행령 제63조의2 대상 → 국토교통부 고시 「범죄예방 건축기준」 적용 (접근통제, 영역성, 자연감시 등)') : R('확인필요', '시행령 제63조의2 대상 용도 아님으로 보임 (원문 확인)');
    },
  },

  // ── 주차장 ──
  {
    id: 'parking-stall', group: '주차장', item: '주차장의 주차구획',
    refs: [{ law: L.주차규칙, ref: '제3조', expect: ['2.5미터', '5.0미터'] }],
    evaluate: () => R('해당', '평행주차 외: 경형 2.0×3.6m / 일반형 2.5×5.0m / 확장형 2.6×5.2m / 장애인전용 3.3×5.0m / 이륜 1.0×2.3m',
      '평행주차: 경형 1.7×4.5m / 일반형 2.0×6.0m / 보도·차도 구분 없는 주거지역 도로 2.0×5.0m', '확장형 설치 비율 등 세부 기준은 원문 확인'),
  },
  {
    id: 'parking', group: '주차장', item: '부설주차장의 설치기준',
    refs: [{ law: L.주차법, ref: '제19조' }, { law: L.주차령, ref: '제6조' }, { law: L.주차령, ref: '별표 1' }],
    ordinance: { kinds: ['주차장 설치 및 관리 조례', '주차장 조례'], title: /부설주차장/ },
    evaluate: (c) => {
      const p = parkingRate(c);
      if (!p) return R('확인필요', '용도에 맞는 기준을 시행령 별표 1에서 확인');
      if (p.text) return R('확인필요', p.text);
      if (c.gfa == null) return COND(`시설면적 ${p.per}㎡당 1대 (시행령 별표 1). 연면적 입력 시 대수 계산`);
      const cnt = c.gfa / p.per;
      return R('해당', `시설면적 ${p.per}㎡당 1대 (시행령 별표 1 기준)`,
        `연면적 ${fmt(c.gfa)}㎡ ÷ ${p.per} = ${fmt(cnt)}대 (소수점 이하 처리는 별표 1 비고 확인)`,
        '시설면적은 공용면적 포함 바닥면적 합계에서 주차장 면적 제외', '조례로 기준을 강화·완화할 수 있으므로 지자체 주차장 조례 확인 (예: 첨부 검토서 대구 문화집회 100㎡당 1대)');
    },
  },
  {
    id: 'parking-disabled', group: '주차장', item: '장애인전용주차구획 등',
    refs: [{ law: L.주차령, ref: '제6조' }, { law: L.편의령, ref: '별표 2' }, { law: L.주차규칙, ref: '제11조' }],
    ordinance: { kinds: ['주차장 설치 및 관리 조례', '주차장 조례'], title: /장애인|가족배려|여성/ },
    evaluate: (c) => {
      const p = parkingRate(c);
      const cnt = p && !p.text && c.gfa != null ? Math.round(c.gfa / p.per) : null;
      return R('확인필요', '장애인전용주차구획: 부설주차장 주차대수의 2~4% 범위에서 지자체 조례 비율 (주차대수 10대 미만 등 예외 확인)',
        cnt != null ? `법정 대수 약 ${cnt}대 기준 → 2% ${Math.ceil(cnt * 0.02)}대 ~ 4% ${Math.ceil(cnt * 0.04)}대 (조례 비율 확인)` : '',
        '가족배려(구 여성우선)주차구획, 경형 등 기타 구획 기준은 주차장법 시행규칙·조례 확인');
    },
  },
  {
    id: 'ev', group: '주차장', item: '전기차 충전시설 및 전용주차구역',
    refs: [{ law: L.친환경차법, ref: '제11조의2' }, { law: L.친환경차령, ref: '제18조의5' }, { law: L.친환경차령, ref: '제18조의6' }],
    ordinance: { kinds: ['환경친화적 자동차', '친환경자동차'], title: /충전|전용주차/ },
    evaluate: (c) => {
      const p = parkingRate(c);
      const cnt = p && !p.text && c.gfa != null ? Math.round(c.gfa / p.per) : null;
      const lines = ['주차단위구획 50면 이상 시설(공동주택은 100세대 이상) 신축 시 전용주차구역·충전시설 설치 의무 (시행령 제18조의5)', '신축 시설의 설치 비율(총 주차대수 대비)은 시행령 제18조의6·제18조의7과 시·도 조례 확인'];
      if (cnt != null) lines.push(cnt >= 50 ? `법정 대수 약 ${cnt}대 → 대상` : `법정 대수 약 ${cnt}대 (50면 미만이면 해당없음, 실제 계획 대수로 판단)`);
      return R(cnt != null && cnt < 50 ? '해당없음' : '확인필요', lines);
    },
  },

  // ── 소방 ──
  {
    id: 'fire-object', group: '소방', item: '특정소방대상물 분류',
    refs: [{ law: L.소방법, ref: '제2조' }, { law: L.소방령, ref: '제5조' }, { law: L.소방령, ref: '별표 2' }],
    evaluate: (c) => R('해당', `'${c.use}' → 소방시설법 시행령 별표 2 특정소방대상물 분류 확인 (근린생활시설 해당 여부, 복합건축물 여부 등)`),
  },
  {
    id: 'fire-ext', group: '소방', item: '소화설비 (소화기·옥내소화전·스프링클러)',
    refs: [{ law: L.소방령, ref: '제11조' }, { law: L.소방령, ref: '별표 4' }],
    evaluate: (c) => {
      const g = c.gfa; const lines = [];
      lines.push(g == null ? '소화기구: 연면적 33㎡ 이상' : g >= 33 ? '소화기구: 설치 (연면적 33㎡ 이상)' : '소화기구: 연면적 33㎡ 미만');
      lines.push(g == null ? '옥내소화전: 연면적 3천㎡ 이상(또는 지하층·무창층·4층 이상 층 바닥면적 600㎡ 이상) → 모든 층' : g >= 3000 ? '옥내소화전: 연면적 3천㎡ 이상 → 모든 층' : '옥내소화전: 연면적 3천㎡ 미만 (근린생활·판매 등 1,500㎡ 기준, 지하·무창·4층 이상 층 600㎡ 기준 확인)');
      const sp = [];
      if (c.floorsAbove != null && c.floorsAbove >= 6) sp.push('6층 이상 → 모든 층');
      if (any(c, [['문화및집회시설'], ['종교시설'], ['운동시설']])) sp.push('문화집회·종교·운동: 수용인원 100명 이상, 또는 무대부·영화상영관 면적 기준(지하·무창·4층 이상 300㎡, 그 밖 500㎡) → 모든 층');
      if (any(c, [['판매시설'], ['운수시설'], ['창고시설', ['물류터미널']]])) sp.push('판매·운수·물류터미널: 바닥면적 합계 5천㎡ 이상 또는 수용인원 500명 이상 → 모든 층');
      if (any(c, [['의료시설'], ['노유자시설'], ['숙박시설']])) sp.push('의료(정신·요양병원)·노유자·숙박(일부): 바닥면적 합계 600㎡ 이상 → 모든 층');
      sp.push('지하층·무창층(축사 제외) 또는 4층 이상 층으로 바닥면적 1천㎡ 이상인 층');
      lines.push('스프링클러: ' + sp.join(' / '));
      return R('해당', lines, '※ 수치는 AI 요약. 반드시 시행령 별표 4 원문과 대조');
    },
  },
  {
    id: 'fire-alarm', group: '소방', item: '경보설비',
    refs: [{ law: L.소방령, ref: '별표 4' }],
    evaluate: (c) => {
      const g = c.gfa; const lines = [];
      lines.push(`비상경보설비: 연면적 400㎡ 이상 또는 지하층·무창층 바닥면적 150㎡(공연장 100㎡) 이상${g != null ? ` → ${g >= 400 ? '해당' : '연면적 기준 미달'}` : ''}`);
      let th = 1000;
      if (any(c, [['공동주택'], ['숙박시설'], ['노유자시설']]) || (c.floorsAbove != null && c.floorsAbove >= 6)) th = 0;
      else if (any(c, [['제1종근린생활시설'], ['제2종근린생활시설'], ['의료시설'], ['위락시설'], ['장례시설']])) th = 600;
      else if (any(c, [['교육연구시설'], ['수련시설'], ['동물및식물관련시설'], ['자원순환관련시설'], ['교정시설'], ['묘지관련시설']])) th = 2000;
      lines.push(`자동화재탐지설비: ${th === 0 ? '모든 연면적 (공동주택·숙박·노유자·6층 이상 등)' : `연면적 ${fmt(th)}㎡ 이상`}${g != null && th ? ` → ${g >= th ? '해당' : '기준 미달'}` : ''}`);
      lines.push(`비상방송설비: 연면적 3,500㎡ 이상, 11층 이상, 지하 3층 이상${g != null ? ` → ${g >= 3500 || c.floorsAbove >= 11 || c.floorsBelow >= 3 ? '해당' : '해당없음'}` : ''}`);
      lines.push('시각경보기: 근린생활·문화집회·종교·판매·운수·운동·위락·의료·노유자·업무·숙박·장례 등 → 설치');
      lines.push('자동화재속보설비·통합감시시설·가스누설경보기: 용도별 기준 원문 확인');
      return R('해당', lines, '※ 수치는 AI 요약. 반드시 시행령 별표 4 원문과 대조');
    },
  },
  {
    id: 'fire-evac', group: '소방', item: '피난구조설비',
    refs: [{ law: L.소방령, ref: '별표 4' }],
    evaluate: (c) => R('해당', '피난기구: 피난층, 지상 1층·2층, 11층 이상 층 제외 모든 층 (3층 이상 층부터)', '유도등·유도표지: 모든 특정소방대상물', '비상조명등: 지하층 포함 5층 이상 연면적 3천㎡ 이상 등', '인명구조기구: 7층 이상 관광호텔·5층 이상 병원, 수용인원 100명 이상 영화상영관 등', '※ 수치는 AI 요약. 원문 대조 필요'),
  },
  {
    id: 'fire-water', group: '소방', item: '소화용수설비',
    refs: [{ law: L.소방령, ref: '별표 4' }],
    evaluate: (c) => (c.gfa == null ? COND('상수도소화용수설비: 연면적 5천㎡ 이상 (대지 경계 180m 이내 75mm 이상 상수도 배수관 없으면 소화수조)') : c.gfa >= 5000 ? R('해당', `연면적 ${fmt(c.gfa)}㎡ ≥ 5천㎡ → 상수도소화용수설비 (대지 주변 75mm 이상 상수도관 확인)`) : R('해당없음', `연면적 ${fmt(c.gfa)}㎡ < 5천㎡`)),
  },
  {
    id: 'fire-active', group: '소방', item: '소화활동설비',
    refs: [{ law: L.소방령, ref: '별표 4' }],
    evaluate: (c) => {
      const lines = [];
      const fa = c.floorsAbove; const fb = c.floorsBelow; const g = c.gfa;
      lines.push(`제연설비: 문화집회·종교·운동 무대부 200㎡ 이상, 영화상영관 수용인원 100명 이상, 지하층·무창층 해당 용도 바닥면적 1천㎡ 이상, 특별피난계단·비상용승강기 승강장`);
      lines.push(`연결송수관: 5층 이상 + 연면적 6천㎡ 이상, 지하층 포함 7층 이상 등${fa != null && g != null ? ` → ${(fa >= 5 && g >= 6000) || fa + fb >= 7 ? '해당' : '해당없음'}` : ''}`);
      lines.push('연결살수: 판매·운수·물류 바닥면적 1천㎡ 이상, 지하층 바닥면적 합계 150㎡ 이상 등');
      lines.push(`비상콘센트: 11층 이상 → 11층 이상 층, 지하 3층 이상 + 지하 바닥면적 1천㎡ 이상${fa != null ? ` → ${fa >= 11 || fb >= 3 ? '확인' : '해당없음'}` : ''}`);
      lines.push('무선통신보조: 지하층 바닥면적 합계 3천㎡ 이상, 지하 3층 이상 + 1천㎡ 이상, 30층 이상 등');
      return R('확인필요', lines, '※ 수치는 AI 요약. 반드시 시행령 별표 4 원문과 대조');
    },
  },
  {
    id: 'fire-seismic', group: '소방', item: '소방시설의 내진설계',
    refs: [{ law: L.소방법, ref: '제7조' }, { law: L.소방령, ref: '제8조' }],
    evaluate: () => R('확인필요', '건축법상 내진설계 대상 건축물 중 옥내소화전·스프링클러·물분무등소화설비를 설치하는 대상 → 소방시설 내진설계'),
  },
  {
    id: 'fire-temp', group: '소방', item: '공사현장 임시소방시설',
    refs: [{ law: L.소방법, ref: '제15조' }, { law: L.소방령, ref: '제18조' }, { law: L.소방령, ref: '별표 8' }],
    evaluate: () => R('해당', '시공자 이행 사항: 소화기(모든 대상), 간이소화장치·비상경보장치·간이피난유도선 등은 규모 기준 확인'),
  },
  {
    id: 'fire-retardant', group: '소방', item: '방염',
    refs: [{ law: L.소방법, ref: '제20조' }, { law: L.소방령, ref: '제30조' }, { law: L.소방령, ref: '제31조' }],
    evaluate: (c) => {
      const hit = any(c, [['제1종근린생활시설', ['의원']], ['제2종근린생활시설', ['공연장', '종교집회장']], ['문화및집회시설'], ['종교시설'], ['운동시설'], ['의료시설'], ['노유자시설'], ['숙박시설'], ['방송통신시설', ['방송국', '촬영소']], ['교육연구시설']]) || (c.floorsAbove >= 11 && !is(c, '공동주택', ['아파트']));
      return hit ? R('해당', '방염성능기준 이상 실내장식물 등 설치 대상 (커튼·카펫·벽지·칸막이·흡음재 등, 시행령 제31조)') : R('확인필요', '시행령 제30조 대상 여부 확인 (다중이용업소 입점 시 해당)');
    },
  },
  {
    id: 'fire-manager', group: '소방', item: '소방안전관리자 선임 / 소방훈련',
    refs: [{ law: L.화재예방법, ref: '제24조' }, { law: L.화재예방령, ref: '제25조' }, { law: L.화재예방령, ref: '별표 4' }],
    evaluate: (c) => {
      let grade = '3급 이상 (간이스프링클러·자동화재탐지설비 설치 대상) 여부 확인';
      if (c.floorsAbove >= 50 || c.height >= 200) grade = '특급 대상 가능성';
      else if (c.floorsAbove >= 30 || c.height >= 120 || c.gfa >= 15000 || (c.floorsAbove >= 11 && !is(c, '공동주택', ['아파트']))) grade = '1급 대상 가능성';
      else if (c.gfa >= 3000) grade = '2급 대상 가능성 (옥내소화전·스프링클러 설치 대상)';
      return R('확인필요', `소방안전관리대상물 등급: ${grade}`, '근무자·거주자 소방훈련·교육은 운영 단계 사항 (화재예방법 제37조)', '사용 승인 이후 건축주·관계인 이행 사항');
    },
  },

  // ── 인증 · 에너지 ──
  {
    id: 'green', group: '인증', item: '녹색건축 인증',
    refs: [{ law: L.녹색법, ref: '제16조' }, { law: L.녹색령, ref: '제11조의3', expect: ['3천제곱미터'] }],
    evaluate: (c) => {
      if (!c.isPublic) return R('해당없음', '민간 건축물: 의무 대상 아님 (자율 인증)');
      return c.gfa == null ? COND('공공기관 등 건축물 연면적 3천㎡ 이상 신축·재축·증축 시 의무') : c.gfa >= 3000 ? R('해당', `공공 건축물 연면적 ${fmt(c.gfa)}㎡ ≥ 3천㎡ → 녹색건축 인증 의무`) : R('해당없음', `공공 건축물 연면적 ${fmt(c.gfa)}㎡ < 3천㎡`);
    },
  },
  {
    id: 'zeb', group: '인증', item: '에너지효율등급 / 제로에너지건축물 인증',
    refs: [{ law: L.녹색법, ref: '제17조' }, { law: L.녹색령, ref: '제12조' }, { law: L.녹색령, ref: '별표 1' }],
    evaluate: (c) => (c.isPublic
      ? R('해당', '공공기관 등 건축물: 연면적 기준에 따라 제로에너지건축물 인증 의무 (시행령 제12조, 연도별 확대 일정 확인)', c.gfa != null ? `연면적 ${fmt(c.gfa)}㎡ → 해당 등급 기준 원문 확인` : '')
      : R('확인필요', '민간 건축물: 제로에너지건축물 설계기준 단계적 적용(공동주택·연면적 기준) 여부를 시행령·에너지절약설계기준에서 확인')),
  },
  {
    id: 'energy-plan', group: '인증', item: '에너지 절약계획서',
    refs: [{ law: L.녹색법, ref: '제14조' }, { law: L.녹색령, ref: '제10조', expect: ['500제곱미터'] }],
    evaluate: (c) => (c.gfa == null ? COND('연면적 합계 500㎡ 이상이면 제출 (단독주택, 냉난방 없는 건축물 등 예외)') : c.gfa >= 500 && !is(c, '단독주택') ? R('해당', `연면적 ${fmt(c.gfa)}㎡ ≥ 500㎡ → 에너지 절약계획서 제출 (에너지성능지표·에너지소요량 평가서 포함 여부는 규모별 확인)`, '국토교통부 고시 「건축물의 에너지절약설계기준」 부위별·지역별 기준 적용') : R('해당없음', `연면적 ${fmt(c.gfa)}㎡ 또는 제외 용도`)),
  },
  {
    id: 'shading', group: '인증', item: '에너지 소비 절감을 위한 차양 등',
    refs: [{ law: L.녹색법, ref: '제14조의2' }, { law: L.녹색령, ref: '제10조의2' }],
    evaluate: (c) => (c.isPublic && (c.gfa == null || c.gfa >= 3000) ? R(c.gfa == null ? '조건부' : '해당', '공공 건축물 연면적 3천㎡ 이상 + 에너지 절약계획서 제출 대상 → 외벽 유리 부위 차양 등 설치') : R('해당없음', '공공 건축물 연면적 3천㎡ 이상 아님')),
  },
  {
    id: 'renewable', group: '인증', item: '신·재생에너지 공급의무비율',
    refs: [{ law: L.신재생법, ref: '제12조', hint: /이용의무|공급의무/ }, { law: L.신재생령, ref: '제15조', hint: /공급의무/ }, { law: L.신재생령, ref: '별표 2', hint: /공급의무/ }],
    evaluate: (c) => (c.isPublic
      ? (c.gfa == null ? COND('공공기관 등 연면적 1천㎡ 이상 신·증·개축 시 공급의무') : c.gfa >= 1000 ? R('해당', `공공 건축물 연면적 ${fmt(c.gfa)}㎡ ≥ 1천㎡ → 예상 에너지사용량 대비 연도별 공급의무비율 (시행령 별표 2, 건축허가 신청 연도 기준)`) : R('해당없음', '연면적 1천㎡ 미만'))
      : R('해당없음', '민간 건축물: 공급의무 대상 아님')),
  },
  {
    id: 'underground', group: '기타', item: '지하안전평가',
    refs: [{ law: L.지하안전령, ref: '제13조', expect: ['20미터'] }, { law: L.지하안전령, ref: '제23조', expect: ['10미터'] }],
    evaluate: (c) => {
      if (c.excavation == null) return COND('굴착깊이 20m 이상: 지하안전평가 / 10m 이상 20m 미만: 소규모 지하안전평가');
      if (c.excavation >= 20) return R('해당', `굴착깊이 ${c.excavation}m ≥ 20m → 지하안전평가`);
      if (c.excavation >= 10) return R('해당', `굴착깊이 ${c.excavation}m → 소규모 지하안전평가`);
      return R('해당없음', `굴착깊이 ${c.excavation}m < 10m`);
    },
  },
];

// 부설주차장 설치기준 (주차장법 시행령 별표 1) — 시설면적 ㎡당 1대
export function parkingRate(c) {
  if (is(c, '위락시설')) return { per: 100 };
  if (is(c, '문화및집회시설', ['관람장'])) return { text: '관람장: 정원 100명당 1대 (시행령 별표 1)' };
  if (any(c, [['문화및집회시설'], ['종교시설'], ['판매시설'], ['운수시설'], ['의료시설'], ['운동시설'], ['방송통신시설', ['방송국']], ['장례시설']]) || (is(c, '업무시설') && c.sub !== '오피스텔')) {
    if (is(c, '의료시설', ['정신병원', '요양병원', '격리병원'])) return { per: 300 };
    return { per: 150 };
  }
  if (any(c, [['제1종근린생활시설'], ['제2종근린생활시설'], ['숙박시설']])) return { per: 200 };
  if (is(c, '단독주택') && c.sub !== '다가구주택') return { text: '단독주택: 시설면적 50㎡ 초과 150㎡ 이하 1대, 150㎡ 초과 시 1대 + (시설면적−150)/100 대' };
  if (is(c, '공동주택') || is(c, '단독주택', ['다가구주택']) || is(c, '업무시설', ['오피스텔'])) return { text: '다가구·공동주택·오피스텔: 「주택건설기준 등에 관한 규정」 제27조제1항 기준 (세대 전용면적·지역별 기준)' };
  if (any(c, [['수련시설'], ['공장'], ['발전시설']])) return { per: 350 };
  if (is(c, '창고시설')) return { per: 400 };
  if (is(c, '방송통신시설', ['데이터센터'])) return { per: 400 };
  return { per: 300 };
}

// 모든 항목 판정
export function evaluateAll(input, site) {
  const c = makeContext(input, site);
  return {
    context: { ...c, site: undefined, multiUse: isMultiUse(c), semiMultiUse: isSemiMultiUse(c) },
    items: RULES.map((r) => {
      let res;
      try {
        res = r.evaluate(c);
      } catch (e) {
        res = R('확인필요', `판정 오류: ${e.message}`);
      }
      const refs = typeof r.refs === 'function' ? r.refs(c) : r.refs;
      return { id: r.id, group: r.group, item: r.item, refs, ordinance: r.ordinance || null, ...res };
    }),
  };
}
