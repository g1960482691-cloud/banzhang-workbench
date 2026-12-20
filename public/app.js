'use strict';

const CATEGORIES = ['荣誉证书', '团日活动', '活动照片-全班', '活动照片-个人', '待确认'];
const CAT_COLOR_VARS = ['--cat-1', '--cat-2', '--cat-3', '--cat-4', '--cat-5'];
const VIEW_TITLES = { overview: '首页', records: '记录库', members: '成员档案', background: '背景设置' };

const state = { category: '', q: '', person: '', groupByDate: false, view: 'grid', currentView: 'overview' };
let currentBg = '';
let currentOpacity = 30;

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function catIndex(name) { const i = CATEGORIES.indexOf(name); return i === -1 ? 4 : i; }
function catVar(name) { return CAT_COLOR_VARS[catIndex(name)]; }
function dot(name) { return `<span class="dot" style="background:var(${catVar(name)})"></span>`; }

async function api(path, opts) {
  const r = await fetch(path, opts);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

/* ===== 主题 + 背景 ===== */
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  document.getElementById('themeToggle').textContent = theme === 'dark' ? '浅色' : '深色';
  try { localStorage.setItem('theme', theme); } catch (_) {}
  applyBackground(currentBg);
}
function applyBackground(url) {
  currentBg = url || '';
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const alpha = (100 - currentOpacity) / 100;
  const rgb = dark ? '16,14,14' : '255,255,255';
  const overlay = `rgba(${rgb},${alpha.toFixed(2)})`;
  if (currentBg) {
    document.body.style.background = `linear-gradient(${overlay}, ${overlay}), url("${currentBg}") center / cover fixed no-repeat`;
    try { localStorage.setItem('bg', currentBg); } catch (_) {}
  } else {
    document.body.style.background = '';
    try { localStorage.removeItem('bg'); } catch (_) {}
  }
  try { localStorage.setItem('bgOpacity', currentOpacity); } catch (_) {}
}
function initTheme() {
  let t = 'light';
  try { t = localStorage.getItem('theme') || 'light'; } catch (_) {}
  applyTheme(t);
  try { currentBg = localStorage.getItem('bg') || ''; } catch (_) {}
  try { currentOpacity = parseInt(localStorage.getItem('bgOpacity') || '30', 10) || 0; } catch (_) {}
  applyBackground(currentBg);
  document.getElementById('themeToggle').addEventListener('click', () => {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    if (state.currentView === 'overview') loadStats();
  });
}

/* ===== 背景设置 ===== */
async function loadBackgrounds() {
  let data;
  try { data = await api('/api/backgrounds'); } catch (_) { data = { backgrounds: [] }; }
  const grid = document.getElementById('bgGrid');
  let html = `<div class="bg-item ${!currentBg ? 'active' : ''}" data-url=""><div class="bg-thumb no-bg">无背景</div><div class="bg-name">无背景</div></div>`;
  for (const b of data.backgrounds) {
    const act = currentBg === b.url ? 'active' : '';
    html += `<div class="bg-item ${act}" data-url="${esc(b.url)}" data-name="${esc(b.name)}"><div class="bg-thumb" style="background-image:url('${esc(b.url)}')"></div><button class="bg-del" type="button" title="删除">×</button><div class="bg-name">${esc(b.name)}</div></div>`;
  }
  grid.innerHTML = html;
  grid.querySelectorAll('.bg-item').forEach(el => el.addEventListener('click', () => {
    applyBackground(el.dataset.url || '');
    loadBackgrounds();
  }));
  grid.querySelectorAll('.bg-del').forEach(btn => btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const item = btn.closest('.bg-item');
    if (!confirm('删除这张背景？')) return;
    const isUpload = item.dataset.url.indexOf('/uploads/') !== -1;
    await fetch('/api/background/delete?name=' + encodeURIComponent(item.dataset.name) + '&dir=' + (isUpload ? 'uploads' : 'root'), { method: 'POST' });
    if (currentBg === item.dataset.url) applyBackground('');
    loadBackgrounds();
  }));
}
async function uploadBackground(file) {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
  const r = await fetch('/api/background/upload?ext=' + encodeURIComponent(ext), { method: 'POST', body: file });
  const j = await r.json();
  if (j.ok) { applyBackground(j.url); loadBackgrounds(); }
}

/* ===== 概览 ===== */
function renderHero(total) { document.getElementById('heroTotal').textContent = total; }
function renderTiles(stats) {
  const items = [
    { cls: 'g1', cat: '荣誉证书', num: stats.byCategory['荣誉证书'] || 0 },
    { cls: 'g2', cat: '团日活动', num: stats.byCategory['团日活动'] || 0 },
    { cls: 'g3', cat: '活动照片-个人', num: stats.byCategory['活动照片-个人'] || 0 },
    { cls: 'g4', cat: '活动照片-全班', num: stats.byCategory['活动照片-全班'] || 0 },
  ];
  document.getElementById('tiles').innerHTML = items.map(i =>
    `<div class="tile ${i.cls}">
      <div class="num">${i.num}</div>
      <div class="lbl">${esc(i.cat)}</div>
      <div class="tile-btns">
        <button class="tile-upload" data-cat="${esc(i.cat)}" type="button">上传</button>
        <button class="tile-view" data-cat="${esc(i.cat)}" type="button">查看</button>
      </div>
    </div>`
  ).join('');
  document.querySelectorAll('.tile-upload').forEach(b => b.addEventListener('click', () => openUploadModal(b.dataset.cat, '')));
  document.querySelectorAll('.tile-view').forEach(b => b.addEventListener('click', () => {
    state.category = b.dataset.cat;
    document.getElementById('fCategory').value = b.dataset.cat;
    switchView('records');
  }));
}

