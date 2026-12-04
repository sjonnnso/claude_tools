import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLawBody, parseOrdinBody, parseJo, parseByeol, checkExpect, LawClient, norm } from '../lib/law.js';

const lawJson = {
  법령: {
    기본정보: { 법령명_한글: '건축법 시행령', 시행일자: '20260918' },
    조문: { 조문단위: [
      { 조문번호: '34', 조문여부: '전문', 조문내용: '제2장 건축물의 건축' },
      { 조문번호: '34', 조문여부: '조문', 조문제목: '직통계단의 설치', 조문내용: '제34조(직통계단의 설치)',
        항: [{ 항번호: '①', 항내용: '① 보행거리가 30미터 이하가 되도록', 호: [{ 호번호: '1.', 호내용: '1. 50미터', 목: { 목번호: '가', 목내용: ['가. 목 내용'] } }] }] },
      { 조문번호: '80', 조문가지번호: '2', 조문여부: '조문', 조문제목: '대지 안의 공지', 조문내용: '제80조의2(대지 안의 공지)' },
    ] },
    별표: { 별표단위: [{ 별표번호: '0002', 별표가지번호: '00', 별표구분: '별표', 별표제목: '대지의 공지 기준', 별표내용: [['표 내용 1'], ['표 내용 2']] }] },
  },
};

test('법령 본문 파싱: 조문·가지조문·별표', () => {
  const p = parseLawBody(lawJson);
  assert.equal(p.name, '건축법 시행령');
  assert.equal(p.effectiveDate, '20260918');
  const a = p.articles.get('제34조');
  assert.equal(a.title, '직통계단의 설치');
  assert.match(a.text, /30미터[\s\S]*50미터[\s\S]*가\. 목 내용/);
  assert.ok(p.articles.get('제80조의2'));
  assert.match(p.tables.get('별표 2').text, /표 내용 2/);
});

test('조문 번호 해석', () => {
  assert.deepEqual(parseJo('제34조의2'), { no: 34, sub: 2 });
  assert.deepEqual(parseJo('제84조'), { no: 84, sub: 0 });
  assert.deepEqual(parseByeol('별표 1의2'), { no: 1, sub: 2 });
});

test('원문 대조', () => {
  assert.equal(checkExpect('보행거리가 30미터 이하', ['30 미터']).ok, true);
  assert.equal(checkExpect('17. 자연녹지지역 : 20퍼센트 이하', [/자연녹지지역[^0-9]{0,15}20퍼센트/]).ok, true);
  assert.equal(checkExpect('17. 자연녹지지역 : 30퍼센트 이하', [/자연녹지지역[^0-9]{0,15}20퍼센트/]).ok, false);
});

test('조례 본문 파싱', () => {
  const p = parseOrdinBody({ LawService: { 자치법규기본정보: { 자치법규명: '대구광역시 건축 조례', 시행일자: '20260101' }, 조문: { 조: [{ 조문번호: '000100', 조문여부: 'Y', 조제목: '대지의 조경', 조내용: '제30조(대지의 조경) 내용' }] } } });
  assert.equal(p.name, '대구광역시 건축 조례');
  assert.equal(p.articles[0].title, '대지의 조경');
});

test('법령 검색 → 정확한 이름 일치 → 본문 조회', async () => {
  const calls = [];
  const client = new LawClient({ oc: 'x', fixtures: (ep, params) => {
    calls.push([ep, params]);
    if (ep === 'lawSearch.do') return { LawSearch: { law: [{ 법령명한글: '건축법 시행규칙', 법령일련번호: '9' }, { 법령명한글: '건축법 시행령', 법령일련번호: '7' }] } };
    return lawJson;
  } });
  const p = await client.getProvision('건축법 시행령', '제34조');
  assert.equal(p.found, true);
  assert.equal(calls[1][1].MST, '7');
  assert.equal(norm('장애인ㆍ노인'), norm('장애인·노인'));
});

