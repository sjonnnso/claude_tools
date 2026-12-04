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