function makeTip(container) {
  const tip = document.createElement('div');
  tip.className = 'viz-tip';
  container.appendChild(tip);
  return tip;
}
function bindTip(container, tip) {
  container.addEventListener('mousemove', (e) => {
    const r = container.getBoundingClientRect();
    tip.style.left = (e.clientX - r.left + 12) + 'px';
    tip.style.top = (e.clientY - r.top - 12) + 'px';
  });
}

function renderCategoryChart(stats) {
  const el = document.getElementById('chartCategory');
  const items = CATEGORIES.map(c => ({ name: c, value: stats.byCategory[c] || 0 }));
  const width = Math.max(320, el.clientWidth || 560);
  const labelW = 118, valueW = 42, rowH = 40, topPad = 8, barH = 18;
  const barArea = width - labelW - valueW - 10;
  const height = topPad + items.length * rowH + 6;
  if (items.every(x => x.value === 0)) {
    el.innerHTML = `<div class="muted" style="padding:14px 0">暂无数据 — 拖入照片后这里会出现统计。</div>`;
    return;
  }
  const max = Math.max(1, ...items.map(x => x.value));
  let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="分类统计条形图">`;
  for (let g = 1; g <= 4; g++) {
    const x = labelW + (barArea * g / 4);
    svg += `<line x1="${x}" y1="${topPad}" x2="${x}" y2="${height - 8}" stroke="var(--grid)" stroke-width="1"/>`;
  }
  items.forEach((it, i) => {
    const y = topPad + i * rowH;
    const bw = Math.max(0, (it.value / max) * barArea);
    svg += `<text class="bar-label" x="${labelW - 10}" y="${y + barH / 2 + 4}" text-anchor="end">${esc(it.name)}</text>`;
    svg += `<rect x="${labelW}" y="${y}" width="${bw}" height="${barH}" rx="4" fill="var(${CAT_COLOR_VARS[i]})" data-name="${esc(it.name)}" data-value="${it.value}"/>`;
    svg += `<text class="bar-value" x="${labelW + bw + 8}" y="${y + barH / 2 + 4}">${it.value}</text>`;
  });
  svg += `</svg>`;
  el.innerHTML = svg;
  const tip = makeTip(el); bindTip(el, tip);
  el.querySelectorAll('rect').forEach(r => {
    r.addEventListener('mouseenter', () => { tip.style.opacity = '1'; tip.textContent = r.dataset.name + '：' + r.dataset.value + ' 条'; });
    r.addEventListener('mouseleave', () => { tip.style.opacity = '0'; });
  });
}

function renderMonthChart(stats) {
  const el = document.getElementById('chartMonth');
  const months = stats.byMonth || [];
  if (!months.length) { el.innerHTML = `<div class="muted" style="padding:14px 0">暂无数据。</div>`; return; }
  const width = Math.max(320, el.clientWidth || 560);
  const height = 210, padL = 30, padB = 24, padT = 12;
  const max = Math.max(1, ...months.map(m => m.c));
  const innerW = width - padL - 8, innerH = height - padT - padB;
  const n = months.length, slot = innerW / n, barW = Math.min(40, slot * 0.6);
  let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="按月新增柱状图">`;
  for (let g = 1; g <= 4; g++) {
    const y = padT + (innerH * g / 4);
    svg += `<line x1="${padL}" y1="${y}" x2="${width - 8}" y2="${y}" stroke="var(--grid)" stroke-width="1"/>`;
  }
  months.forEach((m, i) => {
    const x = padL + slot * i + (slot - barW) / 2;
    const bh = Math.max(0, (m.c / max) * innerH);
    const y = padT + innerH - bh;
    svg += `<rect x="${x}" y="${y}" width="${barW}" height="${bh}" rx="4" fill="var(--cat-1)" data-name="${esc(m.m)}" data-value="${m.c}"/>`;
    svg += `<text class="bar-value" x="${x + barW / 2}" y="${y - 5}" text-anchor="middle">${m.c}</text>`;
    svg += `<text class="axis-text" x="${x + barW / 2}" y="${height - 8}" text-anchor="middle">${esc(m.m)}</text>`;
  });
  svg += `</svg>`;
  el.innerHTML = svg;
  const tip = makeTip(el); bindTip(el, tip);
  el.querySelectorAll('rect').forEach(r => {
    r.addEventListener('mouseenter', () => { tip.style.opacity = '1'; tip.textContent = r.dataset.name + '：' + r.dataset.value + ' 条'; });
    r.addEventListener('mouseleave', () => { tip.style.opacity = '0'; });
  });
}