test('원문 숫자 표기(1천300) 인식', async () => {
  const { korNum } = await import('../lib/law.js');
  assert.equal(korNum('200퍼센트 이상 1천300퍼센트 이하'), '200퍼센트 이상 1300퍼센트 이하');
  assert.equal(korNum('1천 제곱미터'), '1000 제곱미터');
  assert.equal(checkExpect('9. 일반상업지역 : 200퍼센트 이상 1천300퍼센트 이하', [/일반상업지역\s*:?\s*200퍼센트 이상 1300퍼센트 이하/]).ok, true);
  assert.equal(checkExpect('연면적이 1천 제곱미터를 넘는 것', ['1천 제곱미터']).ok, true);
});

test('법령 제명 변경 대비: 새 이름 → 옛 이름 순서로 찾기, 조문 제목으로 번호 보정', async () => {
  const client = new LawClient({ oc: 'x', fixtures: (ep, params) => {
    if (ep === 'lawSearch.do') return params.query === '옛 법' ? { LawSearch: { law: [{ 법령명한글: '옛 법', 법령일련번호: '3' }] } } : { LawSearch: { law: [] } };
    return { 법령: { 기본정보: { 법령명_한글: '옛 법', 시행일자: '20260101' }, 조문: { 조문단위: [
      { 조문번호: '12', 조문여부: '조문', 조문제목: '다른 내용', 조문내용: 'x' },
      { 조문번호: '15', 조문여부: '조문', 조문제목: '공급의무 비율 등', 조문내용: 'y' },
    ] } } };
  } });
  const p = await client.getProvision(['새 법', '옛 법'], '제12조', /공급의무/);
  assert.equal(p.found, true);
  assert.equal(p.ref, '제15조');
  assert.equal(p.moved, true);
});

test('조례 검색: 시·도 단위에서 구 조례와 이름만 비슷한 조례 제외', async () => {
  const client = new LawClient({ oc: 'x', fixtures: () => ({ OrdinSearch: { law: [
    { 자치법규명: '서울특별시 강동구 환경친화적 자동차 이용 활성화 지원 조례', 자치법규일련번호: '1' },
    { 자치법규명: '서울특별시 중구 건축물관리 조례', 자치법규일련번호: '2' },
    { 자치법규명: '서울특별시 중구 건축 조례', 자치법규일련번호: '3' },
    { 자치법규명: '서울특별시 환경친화적 자동차 보급 조례', 자치법규일련번호: '4' },
  ] } }) });
  const ev = await client.findOrdinances('서울특별시', ['환경친화적 자동차']);
  assert.deepEqual(ev.map((o) => o.mst), ['4']);
  const b = await client.findOrdinances('서울특별시 중구', ['건축 조례']);
  assert.deepEqual(b.map((o) => o.mst), ['3']);
});

test('디스크 캐시: 긴 법령명끼리 파일이 겹치지 않고, 인증값은 저장하지 않음', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lawcache-'));
  const fake = async (url) => ({ text: async () => JSON.stringify({ q: new URL(url).searchParams.get('query'), link: `/DRF/x?OC=secretoc` }) });
  const c1 = new LawClient({ oc: 'secretoc', cacheDir: dir, fetchImpl: fake });
  const a = '환경친화적 자동차의 개발 및 보급 촉진에 관한 법률';
  await c1.getJson('lawSearch.do', { target: 'law', query: a, display: '50' });
  await c1.getJson('lawSearch.do', { target: 'law', query: a + ' 시행령', display: '50' });
  const c2 = new LawClient({ oc: 'secretoc', cacheDir: dir, fetchImpl: async () => { throw new Error('캐시를 써야 함'); } });
  assert.equal((await c2.getJson('lawSearch.do', { target: 'law', query: a, display: '50' })).q, a);
  assert.equal((await c2.getJson('lawSearch.do', { target: 'law', query: a + ' 시행령', display: '50' })).q, a + ' 시행령');
  for (const f of fs.readdirSync(dir)) assert.ok(!fs.readFileSync(path.join(dir, f), 'utf8').includes('secretoc'));
});
