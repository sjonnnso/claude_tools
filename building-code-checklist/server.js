// 건축 법규 검토 체크리스트 - 로컬 서버
// 실행: npm start  (모의 데이터로 시험: npm run mock)
// 외부 패키지 없이 Node.js 기본 기능만 사용한다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from './lib/env.js';
import { LawClient } from './lib/law.js';
import { VWorldClient } from './lib/vworld.js';
import { runReview } from './lib/review.js';
import { USES } from './lib/uses.js';
import { ZONES } from './lib/zones.js';
import { mockLaw, mockVWorld } from './lib/mock.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
loadEnv(DIR);
const MOCK = process.argv.includes('--mock') || process.env.MOCK === '1';
const PORT = Number(process.env.PORT || 3000);

const law = new LawClient({ oc: process.env.LAW_OC, cacheDir: MOCK ? null : path.join(DIR, 'cache'), fixtures: MOCK ? mockLaw : null });
const vworld = new VWorldClient({ key: process.env.VWORLD_KEY, domain: process.env.VWORLD_DOMAIN, fixtures: MOCK ? mockVWorld : null });

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function readBody(req) {
  let data = '';
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 1e6) throw new Error('요청이 너무 큽니다');
  }
  return data ? JSON.parse(data) : {};
}

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/api/meta') {
      return send(res, 200, {
        mock: MOCK,
        keys: { vworld: !!process.env.VWORLD_KEY, law: !!process.env.LAW_OC },
        uses: USES,
        zones: Object.keys(ZONES),
      });
    }
    if (url.pathname === '/api/review' && req.method === 'POST') {
      const { address, input } = await readBody(req);
      if (!address && !input?.zone) return send(res, 400, { error: '대지 주소를 입력해 주세요.' });
      if (!input?.use) return send(res, 400, { error: '용도를 선택해 주세요.' });
      const result = await runReview({ address, input, vworld, law });
      result.mock = MOCK;
      return send(res, 200, result);
    }
    // 정적 파일
    const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const file = path.normalize(path.join(DIR, 'public', rel));
    if (!file.startsWith(path.join(DIR, 'public')) || !fs.existsSync(file)) return send(res, 404, { error: 'not found' });
    return send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream');
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: e.message });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`\n건축 법규 검토 체크리스트: http://localhost:${PORT}${MOCK ? '  (모의 데이터 모드)' : ''}`);
    if (!MOCK) {
      if (!process.env.VWORLD_KEY) console.log('  ! VWORLD_KEY 가 .env 에 없습니다.');
      if (!process.env.LAW_OC) console.log('  ! LAW_OC 가 .env 에 없습니다.');
    }
    console.log('  종료하려면 Ctrl + C\n');
  });
}