function renderPeople(stats) {
  const wrap = document.getElementById('peopleChips');
  const people = stats.byPeople || [];
  if (!people.length) { wrap.innerHTML = `<span class="chip ghost">暂无成员信息 — 识别到人物后自动出现</span>`; return; }
  let html = `<span class="chip ${state.person === '' ? 'active' : ''}" data-p="">全部</span>`;
  html += people.map(p =>
    `<span class="chip ${state.person === p.people ? 'active' : ''}" data-p="${esc(p.people)}">${esc(p.people)}<span class="c">${p.c}</span></span>`
  ).join('');
  wrap.innerHTML = html;
  wrap.querySelectorAll('.chip').forEach(c => {
    c.addEventListener('click', () => {
      state.person = c.dataset.p || '';
      document.getElementById('fPerson').value = state.person;
      renderPeople(stats);
      loadPhotos();
    });
  });
}

async function loadStats() {
  const stats = await api('/api/stats');
  renderHero(stats.total);
  renderTiles(stats);
  renderCategoryChart(stats);
  renderMonthChart(stats);
  renderPeople(stats);
}

/* ===== 记录库 ===== */
function cardHTML(p) {
  const src = '/photos/' + encodeURI(p.relative_path);
  const sub = [p.people ? ('人物：' + p.people) : '', (p.created_at || '').slice(0, 10)].filter(Boolean).join(' · ');
  return `<div class="photo-card" data-id="${p.id}" data-src="${src}" data-cat="${esc(p.category)}" data-desc="${esc(p.description)}" data-people="${esc(p.people)}" data-date="${esc(p.event_date)}" data-created="${esc((p.created_at || '').slice(0, 10))}">
    <div class="thumb-wrap">
      <img class="thumb" loading="lazy" src="${src}" alt="${esc(p.description || p.filename)}">
      <button class="photo-del" data-id="${p.id}" title="删除">×</button>
    </div>
    <div class="meta">
      <div class="badge-row">${dot(p.category)}<span class="lbl">${esc(p.category)}</span></div>
      <div class="desc">${esc(p.description || p.filename)}</div>
      <div class="sub">${esc(sub)}</div>
    </div>
  </div>`;
}
function renderGallery(rows) {
  const g = document.getElementById('gallery');
  if (!rows.length) { g.innerHTML = `<div class="muted" style="padding:14px 0">没有符合条件的记录。</div>`; return; }
  if (!state.groupByDate) {
    g.innerHTML = rows.map(cardHTML).join('');
  } else {
    const groups = new Map();
    for (const p of rows) {
      const d = (p.created_at || '').slice(0, 10) || '未知日期';
      if (!groups.has(d)) groups.set(d, []);
      groups.get(d).push(p);
    }
    let html = '';
    for (const [d, list] of groups) {
      html += `<div class="date-group"><div class="d">${esc(d)}<span>${list.length} 条</span></div></div>`;
      html += list.map(cardHTML).join('');
    }
    g.innerHTML = html;
  }
  g.querySelectorAll('.photo-card').forEach(c => c.addEventListener('click', () => openLightbox(c.dataset)));
  g.querySelectorAll('.photo-del').forEach(b => b.addEventListener('click', (e) => { e.stopPropagation(); deletePhoto(b.dataset.id); }));
}
function renderTable(rows) {
  const t = document.getElementById('photoTable');
  if (!rows.length) { t.innerHTML = ''; return; }
  let html = `<table><thead><tr><th></th><th>文件名</th><th>分类</th><th>描述</th><th>人物</th><th>事件日期</th><th>新增日期</th><th></th></tr></thead><tbody>`;
  html += rows.map(p => `<tr>
    <td class="thumb"><img loading="lazy" src="/photos/${encodeURI(p.relative_path)}" alt=""></td>
    <td>${esc(p.filename)}</td>
    <td><div class="badge-row">${dot(p.category)}<span class="lbl">${esc(p.category)}</span></div></td>
    <td>${esc(p.description)}</td>
    <td>${esc(p.people)}</td>
    <td>${esc(p.event_date)}</td>
    <td>${esc((p.created_at || '').slice(0, 10))}</td>
    <td><button class="photo-del-table" data-id="${p.id}">删除</button></td>
  </tr>`).join('');
  html += `</tbody></table>`;
  t.innerHTML = html;
  t.querySelectorAll('.photo-del-table').forEach(b => b.addEventListener('click', () => deletePhoto(b.dataset.id)));
}
async function loadPhotos() {
  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  if (state.person) params.set('person', state.person);
  if (state.category) params.set('category', state.category);
  params.set('limit', '1000');
  const data = await api('/api/photos?' + params.toString());
  document.getElementById('resultCount').textContent = `共 ${data.total} 条`;
  renderGallery(data.rows);
  renderTable(data.rows);
  applyView();
}
function applyView() {
  const g = document.getElementById('gallery'), t = document.getElementById('photoTable');
  const bG = document.getElementById('btnGrid'), bT = document.getElementById('btnTable');
  if (state.view === 'grid') { g.hidden = false; t.hidden = true; bG.classList.add('active'); bT.classList.remove('active'); }
  else { g.hidden = true; t.hidden = false; bT.classList.add('active'); bG.classList.remove('active'); }
}

async function deletePhoto(id) {
  if (!confirm('确定删除这张照片？')) return;
  await fetch('/api/photos/delete', { method: 'POST', body: JSON.stringify({ id }) });
  loadPhotos(); loadStats(); loadMembers();
}

