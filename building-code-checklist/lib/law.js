// 국가법령정보 공동활용 Open API (https://open.law.go.kr) 연동
// - 법령: lawSearch.do?target=law 로 법령을 찾고, lawService.do?target=law 로 본문 전체를 받는다.
// - 자치법규(조례): lawSearch.do?target=ordin, lawService.do?target=ordin
// 받은 본문은 cache/ 폴더에 하루 동안 저장해 같은 법령을 반복 조회하지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const BASE = 'https://www.law.go.kr/DRF';
const DAY = 24 * 60 * 60 * 1000;

export const norm = (s) => String(s ?? '').replace(/[\s·ㆍ•‧]/g, '');

export function asArray(x) {
  if (x == null) return [];
  return Array.isArray(x) ? x : [x];
}

// "제34조의2" -> {no: 34, sub: 2}
export function parseJo(jo) {
  const m = String(jo).match(/제?\s*(\d+)\s*조(?:\s*의\s*(\d+))?/);
  if (!m) return null;
  return { no: Number(m[1]), sub: m[2] ? Number(m[2]) : 0 };
}
// "별표 2" / "별표2의3" -> {no: 2, sub: 3}
export function parseByeol(s) {
  const m = String(s).match(/별표\s*(\d+)(?:\s*의\s*(\d+))?/);
  if (!m) return null;
  return { no: Number(m[1]), sub: m[2] ? Number(m[2]) : 0 };
}

// 객체 트리를 돌며 조건에 맞는 객체를 모두 찾는다.
function walk(node, pred, out = []) {
  if (Array.isArray(node)) node.forEach((n) => walk(n, pred, out));
  else if (node && typeof node === 'object') {
    if (pred(node)) out.push(node);
    for (const v of Object.values(node)) if (v && typeof v === 'object') walk(v, pred, out);
  }
  return out;
}

// 조문 하나의 글자를 순서대로 이어 붙인다 (조문내용 → 항 → 호 → 목).
const TEXT_KEYS = new Set(['조문내용', '항내용', '호내용', '목내용', '조내용']);
export function flattenText(node) {
  const lines = [];
  const visit = (n) => {
    if (Array.isArray(n)) return n.forEach(visit);
    if (!n || typeof n !== 'object') return;
    for (const [k, v] of Object.entries(n)) {
      if (TEXT_KEYS.has(k)) pushText(v);
      else if (v && typeof v === 'object' && k !== '조문참고자료') visit(v);
    }
  };
  const pushText = (v) => {
    if (Array.isArray(v)) v.forEach(pushText);
    else if (typeof v === 'string' && v.trim()) lines.push(v.trim());
  };
  visit(node);
  return lines.join('\n');
}

function flattenAny(v) {
  if (Array.isArray(v)) return v.map(flattenAny).filter(Boolean).join('\n');
  if (v && typeof v === 'object') return Object.values(v).map(flattenAny).filter(Boolean).join('\n');
  return typeof v === 'string' ? v.trim() : '';
}

// lawService(target=law) JSON → { name, effectiveDate, articles: Map, tables: Map }
export function parseLawBody(json) {
  const info = walk(json, (o) => '법령명_한글' in o || '시행일자' in o)[0] || {};
  const articles = new Map();
  for (const a of walk(json, (o) => '조문번호' in o && ('조문내용' in o || '항' in o))) {
    if (a['조문여부'] && a['조문여부'] !== '조문') continue; // 장·절 제목 제외
    const no = Number(a['조문번호']);
    const sub = Number(a['조문가지번호'] || 0);
    const key = sub ? `제${no}조의${sub}` : `제${no}조`;
    if (!articles.has(key)) articles.set(key, { title: a['조문제목'] || '', text: flattenText(a) });
  }
  const tables = new Map();
  for (const b of walk(json, (o) => '별표번호' in o && '별표내용' in o)) {
    if (b['별표구분'] && b['별표구분'] !== '별표') continue; // 서식 제외
    const no = Number(b['별표번호']);
    const sub = Number(b['별표가지번호'] || 0);
    const key = sub ? `별표 ${no}의${sub}` : `별표 ${no}`;
    if (!tables.has(key)) tables.set(key, { title: b['별표제목'] || '', text: flattenAny(b['별표내용']) });
  }
  return {
    name: info['법령명_한글'] || info['법령명한글'] || '',
    effectiveDate: info['시행일자'] || '',
    promulgated: info['공포일자'] || '',
    articles,
    tables,
  };
}

