// 화면 동작: 입력 폼 → /api/review 호출 → 체크리스트 표 그리기 → 엑셀/인쇄
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const form = $('#form');
let meta = null;
let last = null;

async function init() {
  meta = await (await fetch('/api/meta')).json();
  const useSel = form.use;
  useSel.innerHTML = '<option value="">선택하세요</option>' + meta.uses.map((u) => `<option>${esc(u.key)}</option>`).join('');
  form.zone.innerHTML += meta.zones.map((z) => `<option>${esc(z)}</option>`).join('');
  useSel.addEventListener('change', fillSubs);
  fillSubs();
  if (meta.mock) $('#mode').textContent = '모의 데이터 모드: 실제 법령·대지 정보가 아닙니다';
  else if (!meta.keys.vworld || !meta.keys.law) $('#mode').textContent = `.env 키 확인 필요: ${[!meta.keys.vworld && 'VWORLD_KEY', !meta.keys.law && 'LAW_OC'].filter(Boolean).join(', ')}`;
  // 마지막 입력값 복원
  try {
    const saved = JSON.parse(localStorage.getItem('bcc-last') || '{}');
    for (const [k, v] of Object.entries(saved)) {
      const el = form.elements[k];
      if (!el) continue;
      if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
      if (k === 'use') fillSubs();
    }
    if (saved.sub) form.sub.value = saved.sub;
  } catch { /* 무시 */ }
}

function fillSubs() {
  const u = meta.uses.find((x) => x.key === form.use.value);
  const subs = u?.subs || [];
  form.sub.innerHTML = subs.length ? subs.map((s) => `<option>${esc(s)}</option>`).join('') : '<option value="">-</option>';
  form.sub.disabled = !subs.length;
}

function readForm() {
  const data = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    data[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim();
  }
  localStorage.setItem('bcc-last', JSON.stringify(data));
  const { address, ...input } = data;
  return { address, input };
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = readForm();
  const btn = $('#run');
  btn.disabled = true;
  $('#status').textContent = '대지 조회와 법령 원문 수집 중... (처음에는 1~2분 걸릴 수 있어요)';
  try {
    const res = await fetch('/api/review', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || res.statusText);
    last = data;
    render(data);
    $('#status').textContent = `완료 · ${new Date(data.generatedAt).toLocaleString('ko-KR')}`;
  } catch (err) {
    $('#status').textContent = `오류: ${err.message}`;
  } finally {
    btn.disabled = false;
  }
});