/* ===== 大图 ===== */
let allMembers = [];
let currentPhotoId = null;
let currentStudentName = '';
let pendingFiles = [];
async function openLightbox(d) {
  document.getElementById('lightboxImg').src = d.src;
  document.getElementById('lightboxImg').alt = d.desc;
  document.getElementById('lightboxMeta').innerHTML =
    `<div class="m"><b>${esc(d.cat)}</b> · ${esc(d.desc)}<br>人物：${esc(d.people || '—')} · 事件日期：${esc(d.date || '—')} · 新增：${esc(d.created || '—')}</div>`;
  document.getElementById('lightbox').hidden = false;
  currentPhotoId = d.id;
  const sel = document.getElementById('lbPerson');
  if (!allMembers.length) { try { const md = await api('/api/members'); allMembers = md.members; } catch (_) { allMembers = []; } }
  let opts = '<option value="">（未指定）</option><option value="多人">多人</option>';
  for (const m of allMembers) opts += `<option value="${esc(m.name)}">${esc(m.name)}</option>`;
  sel.innerHTML = opts;
  sel.value = d.people || '';
}
function closeLightbox() { document.getElementById('lightbox').hidden = true; }

/* ===== 拖拽上传 ===== */
function readEntry(entry, baseRel, out, done) {
  if (entry.isFile) {
    entry.file(f => { out.push({ file: f, rel: baseRel ? baseRel + '/' + entry.name : entry.name }); done(); }, () => done());
  } else if (entry.isDirectory) {
    const rel = baseRel ? baseRel + '/' + entry.name : entry.name;
    const reader = entry.createReader();
    const batch = () => reader.readEntries(entries => {
      if (!entries.length) { done(); return; }
      let pending = entries.length;
      entries.forEach(e => readEntry(e, rel, out, () => { pending--; if (!pending) batch(); }));
    }, () => done());
    batch();
  } else { done(); }
}
function collectDrop(dt) {
  const items = dt.items ? Array.from(dt.items) : [];
  if (items.length && items[0].webkitGetAsEntry) {
    return new Promise(resolve => {
      const out = [];
      let pending = items.length;
      items.forEach(item => {
        const entry = item.webkitGetAsEntry ? item.webkitGetAsEntry() : null;
        if (!entry) { pending--; if (!pending) resolve(out); return; }
        readEntry(entry, '', out, () => { pending--; if (!pending) resolve(out); });
      });
    });
  }
  return Promise.resolve(Array.from(dt.files || []).map(f => ({ file: f, rel: f.name })));
}
async function uploadEntries(entries) {
  if (!entries.length) return;
  const status = document.getElementById('dzStatus');
  status.hidden = false;
  const batch = 'b' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
  let done = 0;
  try {
    for (const it of entries) {
      status.textContent = `正在上传 ${++done}/${entries.length}：${it.file.name}`;
      await fetch('/api/upload?batch=' + encodeURIComponent(batch) + '&path=' + encodeURIComponent(it.rel), { method: 'POST', body: it.file });
    }
    status.textContent = `已提交 ${entries.length} 个文件，正在识别归档…`;
    await fetch('/api/commit?batch=' + encodeURIComponent(batch), { method: 'POST' });
    setTimeout(loadStats, 5000);
    setTimeout(loadStats, 13000);
  } catch (e) {
    status.textContent = '上传失败：' + e.message;
  }
}

/* ===== 成员档案 ===== */
function renderMembers(list) {
  const t = document.getElementById('memberTable');
  if (!list.length) {
    t.innerHTML = `<div class="muted" style="padding:14px 0">还没有成员 — 点右上角「导入 Excel」一键导入班级名单。</div>`;
    return;
  }
  let html = `<table><thead><tr><th>姓名</th><th>学号</th><th>照片</th><th>操作</th></tr></thead><tbody>`;
  html += list.map(m => `<tr>
    <td><b>${esc(m.name)}</b></td>
    <td>${esc(m.student_id)}</td>
    <td>${m.photo_count || 0} 张</td>
    <td>
      <button class="btn-view" data-name="${esc(m.name)}" data-sid="${esc(m.student_id)}" data-count="${m.photo_count || 0}" type="button">查看档案</button>
      <button class="btn-export" data-name="${esc(m.name)}" type="button">导出</button>
      <button class="btn-open" data-name="${esc(m.name)}" type="button">WPS打开</button>
    </td>
  </tr>`).join('');
  html += `</tbody></table>`;
  t.innerHTML = html;
  t.querySelectorAll('.btn-view').forEach(b => b.addEventListener('click', () => openStudentDetail({ name: b.dataset.name, student_id: b.dataset.sid, photo_count: b.dataset.count })));
  t.querySelectorAll('.btn-export').forEach(b => b.addEventListener('click', () => { window.location = '/api/export/member?name=' + encodeURIComponent(b.dataset.name); }));
  t.querySelectorAll('.btn-open').forEach(b => b.addEventListener('click', async () => { await fetch('/api/export/member/open?name=' + encodeURIComponent(b.dataset.name)); }));
}

