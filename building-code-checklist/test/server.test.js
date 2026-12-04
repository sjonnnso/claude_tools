// 모의 모드로 서버 전체 흐름 확인
import test from 'node:test';
import assert from 'node:assert/strict';

process.argv.push('--mock');
const { server } = await import('../server.js');

test('모의 모드: /api/review 전체 흐름', async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const meta = await (await fetch(`http://127.0.0.1:${port}/api/meta`)).json();
    assert.equal(meta.mock, true);
    const res = await fetch(`http://127.0.0.1:${port}/api/review`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address: '대구 수성구 예시로 1', input: { use: '문화및집회시설', sub: '공연장', gfa: 1500, floorsAbove: 3, assemblyArea: 400 } }),
    });
    const d = await res.json();
    assert.equal(res.status, 200, JSON.stringify(d));
    assert.equal(d.site.zone, '자연녹지지역');
    assert.equal(d.site.area, 1700);
    assert.deepEqual(d.regions, ['대구광역시', '대구광역시 수성구']);
    assert.match(d.disclaimer, /최종 판단은 전문가 검토 필요/);
    const bcr = d.items.find((i) => i.id === 'bcr');
    assert.equal(bcr.verify.level, 'ok', JSON.stringify(bcr.refs));
    assert.ok(bcr.ordinanceHits.length >= 1);
    assert.ok(bcr.ordinanceHits[0].articles[0].zoneLines.length >= 1);
    const parking = d.items.find((i) => i.id === 'parking');
    assert.ok(parking.ordinanceHits.some((o) => o.articles.length));
    const html = await (await fetch(`http://127.0.0.1:${port}/`)).text();
    assert.match(html, /건축 법규 검토 체크리스트/);
    const bad = await fetch(`http://127.0.0.1:${port}/../server.js`);
    assert.notEqual(bad.status, 200);
  } finally {
    server.close();
  }
});