function render(d) {
  $('#result').hidden = false;
  $('#disclaimer').textContent = (d.mock ? '[모의 데이터] ' : '') + d.disclaimer;
  $('#warnings').innerHTML = [...d.warnings, ...d.lawErrors.map((x) => `법령 조회: ${x}`)].map((w) => `<div class="warn-box">${esc(w)}</div>`).join('');
  const s = d.site; const c = d.context;
  const rows = [
    ['주소', s.address || '-'], ['지번', s.jibun || '-'],
    ['PNU', s.pnu || '-'], ['대지면적', c.siteArea ? `${c.siteArea.toLocaleString()}㎡${s.areaYear ? ` (토지특성 ${s.areaYear})` : ''}` : '-'],
    ['용도지역', c.zone || '-'], ['기타 지역·지구', (s.districts || []).join(', ') || '-'],
    ['용도', `${c.use}${c.sub ? ' / ' + c.sub : ''}`], ['다중이용 여부', c.multiUse ? '다중이용 건축물' : c.semiMultiUse ? '준다중이용 건축물' : '해당없음 (입력값 기준)'],
    ['조례 조회 지자체', (d.regions || []).join(', ') || '-'], ['검토 일시', new Date(d.generatedAt).toLocaleString('ko-KR')],
  ];
  $('#site').innerHTML = `<h2>대지 개요</h2><dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;

  renderTable(d);
}

function renderTable(d) {
  const tbody = $('#sheet tbody');
  const items = $('#hideNa').checked ? d.items.filter((it) => it.status !== '해당없음') : d.items;
  const groups = {};
  items.forEach((it) => { groups[it.group] = (groups[it.group] || 0) + 1; });
  let prev = null;
  tbody.innerHTML = items.map((it) => {
    const na = it.status === '해당없음';
    const groupCell = it.group !== prev ? `<td class="group" rowspan="${groups[it.group]}">${esc(it.group)}</td>` : '';
    prev = it.group;
    return `<tr class="${na ? 'na' : ''}">${groupCell}
      <td class="item">${esc(it.item)}</td>
      <td class="law">${it.refs.map(refHtml).join('')}${ordHtml(it)}</td>
      <td class="result"><span class="st st-${esc(it.status)}">${esc(it.status)}</span><ul>${it.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></td>
      <td class="verify"><span class="vf vf-${it.verify.level}">${esc(it.verify.label)}</span>${it.refs.filter((r) => r.check && !r.check.ok).map((r) => `<div class="missing">${esc(r.ref)}: "${esc(r.check.missing.join(', '))}" 문구 없음</div>`).join('')}${it.refs.filter((r) => r.moved).map((r) => `<div class="missing">${esc(r.requestedRef)} → ${esc(r.ref)} 번호 확인</div>`).join('')}</td>
    </tr>`;
  }).join('');
}

function refHtml(r) {
  let meta = r.found ? `시행 ${r.effectiveDate}` : (r.error ? `원문 조회 실패: ${r.error}` : '원문에서 해당 조문을 찾지 못함');
  if (r.moved) meta += ` · 조문 번호 확인 필요 (규칙은 ${r.requestedRef} 기준, 현행 원문에서는 ${r.ref})`;
  const name = `${r.law} ${r.ref}${r.title ? ` (${r.title})` : ''}`;
  return `<div class="ref"><div class="ref-name">${r.link ? `<a href="${esc(r.link)}" target="_blank" rel="noopener">${esc(name)}</a>` : esc(name)}</div>
    <div class="ref-meta">${esc(meta)}</div>
    ${r.found ? `<details><summary>원문 보기</summary><pre>${esc(r.text)}</pre></details>` : ''}</div>`;
}

function ordHtml(it) {
  if (it.ordinanceNote) return `<div class="ord"><span class="ord-title">조례</span> <span class="ref-meta">${esc(it.ordinanceNote)}</span></div>`;
  if (!it.ordinanceHits) return '';
  return it.ordinanceHits.map((o) => `<div class="ord"><div class="ord-title">${o.link ? `<a href="${esc(o.link)}" target="_blank" rel="noopener">${esc(o.name)}</a>` : esc(o.name)}</div>
    <div class="ref-meta">시행 ${esc(o.effectiveDate)}${o.articles.length ? '' : ' · 관련 조문을 자동으로 찾지 못함 (원문 직접 확인)'}</div>
    ${o.articles.map((a) => `${a.zoneLines.length ? `<div class="zone-line">${esc(a.zoneLines.join(' / '))}</div>` : ''}<details><summary>${esc(a.title || '조문')} 원문 보기</summary><pre>${esc(a.text)}</pre></details>`).join('')}</div>`).join('');
}

$('#hideNa').addEventListener('change', () => { if (last) renderTable(last); });
$('#print').addEventListener('click', () => window.print());
$('#xlsx').addEventListener('click', () => {
  if (!last) return;
  const d = last;
  const refText = (it) => [
    ...it.refs.map((r) => `${r.law} ${r.ref}${r.title ? `(${r.title})` : ''} [시행 ${r.effectiveDate || '미확인'}]\n${r.text}`),
    ...(it.ordinanceHits || []).flatMap((o) => o.articles.map((a) => `${o.name} [시행 ${o.effectiveDate}] ${a.title}\n${a.text}`)),
  ].join('\n\n');
  const rows = [
    [`${new Date(d.generatedAt).toLocaleDateString('ko-KR')} 법규검토 - ${d.site.address || ''}`],
    [d.disclaimer],
    [`용도지역: ${d.context.zone || '-'} / 대지면적: ${d.context.siteArea ?? '-'}㎡ / 용도: ${d.context.use} ${d.context.sub || ''}`],
    ['구분', '항목', '근거 조문', '검토 결과', '원문 대조'],
    ...d.items.map((it) => [it.group, it.item, refText(it).slice(0, 32000), `● ${it.status}\n${it.lines.join('\n')}`, it.verify.label]),
  ];
  const name = `법규검토_${(d.site.address || '대지').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40)}.xlsx`;
  if (window.XLSX) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 10 }, { wch: 20 }, { wch: 90 }, { wch: 45 }, { wch: 16 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '법규검토');
    XLSX.writeFile(wb, name);
  } else {
    // 인터넷이 막혀 엑셀 라이브러리를 못 불러온 경우 CSV 로 저장
    const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    a.download = name.replace(/\.xlsx$/, '.csv');
    a.click();
  }
});

init();
// 화면이 열려 있는 동안 서버에 신호를 보낸다 (아이콘으로 켠 서버는 신호가 15분 끊기면 꺼짐)
setInterval(() => fetch('/api/ping').catch(() => {}), 60 * 1000);
