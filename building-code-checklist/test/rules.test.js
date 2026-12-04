import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateAll, parkingRate, makeContext, isMultiUse, isSemiMultiUse, RULES } from '../lib/rules.js';

const site = { zone: '제2종일반주거지역', area: 1000, districts: [], sido: '서울특별시', sigungu: '강남구' };
const byId = (r, id) => r.items.find((i) => i.id === id);

test('모든 항목이 근거 조문과 판정 결과를 가진다', () => {
  const r = evaluateAll({ use: '문화및집회시설', sub: '공연장', gfa: 3000, floorsAbove: 4 }, site);
  assert.equal(r.items.length, RULES.length);
  for (const it of r.items) {
    assert.ok(it.refs.length > 0, `${it.id} 근거 없음`);
    assert.ok(['해당', '해당없음', '조건부', '확인필요', '해당(난간)'].includes(it.status), `${it.id} 상태 ${it.status}`);
    assert.ok(it.lines.length > 0, `${it.id} 결과 문구 없음`);
    for (const ref of it.refs) assert.ok(ref.law && ref.ref, `${it.id} 근거 형식`);
  }
});

test('건폐율·용적률: 대지면적 × 시행령 상한', () => {
  const r = evaluateAll({ use: '업무시설', sub: '일반업무시설' }, site);
  assert.match(byId(r, 'bcr').lines.join(), /1,000㎡ × 60% = 600㎡/);
  assert.match(byId(r, 'far').lines.join(), /1,000㎡ × 250% = 2,500㎡/);
});

test('일조 높이제한: 일반주거지역은 해당, 상업지역은 해당없음', () => {
  assert.equal(byId(evaluateAll({ use: '업무시설' }, site), 'sunlight').status, '해당');
  assert.equal(byId(evaluateAll({ use: '업무시설' }, { ...site, zone: '일반상업지역' }), 'sunlight').status, '해당없음');
});

test('직통계단: 공연장 관람실 200㎡ 이상이면 2개소', () => {
  const r = evaluateAll({ use: '문화및집회시설', sub: '공연장', assemblyArea: 250 }, site);
  assert.match(byId(r, 'direct-stair').lines.join(), /2개소 이상 설치/);
});

test('관람실 출구 유효너비 합계 = 면적/100 × 0.6 (첨부 검토서 400㎡ → 2.4m)', () => {
  const r = evaluateAll({ use: '문화및집회시설', sub: '공연장', assemblyArea: 400 }, site);
  assert.match(byId(r, 'auditorium-exit').lines.join(), /= 2\.4m/);
});

test('부설주차장: 문화집회 150㎡당 1대, 근생 200㎡당 1대', () => {
  assert.equal(parkingRate(makeContext({ use: '문화및집회시설', sub: '공연장' })).per, 150);
  assert.equal(parkingRate(makeContext({ use: '제2종근린생활시설', sub: '기타' })).per, 200);
  assert.ok(parkingRate(makeContext({ use: '공동주택', sub: '아파트' })).text);
  const r = evaluateAll({ use: '문화및집회시설', sub: '공연장', gfa: 1500 }, site);
  assert.match(byId(r, 'parking').lines.join(), /1,500㎡ ÷ 150 = 10대/);
});

test('다중이용·준다중이용 판정', () => {
  assert.equal(isMultiUse(makeContext({ use: '문화및집회시설', sub: '공연장', gfa: 5000 })), true);
  assert.equal(isSemiMultiUse(makeContext({ use: '문화및집회시설', sub: '공연장', gfa: 1200 })), true);
  assert.equal(isMultiUse(makeContext({ use: '업무시설', floorsAbove: 16 })), true);
});

test('녹지지역 조경 예외, 200㎡ 미만 대지 해당없음', () => {
  assert.equal(byId(evaluateAll({ use: '업무시설' }, { ...site, zone: '자연녹지지역' }), 'landscape').status, '조건부');
  assert.equal(byId(evaluateAll({ use: '업무시설' }, { ...site, area: 150 }), 'landscape').status, '해당없음');
});

test('입력이 없으면 조건부로 남긴다', () => {
  const r = evaluateAll({ use: '업무시설' }, site);
  assert.equal(byId(r, 'elevator').status, '조건부');
  assert.equal(byId(r, 'lightning').status, '조건부');
});

test('직접 입력한 용도지역이 조회값보다 우선', () => {
  const r = evaluateAll({ use: '업무시설', zone: '준주거지역' }, site);
  assert.equal(r.context.zone, '준주거지역');
});
