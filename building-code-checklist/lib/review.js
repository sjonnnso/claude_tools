// 검토 실행: 대지 조회 → 항목 판정 → 근거 조문·조례 원문 수집 → 원문 대조
import { evaluateAll } from './rules.js';
import { checkExpect, fmtDate } from './law.js';

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]);
    }
  }));
  return out;
}

const ORD_KIND_NAMES = {
  '도시계획 조례': ['도시계획 조례', '도시·군계획 조례', '도시군계획 조례'],
  '건축 조례': ['건축 조례'],
  '주차장 설치 및 관리 조례': ['주차장 설치 및 관리 조례', '주차장 조례'],
  '주차장 조례': ['주차장 조례'],
  '환경친화적 자동차': ['환경친화적 자동차', '친환경자동차'],
  '친환경자동차': ['친환경자동차'],
};

export function regionsOf(site) {
  const out = [];
  if (site?.sido) out.push(site.sido);
  const sgg = String(site?.sigungu || '').split(/\s+/)[0];
  if (site?.sido && sgg && !/세종특별자치시/.test(site.sido)) out.push(`${site.sido} ${sgg}`);
  return out;
}

export async function runReview({ address, input = {}, vworld, law }) {
  const warnings = [];
  let site = null;
  if (address) {
    try {
      site = await vworld.siteInfo(address);
    } catch (e) {
      warnings.push(`대지 조회 실패: ${e.message}`);
    }
  }
  if (!site) site = { address: address || '', zone: null, districts: [], area: null };
  if (input.zone && site.zone && input.zone !== site.zone) warnings.push(`입력한 용도지역(${input.zone})이 조회 결과(${site.zone})와 다릅니다. 입력값으로 검토합니다.`);
  if (!site.zone && !input.zone) warnings.push('용도지역을 확인하지 못했습니다. 화면에서 직접 선택하면 건폐율·용적률이 계산됩니다.');
  if (site.zonesAll?.length > 1) warnings.push(`대지가 여러 용도지역에 걸쳐 있습니다: ${site.zonesAll.join(', ')} (국토계획법 제84조 적용 확인)`);

  const { context, items } = evaluateAll(input, site);

  // 1) 법령 원문
  const keyOf = (r) => `${[].concat(r.law).join('/')}|${r.ref}`;
  const uniq = [...new Map(items.flatMap((it) => it.refs).map((r) => [keyOf(r), r])).values()];
  const provisions = new Map();
  const lawErrors = new Set();
  await pool(uniq, 4, async (r) => {
    try {
      provisions.set(keyOf(r), await law.getProvision(r.law, r.ref, r.hint || null));
    } catch (e) {
      lawErrors.add(e.message);
      provisions.set(keyOf(r), { law: r.law, ref: r.ref, found: false, error: e.message, text: '' });
    }
  });
  for (const it of items) {
    it.refs = it.refs.map((r) => {
      const p = provisions.get(keyOf(r)) || {};
      const check = p.found ? checkExpect(p.text, r.expect || []) : null;
      return {
        law: p.law || [].concat(r.law)[0], ref: p.ref || r.ref, requestedRef: r.ref, moved: !!p.moved, title: p.title || '', text: p.text || '', found: !!p.found,
        effectiveDate: fmtDate(p.effectiveDate), link: p.link || '', error: p.error || '',
        check,
      };
    });
    it.verify = verifyStatus(it.refs);
  }

  // 2) 조례 원문
  const regions = regionsOf(site);
  const kinds = [...new Set(items.filter((i) => i.ordinance).flatMap((i) => i.ordinance.kinds))];
  const ordCache = new Map(); // kind -> [{region, ord}]
  if (regions.length) {
    await pool(kinds, 2, async (kind) => {
      const found = [];
      for (const region of regions) {
        try {
          const list = await law.findOrdinances(region, ORD_KIND_NAMES[kind] || [kind]);
          for (const o of list) {
            const body = await law.getOrdinance(o.mst);
            found.push({ region, ...o, body });
          }
        } catch (e) {
          lawErrors.add(`조례 조회(${region} ${kind}): ${e.message}`);
        }
      }
      ordCache.set(kind, found);
    });
  }
  for (const it of items) {
    if (!it.ordinance) continue;
    const re = it.ordinance.title;
    const zone = context.zone;
    const hits = [];
    for (const kind of it.ordinance.kinds) {
      for (const o of ordCache.get(kind) || []) {
        const arts = o.body.articles.filter((a) => re.test(a.title) || re.test(a.text.split('\n')[0]));
        hits.push({
          name: o.body.name || o.name,
          effectiveDate: fmtDate(o.body.effectiveDate || o.effectiveDate),
          link: o.body.link,
          articles: arts.slice(0, 4).map((a) => ({
            title: a.title,
            text: a.text,
            zoneLines: zone ? a.text.split('\n').filter((l) => l.includes(zone)) : [],
          })),
        });
      }
    }
    it.ordinanceHits = hits;
    if (!regions.length) it.ordinanceNote = '지자체를 확인하지 못해 조례를 조회하지 않았습니다.';
    else if (!hits.length) it.ordinanceNote = `${regions.join(', ')}의 관련 조례를 자동으로 찾지 못했습니다. 국가법령정보센터에서 직접 확인하세요.`;
    delete it.ordinance;
  }

  return {
    generatedAt: new Date().toISOString(),
    site,
    context,
    items,
    regions,
    warnings,
    lawErrors: [...lawErrors],
    disclaimer: '이 체크리스트는 공개 API 자료와 AI가 정리한 판정 규칙으로 자동 생성한 참고 자료입니다. 최종 판단은 전문가 검토 필요.',
  };
}

// 근거 조문 대조 상태: 원문 대조 완료 / 원문과 다를 수 있음 / 원문 미확인
export function verifyStatus(refs) {
  if (!refs.length) return { level: 'none', label: '근거 없음' };
  if (refs.some((r) => (r.check && !r.check.ok) || r.moved)) return { level: 'warn', label: '원문과 다를 수 있음' };
  if (refs.some((r) => !r.found)) return { level: 'unknown', label: '원문 일부 미확인' };
  if (refs.some((r) => r.check?.ok)) return { level: 'ok', label: '핵심 수치 원문 대조됨' };
  return { level: 'text', label: '원문 확인됨 (판정은 AI 요약)' };
}