// lawService(target=ordin) JSON → { name, effectiveDate, org, articles: [{title,text}] }
export function parseOrdinBody(json) {
  const info = walk(json, (o) => '자치법규명' in o)[0] || {};
  const articles = [];
  for (const a of walk(json, (o) => '조문번호' in o && ('조내용' in o || '조문내용' in o))) {
    if (a['조문여부'] && !/^(조|조문|Y)$/.test(a['조문여부'])) continue;
    const text = flattenText(a);
    if (!text) continue;
    articles.push({ title: a['조제목'] || a['조문제목'] || '', text });
  }
  return {
    name: info['자치법규명'] || '',
    effectiveDate: info['시행일자'] || '',
    org: info['지자체기관명'] || '',
    articles,
  };
}

export function fmtDate(d) {
  const s = String(d || '');
  return /^\d{8}$/.test(s) ? `${s.slice(0, 4)}.${s.slice(4, 6)}.${s.slice(6)}` : s;
}

export class LawClient {
  constructor({ oc, cacheDir, fetchImpl = fetch, fixtures = null }) {
    this.oc = oc;
    this.cacheDir = cacheDir;
    this.fetch = fetchImpl;
    this.fixtures = fixtures; // 모의(mock) 모드용
    this.mem = new Map();
    if (cacheDir) fs.mkdirSync(cacheDir, { recursive: true });
  }

  async getJson(endpoint, params) {
    if (this.fixtures) return this.fixtures(endpoint, params);
    if (!this.oc) throw new Error('LAW_OC 값이 .env 에 없습니다.');
    const url = new URL(`${BASE}/${endpoint}`);
    url.search = new URLSearchParams({ OC: this.oc, type: 'JSON', ...params }).toString();
    const key = `${endpoint}?${url.search.replace(/OC=[^&]*&?/, '')}`;
    if (this.mem.has(key)) return this.mem.get(key);
    const file = this.cacheDir && path.join(this.cacheDir, crypto.createHash('sha256').update(key).digest('hex') + '.json');
    if (file && fs.existsSync(file) && Date.now() - fs.statSync(file).mtimeMs < DAY) {
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      this.mem.set(key, j);
      return j;
    }
    const res = await this.fetch(url, { headers: { 'User-Agent': 'building-code-checklist/0.1' } });
    // 응답 안 링크에 들어 있는 인증값(OC)은 지워서 저장한다
    const body = (await res.text()).split(this.oc).join('***');
    let json;
    try {
      json = JSON.parse(body);
    } catch {
      throw new Error(`법령 API 응답을 읽지 못했습니다 (OC 값 또는 API 신청 상태를 확인하세요): ${body.slice(0, 120)}`);
    }
    if (file) fs.writeFileSync(file, JSON.stringify(json));
    this.mem.set(key, json);
    return json;
  }

  // 법령명으로 현행 법령을 찾아 본문을 파싱해 돌려준다.
  // name 은 법령명 하나 또는 [새 이름, 옛 이름, ...] 목록 (법령 제명이 바뀐 경우 대비)
  async getLaw(name) {
    const names = Array.isArray(name) ? name : [name];
    const ck = 'law:' + names.join('|');
    if (this.mem.has(ck)) return this.mem.get(ck);
    const p = (async () => {
      let hit = null;
      for (const nm of names) {
        const list = await this.getJson('lawSearch.do', { target: 'law', query: nm, display: '50' });
        const items = walk(list, (o) => '법령명한글' in o && ('법령일련번호' in o || 'MST' in o));
        hit = items.find((o) => norm(o['법령명한글']) === norm(nm));
        if (hit) break;
      }
      if (!hit) throw new Error(`법령을 찾지 못했습니다: ${names.join(' 또는 ')}`);
      const mst = hit['법령일련번호'] || hit['MST'];
      const body = await this.getJson('lawService.do', { target: 'law', MST: String(mst) });
      const parsed = parseLawBody(body);
      parsed.name = parsed.name || hit['법령명한글'];
      parsed.effectiveDate = parsed.effectiveDate || hit['시행일자'];
      parsed.link = `https://www.law.go.kr/법령/${encodeURIComponent(parsed.name.replace(/\s/g, ''))}`;
      return parsed;
    })();
    this.mem.set(ck, p);
    p.catch(() => this.mem.delete(ck));
    return p;
  }

