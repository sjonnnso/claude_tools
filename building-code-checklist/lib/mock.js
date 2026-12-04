// 모의(mock) 모드: API 키 없이 화면과 동작을 시험하기 위한 가짜 응답.
// 실제 법령 내용이 아니며, 화면에 "모의 데이터"로 표시된다.
export function mockVWorld(url) {
  if (url.includes('/req/address')) {
    return { response: { status: 'OK', refined: { text: '대구광역시 수성구 예시로 1 (모의)', structure: { level1: '대구광역시', level2: '수성구' } }, result: { point: { x: '128.63', y: '35.85' } } } };
  }
  if (url.includes('/req/data')) {
    return { response: { status: 'OK', result: { featureCollection: { features: [{ properties: { pnu: '2726010100100010000', addr: '대구광역시 수성구 예시동 1 (모의)', jibun: '1' } }] } } } };
  }
  if (url.includes('getLandUseAttr')) {
    return { landUses: { field: [
      { prposAreaDstrcCodeNm: '자연녹지지역', cnflcAtNm: '포함' },
      { prposAreaDstrcCodeNm: '개발제한구역', cnflcAtNm: '포함' },
      { prposAreaDstrcCodeNm: '가축사육제한구역', cnflcAtNm: '포함' },
    ] } };
  }
  if (url.includes('getLandCharacteristics')) {
    return { landCharacteristicss: { field: [{ lndpclAr: '1700', prposArea1Nm: '자연녹지지역', lndcgrCodeNm: '대', roadSideCodeNm: '중로한면', stdrYear: '2026' }] } };
  }
  return {};
}

const MOCK_NOTE = '[모의 데이터] 실제 조문이 아닙니다. .env 에 LAW_OC 를 넣고 npm start 로 실행하면 현행 원문이 표시됩니다.';

export function mockLaw(endpoint, params) {
  if (endpoint === 'lawSearch.do' && params.target === 'law') {
    return { LawSearch: { law: [{ 법령명한글: params.query, 법령일련번호: '1', 시행일자: '20260918' }] } };
  }
  if (endpoint === 'lawService.do' && params.target === 'law') {
    const art = (no, sub, text) => ({ 조문번호: String(no), 조문가지번호: sub ? String(sub) : '', 조문여부: '조문', 조문제목: '모의 조문', 조문내용: `${MOCK_NOTE} ${text}` });
    const special = {
      84: '17. 자연녹지지역 : 20퍼센트 이하',
      85: '16. 자연녹지지역 : 50퍼센트 이상 100퍼센트 이하',
      34: '보행거리가 30미터 이하 ... 50미터',
    };
    const units = [];
    for (let no = 1; no <= 130; no++) {
      units.push(art(no, 0, special[no] || '(내용 생략)'));
      units.push(art(no, 2, '(내용 생략)'));
    }
    return { 법령: { 기본정보: { 법령명_한글: '(모의 법령)', 시행일자: '20260101' }, 조문: { 조문단위: units }, 별표: { 별표단위: [{ 별표번호: '0017', 별표가지번호: '00', 별표구분: '별표', 별표제목: '자연녹지지역안에서 건축할 수 있는 건축물', 별표내용: [[MOCK_NOTE]] }] } } };
  }
  if (endpoint === 'lawSearch.do' && params.target === 'ordin') {
    const kw = ['도시계획 조례', '건축 조례', '주차장 설치 및 관리 조례'].find((k) => params.query.endsWith(k));
    if (!kw) return { OrdinSearch: { law: [] } };
    const region = params.query.slice(0, -kw.length).trim();
    return { OrdinSearch: { law: [{ 자치법규명: `${region} ${kw}`, 자치법규일련번호: `${region}|${kw}`, 시행일자: '20260101', 지자체기관명: region }] } };
  }
  if (endpoint === 'lawService.do' && params.target === 'ordin') {
    const name = params.MST.replace('|', ' ');
    const a = (title, text) => ({ 조문번호: '1', 조문여부: '조문', 조제목: title, 조내용: `${MOCK_NOTE}\n${text}` });
    return { LawService: { 자치법규기본정보: { 자치법규명: name, 시행일자: '20260101', 지자체기관명: name }, 조문: { 조: [
      a('용도지역 안에서의 건폐율', '자연녹지지역 : 20퍼센트 이하'),
      a('용도지역 안에서의 용적률', '자연녹지지역 : 80퍼센트 이하'),
      a('대지안의 공지', '별표 3과 같다.'),
      a('대지의 조경', '연면적 1천제곱미터 이상 2천제곱미터 미만: 대지면적의 10퍼센트 이상'),
      a('부설주차장의 설치기준', '문화 및 집회시설: 시설면적 100제곱미터당 1대'),
    ] } } };
  }
  return {};
}
