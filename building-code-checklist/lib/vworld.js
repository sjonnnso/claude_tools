// VWorld 오픈API 연동: 주소 → 좌표 → 필지(PNU) → 토지이용계획·토지특성
// 참고: https://www.vworld.kr/dev/v4dv_geocoderguide2_s001.do (지오코더),
//       https://www.vworld.kr/dev/v4dv_2ddataguide2_s001.do (2D 데이터, LP_PA_CBND_BUBUN 연속지적도),
//       국가중점데이터 NED API (getLandUseAttr 토지이용계획속성, getLandCharacteristics 토지특성)
import { ZONES } from './zones.js';

export class VWorldClient {
  constructor({ key, domain, fetchImpl = fetch, fixtures = null }) {
    this.key = key;
    this.domain = domain || 'http://localhost';
    this.fetch = fetchImpl;
    this.fixtures = fixtures;
  }

  async get(url, params) {
    if (this.fixtures) return this.fixtures(url, params);
    if (!this.key) throw new Error('VWORLD_KEY 값이 .env 에 없습니다.');
    const u = new URL(url);
    u.search = new URLSearchParams({ key: this.key, domain: this.domain, format: 'json', ...params }).toString();
    const res = await this.fetch(u, { headers: { Referer: this.domain } });
    const body = await res.text();
    try {
      return JSON.parse(body);
    } catch {
      throw new Error(`VWorld 응답을 읽지 못했습니다: ${body.slice(0, 120)}`);
    }
  }

  async geocode(address) {
    for (const type of ['road', 'parcel']) {
      const j = await this.get('https://api.vworld.kr/req/address', {
        service: 'address', request: 'getcoord', version: '2.0', crs: 'epsg:4326',
        address, refine: 'true', simple: 'false', type,
      });
      const r = j?.response;
      if (r?.status === 'OK' && r.result?.point) {
        const s = r.refined?.structure || {};
        return {
          x: Number(r.result.point.x), y: Number(r.result.point.y),
          refined: r.refined?.text || address,
          sido: s.level1 || '', sigungu: s.level2 || '', type,
        };
      }
      if (r?.status === 'ERROR') throw new Error(`VWorld 주소 검색 오류: ${r.error?.text || r.error?.code}`);
    }
    throw new Error('주소를 찾지 못했습니다. 도로명 또는 지번 주소를 정확히 입력해 주세요.');
  }

  async parcelAt(x, y) {
    const j = await this.get('https://api.vworld.kr/req/data', {
      service: 'data', request: 'GetFeature', data: 'LP_PA_CBND_BUBUN', crs: 'EPSG:4326',
      geomFilter: `POINT(${x} ${y})`, geometry: 'false', attribute: 'true', size: '1',
    });
    const f = j?.response?.result?.featureCollection?.features?.[0];
    if (!f) throw new Error('좌표에서 필지를 찾지 못했습니다.');
    const p = f.properties || {};
    return { pnu: p.pnu, jibun: p.jibun, addr: p.addr };
  }

  async landUse(pnu) {
    const j = await this.get('https://api.vworld.kr/ned/data/getLandUseAttr', { pnu, numOfRows: '1000', pageNo: '1' });
    const fields = j?.landUses?.field || [];
    return (Array.isArray(fields) ? fields : [fields]).map((f) => ({
      name: f.prposAreaDstrcCodeNm, relation: f.cnflcAtNm, code: f.prposAreaDstrcCode,
    }));
  }

  async landCharacteristics(pnu) {
    const year = new Date().getFullYear();
    for (const y of [year, year - 1, year - 2]) {
      const j = await this.get('https://api.vworld.kr/ned/data/getLandCharacteristics', { pnu, stdrYear: String(y), numOfRows: '10', pageNo: '1' });
      const fields = j?.landCharacteristicss?.field;
      const f = Array.isArray(fields) ? fields[0] : fields;
      if (f) {
        return {
          area: Number(f.lndpclAr), zone1: f.prposArea1Nm, zone2: f.prposArea2Nm,
          landCategory: f.lndcgrCodeNm, roadSide: f.roadSideCodeNm, year: f.stdrYear || String(y),
        };
      }
    }
    return null;
  }

  // 주소 하나로 대지 정보를 모두 모은다.
  async siteInfo(address) {
    const g = await this.geocode(address);
    const parcel = await this.parcelAt(g.x, g.y);
    const [uses, chars] = await Promise.all([this.landUse(parcel.pnu), this.landCharacteristics(parcel.pnu).catch(() => null)]);
    return summarizeSite({ geocode: g, parcel, uses, chars });
  }
}

export function summarizeSite({ geocode, parcel, uses, chars }) {
  const zoneNames = Object.keys(ZONES);
  const included = uses.filter((u) => u.relation !== '접합');
  const zones = [...new Set(included.map((u) => u.name).filter((n) => zoneNames.includes(n)))];
  if (!zones.length && chars?.zone1 && zoneNames.includes(chars.zone1)) zones.push(chars.zone1);
  const others = [...new Set(included.map((u) => u.name).filter((n) => n && !zoneNames.includes(n)))];
  return {
    address: geocode.refined,
    sido: geocode.sido,
    sigungu: geocode.sigungu,
    point: { x: geocode.x, y: geocode.y },
    pnu: parcel.pnu,
    jibun: parcel.addr || parcel.jibun,
    area: chars?.area || null,
    areaYear: chars?.year || null,
    landCategory: chars?.landCategory || '',
    roadSide: chars?.roadSide || '',
    zone: zones[0] || null,
    zonesAll: zones,
    districts: others,
    landUseRaw: uses,
  };
}