  // 조문 하나 또는 별표 하나를 가져온다.
  // hint(정규식): 조문 제목에 들어 있어야 할 말. 조문 번호가 바뀌어 제목이 다르면 제목으로 다시 찾는다.
  async getProvision(lawName, ref, hint = null) {
    const law = await this.getLaw(lawName);
    const isTable = /별표/.test(ref);
    const map = isTable ? law.tables : law.articles;
    let key;
    if (isTable) {
      const b = parseByeol(ref);
      key = b && (b.sub ? `별표 ${b.no}의${b.sub}` : `별표 ${b.no}`);
    } else {
      const j = parseJo(ref);
      key = j && (j.sub ? `제${j.no}조의${j.sub}` : `제${j.no}조`);
    }
    let item = key && map.get(key);
    let actual = ref;
    let moved = false;
    if (hint && !(item && hint.test(item.title))) {
      const found = [...map.entries()].find(([, v]) => hint.test(v.title));
      if (found) {
        [actual, item] = found;
        moved = actual !== key;
      } else if (item) {
        moved = true; // 번호는 있으나 제목이 예상과 다름
      }
    }
    return {
      law: law.name,
      ref: actual,
      requestedRef: ref,
      moved,
      effectiveDate: law.effectiveDate,
      link: law.link,
      found: !!item,
      title: item?.title || '',
      text: item?.text || '',
    };
  }

  // 지자체 조례 찾기. region: '대구광역시' 또는 '대구광역시 수성구', kind: '건축 조례' 등
  async findOrdinances(region, keywords) {
    const results = [];
    const seen = new Set();
    for (const kw of keywords) {
      const list = await this.getJson('lawSearch.do', { target: 'ordin', query: `${region} ${kw}`, display: '100' });
      const items = walk(list, (o) => '자치법규명' in o && ('자치법규일련번호' in o || '자치법규ID' in o));
      for (const o of items) {
        const name = o['자치법규명'];
        if (!norm(name).startsWith(norm(region))) continue; // 다른 지자체 제외
        if (!/조례$/.test(name.trim())) continue; // 시행규칙 등 제외
        // 시·도 단위로 찾을 때 그 아래 시·군·구 조례(예: 서울특별시 강동구 …)는 제외
        const rest = name.trim().slice(region.length).trim();
        if (/^\S+[시군구]\s/.test(rest) && !/^\S+(특별시|광역시|특별자치시|특별자치도|도)\s/.test(rest)) continue;
        const nk = norm(kw);
        if (nk.endsWith('조례') ? !norm(name).endsWith(nk) : !norm(name).includes(nk)) continue;
        const mst = o['자치법규일련번호'] || o['자치법규ID'];
        if (seen.has(mst)) continue;
        seen.add(mst);
        results.push({ name, mst: String(mst), effectiveDate: o['시행일자'] || '', org: o['지자체기관명'] || '' });
      }
      if (results.length) break; // 첫 키워드에서 찾으면 그만
    }
    // 이름이 가장 짧은 것(=기본 조례)을 우선
    return results.sort((a, b) => a.name.length - b.name.length).slice(0, 1);
  }

  async getOrdinance(mst) {
    const body = await this.getJson('lawService.do', { target: 'ordin', MST: mst });
    const parsed = parseOrdinBody(body);
    parsed.link = `https://www.law.go.kr/자치법규/${encodeURIComponent(parsed.name.replace(/\s/g, ''))}`;
    return parsed;
  }
}

// 조문 원문에 기대한 문구가 있는지 확인 (규칙이 현행 원문과 맞는지 자동 대조)
// 법령 원문의 "1천300", "1천" 같은 숫자 표기를 1300, 1000 으로 바꾼다.
export function korNum(s) {
  return String(s)
    .replace(/(\d+)\s*만\s*(\d+)\s*천\s*(\d{3})?/g, (m, a, b, c) => String(Number(a) * 10000 + Number(b) * 1000 + Number(c || 0)))
    .replace(/(\d+)\s*만(?![\d원])/g, (m, a) => String(Number(a) * 10000))
    .replace(/(\d+)\s*천\s*(\d{3})/g, (m, a, b) => String(Number(a) * 1000 + Number(b)))
    .replace(/(\d+)\s*천/g, (m, a) => String(Number(a) * 1000));
}

export function checkExpect(text, expect = []) {
  if (!expect.length) return null;
  const t = korNum(String(text).replace(/\s+/g, ' '));
  const missing = expect.filter((e) => {
    if (e instanceof RegExp) return !e.test(t);
    return !t.replace(/\s/g, '').includes(korNum(e).replace(/\s/g, ''));
  });
  return { ok: missing.length === 0, missing: missing.map(String) };
}