async function openStudentDetail(m) {
  currentStudentName = m.name;
  document.getElementById('stuName').textContent = m.name;
  document.getElementById('stuSub').textContent = '学号 ' + (m.student_id || '—') + ' · 共 ' + (m.photo_count || 0) + ' 张照片';
  document.getElementById('studentModal').hidden = false;
  await loadStudentPhotos(m.name);
}
async function loadStudentPhotos(name) {
  const data = await api('/api/photos?person=' + encodeURIComponent(name) + '&limit=1000');
  const el = document.getElementById('stuPhotos');
  if (!data.rows.length) { el.innerHTML = '<div class="muted" style="padding:10px 0">这个同学还没有照片（可在记录库点开照片，在下方「人物」里手动指定；识别能认出名字时也会自动归档）。</div>'; return; }
  const groups = {};
  for (const p of data.rows) { (groups[p.category] = groups[p.category] || []).push(p); }
  let html = '';
  for (const cat of CATEGORIES) {
    if (!groups[cat] || !groups[cat].length) continue;
    html += `<div class="stu-cat-title">${dot(cat)}${esc(cat)}<span>${groups[cat].length} 张</span></div><div class="stu-grid">`;
    html += groups[cat].map(p => `<img class="stu-thumb" loading="lazy" src="/photos/${encodeURI(p.relative_path)}" data-id="${p.id}" data-src="/photos/${encodeURI(p.relative_path)}" data-cat="${esc(p.category)}" data-desc="${esc(p.description)}" data-people="${esc(p.people)}" data-date="${esc(p.event_date)}" data-created="${esc((p.created_at || '').slice(0, 10))}" alt="">`).join('');
    html += '</div>';
  }
  el.innerHTML = html;
  el.querySelectorAll('.stu-thumb').forEach(img => img.addEventListener('click', () => openLightbox(img.dataset)));
}
async function loadMembers() {
  const q = document.getElementById('memberQ').value.trim();
  const data = await api('/api/members?q=' + encodeURIComponent(q));
  document.getElementById('memberCount').textContent = `共 ${data.total} 人`;
  renderMembers(data.members);
}
async function importMembers(file) {
  const status = document.getElementById('memberCount');
  status.textContent = '正在导入…';
  try {
    const r = await fetch('/api/members/import', { method: 'POST', body: file });
    const j = await r.json();
    if (j.ok) { status.textContent = `导入成功，共 ${j.total} 人`; loadMembers(); }
    else { status.textContent = '导入失败：' + (j.error || '未知错误'); alert('导入失败：' + (j.error || '未知错误')); }
  } catch (e) {
    status.textContent = '导入失败';
    alert('导入出错：' + e.message);
  }
}

/* ===== 导航拖动排序 ===== */
function saveNavOrder() {
  const order = [...document.querySelectorAll('.side-item')].map(a => a.dataset.view);
  try { localStorage.setItem('navOrder', JSON.stringify(order)); } catch (_) {}
}
function applyNavOrder() {
  let order = ['overview', 'records', 'members', 'background'];
  try { order = JSON.parse(localStorage.getItem('navOrder')) || order; } catch (_) {}
  const nav = document.querySelector('.side-nav');
  const map = {};
  nav.querySelectorAll('.side-item').forEach(a => { map[a.dataset.view] = a; });
  order.forEach(k => { if (map[k]) nav.appendChild(map[k]); });
}
function initNavReorder() {
  applyNavOrder();
  const nav = document.querySelector('.side-nav');
  nav.querySelectorAll('.side-item').forEach(a => { a.draggable = true; });
  nav.addEventListener('dragstart', e => {
    if (e.target.classList && e.target.classList.contains('side-item')) e.target.classList.add('dragging');
  });
  nav.addEventListener('dragover', e => {
    e.preventDefault();
    const dragging = nav.querySelector('.dragging');
    if (!dragging) return;
    const els = [...nav.querySelectorAll('.side-item')].filter(a => a !== dragging);
    const after = els.reduce((closest, child) => {
      const box = child.getBoundingClientRect();
      const offset = e.clientY - box.top - box.height / 2;
      if (offset < 0 && offset > closest.offset) return { offset, element: child };
      return closest;
    }, { offset: -Infinity }).element;
    if (after == null) nav.appendChild(dragging);
    else nav.insertBefore(dragging, after);
  });
  nav.addEventListener('dragend', () => {
    nav.querySelectorAll('.side-item').forEach(a => a.classList.remove('dragging'));
    saveNavOrder();
  });
}

/* ===== 班级简介 ===== */
let classInfo = null;
async function loadClassInfo() {
  try { classInfo = await api('/api/classinfo'); } catch (_) { classInfo = { intro: '', motto: '', class_count: 0, league_count: 0, party_count: 0 }; }
  renderClassInfo();
}
function renderClassInfo() {
  const v = document.getElementById('classInfoView');
  if (!v || !classInfo) return;
  v.innerHTML = `
    <p class="ci-intro">${esc(classInfo.intro || '')}</p>
    <div class="ci-stats">
      <div class="ci-stat"><div class="n">${classInfo.class_count || 0}</div><div class="l">班级人数</div></div>
      <div class="ci-stat"><div class="n">${classInfo.league_count || 0}</div><div class="l">团员人数</div></div>
      <div class="ci-stat"><div class="n">${classInfo.party_count || 0}</div><div class="l">入党人数</div></div>
    </div>
    ${classInfo.motto ? `<div class="ci-motto">${esc(classInfo.motto)}</div>` : ''}
  `;
}

/* ===== 视图切换 ===== */
function switchView(v) {
  state.currentView = v;
  document.querySelectorAll('.view').forEach(s => { s.hidden = (s.id !== 'view-' + v); });
  document.querySelectorAll('.side-item').forEach(a => { a.classList.toggle('active', a.dataset.view === v); });
  document.getElementById('pageTitle').textContent = VIEW_TITLES[v] || '';
  if (v === 'overview') { loadStats(); loadClassInfo(); }
  if (v === 'records') loadPhotos();
  if (v === 'members') loadMembers();
  if (v === 'background') loadBackgrounds();
}

/* ===== 初始化 ===== */
function revealInit() {
  const els = document.querySelectorAll('.card, .tile, .dropzone, .hero');
  els.forEach(el => el.classList.add('revealable'));
  if (!('IntersectionObserver' in window)) { els.forEach(el => el.classList.add('visible')); return; }
  const io = new IntersectionObserver((entries) => {
    entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('visible'); io.unobserve(en.target); } });
  }, { threshold: 0.08 });
  els.forEach(el => io.observe(el));
}

async function openUploadModal(category, person) {
  if (category) document.getElementById('ufCategory').value = category;
  const ufPerson = document.getElementById('ufPerson');
  ufPerson.value = person || '';
  document.getElementById('ufConfirm').hidden = true;
  document.getElementById('ufStatus').textContent = '';
  document.getElementById('ufInfo').textContent = '';
  pendingFiles = [];
  if (!allMembers.length) { try { const md = await api('/api/members'); allMembers = md.members; } catch (_) { allMembers = []; } }
  let opts = '<option value="">（不指定）</option><option value="多人">多人</option>';
  for (const m of allMembers) opts += `<option value="${esc(m.name)}">${esc(m.name)}</option>`;
  ufPerson.innerHTML = opts;
  ufPerson.value = person || '';
  document.getElementById('uploadModal').hidden = false;
}

function init() {
  initTheme();
  initNavReorder();

  document.querySelectorAll('.side-item').forEach(a => {
    a.addEventListener('click', () => switchView(a.dataset.view));
  });

  document.getElementById('fCategory').addEventListener('change', e => { state.category = e.target.value; loadPhotos(); });
  document.getElementById('fQ').addEventListener('input', e => {
    clearTimeout(window.__q); window.__q = setTimeout(() => { state.q = e.target.value.trim(); loadPhotos(); }, 300);
  });
  document.getElementById('fPerson').addEventListener('input', e => { state.person = e.target.value.trim(); loadStats(); });
  document.getElementById('btnGrid').addEventListener('click', () => { state.view = 'grid'; applyView(); });
  document.getElementById('btnTable').addEventListener('click', () => { state.view = 'table'; applyView(); });
  document.getElementById('btnGroup').addEventListener('click', () => {
    state.groupByDate = !state.groupByDate;
    document.getElementById('btnGroup').classList.toggle('active', state.groupByDate);
    loadPhotos();
  });

  document.getElementById('memberQ').addEventListener('input', () => {
    clearTimeout(window.__mq); window.__mq = setTimeout(loadMembers, 300);
  });
  document.getElementById('btnImportExcel').addEventListener('click', () => {
    if (!confirm('导入将覆盖现有成员名单，确定继续？')) return;
    document.getElementById('excelInput').click();
  });
  document.getElementById('btnClearMembers').addEventListener('click', async () => {
    if (!confirm('确定清空所有成员？')) return;
    await fetch('/api/members/clear', { method: 'POST' });
    loadMembers();
  });
  document.getElementById('btnEditCI').addEventListener('click', () => {
    document.getElementById('classInfoView').hidden = true;
    document.getElementById('classInfoEdit').hidden = false;
    document.getElementById('ciIntro').value = classInfo.intro || '';
    document.getElementById('ciClass').value = classInfo.class_count || 0;
    document.getElementById('ciLeague').value = classInfo.league_count || 0;
    document.getElementById('ciParty').value = classInfo.party_count || 0;
  });
  document.getElementById('btnCancelCI').addEventListener('click', () => {
    document.getElementById('classInfoView').hidden = false;
    document.getElementById('classInfoEdit').hidden = true;
  });
  document.getElementById('btnSaveCI').addEventListener('click', async () => {
    const body = {
      intro: document.getElementById('ciIntro').value,
      motto: classInfo.motto || '',
      class_count: parseInt(document.getElementById('ciClass').value) || 0,
      league_count: parseInt(document.getElementById('ciLeague').value) || 0,
      party_count: parseInt(document.getElementById('ciParty').value) || 0,
    };
    await fetch('/api/classinfo', { method: 'POST', body: JSON.stringify(body) });
    await loadClassInfo();
    document.getElementById('classInfoView').hidden = false;
    document.getElementById('classInfoEdit').hidden = true;
  });
  document.getElementById('btnAutofillCI').addEventListener('click', async () => {
    await fetch('/api/classinfo/autofill', { method: 'POST' });
    await loadClassInfo();
  });
  document.getElementById('excelInput').addEventListener('change', () => {
    const f = document.getElementById('excelInput').files[0];
    if (f) importMembers(f);
    document.getElementById('excelInput').value = '';
  });

  document.getElementById('btnUploadBg').addEventListener('click', () => document.getElementById('bgInput').click());
  document.getElementById('bgInput').addEventListener('change', () => {
    const f = document.getElementById('bgInput').files[0];
    if (f) uploadBackground(f);
    document.getElementById('bgInput').value = '';
  });
  document.getElementById('btnNoBg').addEventListener('click', () => { applyBackground(''); loadBackgrounds(); });
  /* 显示设置悬浮面板 */
  const panelAlpha = { v: 100 };
  function applyPanelAlpha() {
    document.documentElement.style.setProperty('--panel-alpha', (panelAlpha.v / 100).toFixed(2));
    try { localStorage.setItem('panelAlpha', panelAlpha.v); } catch (_) {}
  }
  try { panelAlpha.v = parseInt(localStorage.getItem('panelAlpha') || '100', 10) || 100; } catch (_) {}
  applyPanelAlpha();

  const sBtn = document.getElementById('btnSettings');
  const sPanel = document.getElementById('settingsPanel');
  sBtn.addEventListener('click', () => { sPanel.hidden = !sPanel.hidden; });

  const fpBg = document.getElementById('fpBgOpacity');
  const fpBgVal = document.getElementById('fpBgOpacityVal');
  const fpPanel = document.getElementById('fpPanelAlpha');
  const fpPanelVal = document.getElementById('fpPanelAlphaVal');
  fpBg.value = currentOpacity; fpBgVal.textContent = currentOpacity + '%';
  fpPanel.value = panelAlpha.v; fpPanelVal.textContent = panelAlpha.v + '%';
  fpBg.addEventListener('input', () => { currentOpacity = parseInt(fpBg.value, 10) || 0; fpBgVal.textContent = currentOpacity + '%'; applyBackground(currentBg); });
  fpPanel.addEventListener('input', () => { panelAlpha.v = parseInt(fpPanel.value, 10) || 100; fpPanelVal.textContent = panelAlpha.v + '%'; applyPanelAlpha(); });

  /* 首页模式 */
  const modeNames = { mode1: '模式一', mode2: '模式二' };
  try { Object.assign(modeNames, JSON.parse(localStorage.getItem('modeNames') || '{}')); } catch (_) {}
  let currentMode = 'mode1';
  try { currentMode = localStorage.getItem('homeMode') || 'mode1'; } catch (_) {}
  function applyMode() {
    document.getElementById('overviewTop').classList.toggle('mode2', currentMode === 'mode2');
    document.getElementById('classCarousel').hidden = currentMode !== 'mode2';
    document.getElementById('modeBtn1').classList.toggle('active', currentMode === 'mode1');
    document.getElementById('modeBtn2').classList.toggle('active', currentMode === 'mode2');
    document.getElementById('modeName1').textContent = modeNames.mode1;
    document.getElementById('modeName2').textContent = modeNames.mode2;
  }
  document.getElementById('modeBtn1').addEventListener('click', () => { currentMode = 'mode1'; try { localStorage.setItem('homeMode', 'mode1'); } catch (_) {} applyMode(); });
  document.getElementById('modeBtn2').addEventListener('click', () => { currentMode = 'mode2'; try { localStorage.setItem('homeMode', 'mode2'); } catch (_) {} applyMode(); });
  document.getElementById('modeEdit1').addEventListener('click', (e) => { e.stopPropagation(); const n = prompt('重命名模式一', modeNames.mode1); if (n) { modeNames.mode1 = n; try { localStorage.setItem('modeNames', JSON.stringify(modeNames)); } catch (_) {} applyMode(); } });
  document.getElementById('modeEdit2').addEventListener('click', (e) => { e.stopPropagation(); const n = prompt('重命名模式二', modeNames.mode2); if (n) { modeNames.mode2 = n; try { localStorage.setItem('modeNames', JSON.stringify(modeNames)); } catch (_) {} applyMode(); } });

  /* 班级照片轮播 */
  let carPhotos = [];
  let carIndex = 0;
  let carTimer = null;
  async function uploadCarPhotos(fileList) {
    for (const f of fileList) {
      const ext = (f.name.split('.').pop() || 'jpg').toLowerCase();
      await fetch('/api/classphotos?ext=' + encodeURIComponent(ext), { method: 'POST', body: f });
    }
    await loadClassPhotos();
    startCarousel();
  }
  async function loadClassPhotos() {
    try { const d = await api('/api/classphotos'); carPhotos = d.photos || []; } catch (_) { carPhotos = []; }
    if (carIndex >= carPhotos.length) carIndex = 0;
    renderCarousel();
    renderCarPhotoList();
  }
  function renderCarousel() {
    const img = document.getElementById('carImg');
    const empty = document.getElementById('carEmpty');
    const badge = document.getElementById('carBadge');
    const cnt = document.getElementById('carCount');
    if (!carPhotos.length) { img.hidden = true; empty.hidden = false; badge.hidden = true; return; }
    empty.hidden = true;
    img.src = carPhotos[carIndex].url;
    img.hidden = false;
    badge.hidden = carPhotos.length < 2;
    cnt.textContent = (carIndex + 1) + '/' + carPhotos.length;
  }
  function renderCarPhotoList() {
    const el = document.getElementById('carPhotoList');
    if (!el) return;
    if (!carPhotos.length) { el.innerHTML = '<div class="muted">还没有轮播照片。</div>'; return; }
    el.innerHTML = carPhotos.map(p => `<div class="car-photo-item"><img src="${p.url}" alt=""><button class="cp-del" data-name="${esc(p.name)}" title="删除">×</button></div>`).join('');
    el.querySelectorAll('.cp-del').forEach(b => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('删除这张轮播照片？')) return;
      await fetch('/api/classphotos/delete?name=' + encodeURIComponent(b.dataset.name), { method: 'POST' });
      loadClassPhotos().then(startCarousel);
    }));
  }
  function startCarousel() {
    if (carTimer) { clearInterval(carTimer); carTimer = null; }
    if (carPhotos.length > 1) carTimer = setInterval(() => { carIndex = (carIndex + 1) % carPhotos.length; renderCarousel(); }, 4000);
  }
  function nextPhoto() { if (carPhotos.length) { carIndex = (carIndex + 1) % carPhotos.length; renderCarousel(); startCarousel(); } }
  function prevPhoto() { if (carPhotos.length) { carIndex = (carIndex - 1 + carPhotos.length) % carPhotos.length; renderCarousel(); startCarousel(); } }
  document.getElementById('carNext').addEventListener('click', nextPhoto);
  document.getElementById('carPrev').addEventListener('click', prevPhoto);
  document.getElementById('carouselView').addEventListener('click', () => document.getElementById('classPhotoInput').click());
  document.getElementById('classPhotoInput').addEventListener('change', async () => {
    const files = document.getElementById('classPhotoInput').files;
    if (files.length) await uploadCarPhotos(Array.from(files));
    document.getElementById('classPhotoInput').value = '';
  });
  document.getElementById('btnUploadCarPhotos').addEventListener('click', () => document.getElementById('carPhotosInput').click());
  document.getElementById('carPhotosInput').addEventListener('change', async () => {
    const files = document.getElementById('carPhotosInput').files;
    if (files.length) await uploadCarPhotos(Array.from(files));
    document.getElementById('carPhotosInput').value = '';
  });
  loadClassPhotos().then(startCarousel);
  applyMode();

  /* 手动上传（指定分类/人物） */
  document.getElementById('ufPick').addEventListener('click', () => document.getElementById('ufInput').click());
  document.getElementById('ufInput').addEventListener('change', () => {
    pendingFiles = Array.from(document.getElementById('ufInput').files);
    if (!pendingFiles.length) return;
    document.getElementById('ufInfo').textContent = `已选择 ${pendingFiles.length} 张`;
    document.getElementById('ufConfirmText').textContent = `确认上传 ${pendingFiles.length} 张照片到「${document.getElementById('ufCategory').value}」？`;
    document.getElementById('ufConfirm').hidden = false;
    document.getElementById('ufInput').value = '';
  });
  document.getElementById('ufUpload').addEventListener('click', async () => {
    const cat = document.getElementById('ufCategory').value;
    const person = document.getElementById('ufPerson').value;
    const status = document.getElementById('ufStatus');
    status.textContent = '上传中…';
    let done = 0;
    for (const f of pendingFiles) {
      const ext = (f.name.split('.').pop() || 'jpg').toLowerCase();
      await fetch('/api/directupload?category=' + encodeURIComponent(cat) + '&person=' + encodeURIComponent(person) + '&ext=' + ext, { method: 'POST', body: f });
      status.textContent = `已上传 ${++done}/${pendingFiles.length}`;
    }
    status.textContent = '上传完成';
    pendingFiles = [];
    document.getElementById('ufConfirm').hidden = true;
    document.getElementById('ufInfo').textContent = '';
    loadStats(); loadPhotos(); loadMembers();
  });
  document.getElementById('uploadClose').addEventListener('click', () => { document.getElementById('uploadModal').hidden = true; });
  document.getElementById('uploadModalBg').addEventListener('click', () => { document.getElementById('uploadModal').hidden = true; });
  document.getElementById('btnUploadMember').addEventListener('click', () => openUploadModal('', ''));
  document.getElementById('btnUploadToStudent').addEventListener('click', () => openUploadModal('', currentStudentName));
  document.getElementById('btnExportRecords').addEventListener('click', () => { window.location = '/api/export/records'; });
  document.getElementById('btnOpenRecords').addEventListener('click', async () => { await fetch('/api/export/records/open'); });
  document.getElementById('btnExportStudent').addEventListener('click', () => { window.location = '/api/export/member?name=' + encodeURIComponent(currentStudentName); });
  document.getElementById('btnOpenStudent').addEventListener('click', async () => { await fetch('/api/export/member/open?name=' + encodeURIComponent(currentStudentName)); });

  document.getElementById('lightboxClose').addEventListener('click', closeLightbox);
  document.getElementById('lightboxBg').addEventListener('click', closeLightbox);
  document.getElementById('studentClose').addEventListener('click', () => { document.getElementById('studentModal').hidden = true; });
  document.getElementById('studentModalBg').addEventListener('click', () => { document.getElementById('studentModal').hidden = true; });
  document.getElementById('lbSavePerson').addEventListener('click', async () => {
    const people = document.getElementById('lbPerson').value;
    await fetch('/api/photos/assign', { method: 'POST', body: JSON.stringify({ id: currentPhotoId, people }) });
    closeLightbox();
    loadPhotos();
    loadMembers();
  });
  window.addEventListener('resize', () => { if (state.currentView === 'overview') loadStats(); });

  switchView('overview');
  revealInit();
}

init();
