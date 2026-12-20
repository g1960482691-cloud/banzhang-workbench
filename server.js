'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const XLSX = require('xlsx');
const store = require('./lib/store');
const exporter = require('./lib/exporter');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp',
};

function sendJson(res, obj) {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function serveFile(res, filePath) {
  let st;
  try { st = fs.statSync(filePath); } catch (_) { res.writeHead(404); res.end('not found'); return; }
  if (!st.isFile()) { res.writeHead(404); res.end('not found'); return; }
  const ct = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': ct });
  fs.createReadStream(filePath).pipe(res);
}

function sanitizeSeg(seg) {
  return String(seg).replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
}
function sanitizeRel(rel) {
  return String(rel).split('/').map(sanitizeSeg).filter(s => s && s !== '.' && s !== '..').join('/');
}

function pickValue(row, names) {
  for (const k of Object.keys(row)) {
    const kl = String(k).toLowerCase();
    for (const n of names) {
      if (kl.includes(n.toLowerCase())) return row[k];
    }
  }
  return '';
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function saveOpenDocx(buf, baseName) {
  const dir = path.join(__dirname, '导出');
  fs.mkdirSync(dir, { recursive: true });
  const ts = new Date().toISOString().replace(/[:.]/g, '').slice(0, 15).replace('T', '_');
  const file = path.join(dir, baseName + '_' + ts + '.docx');
  fs.writeFileSync(file, buf);
  try { require('child_process').exec('start "" "' + file + '"'); } catch (_) {}
  return file;
}

function startServer({ photosRoot, port, log }) {
  const publicDir = path.join(__dirname, 'public');
  const photosAbs = path.resolve(photosRoot);
  const stagingRoot = path.join(photosAbs, '.staging');
  const bgDir = path.join(publicDir, 'backgrounds');

  const server = http.createServer(async (req, res) => {
    let u;
    try { u = new URL(req.url, 'http://localhost'); } catch (_) { res.writeHead(400); res.end(); return; }
    const p = u.pathname;
    try {
      /* ===== 拖拽上传（暂存区） ===== */
      if (req.method === 'POST' && p === '/api/upload') {
        const batch = sanitizeSeg(u.searchParams.get('batch') || 'default');
        const rel = sanitizeRel(u.searchParams.get('path') || 'file');
        const batchDir = path.join(stagingRoot, batch);
        const dest = path.join(batchDir, rel);
        if (dest !== batchDir && !dest.startsWith(batchDir + path.sep)) { res.writeHead(403); res.end('forbidden'); return; }
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        const ws = fs.createWriteStream(dest);
        req.pipe(ws);
        ws.on('finish', () => sendJson(res, { ok: true }));
        ws.on('error', () => { res.writeHead(500); res.end('{"ok":false}'); });
        return;
      }
      if (req.method === 'POST' && p === '/api/commit') {
        const batch = sanitizeSeg(u.searchParams.get('batch') || 'default');
        const src = path.join(stagingRoot, batch);
        const dest = path.join(photosAbs, '待处理', batch);
        try {
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          fs.renameSync(src, dest);
          sendJson(res, { ok: true });
        } catch (e) { sendJson(res, { ok: false, error: e.message }); }
        return;
      }

      /* ===== 成员档案 ===== */
      if (p === '/api/members' && req.method === 'GET') {
        const q = u.searchParams.get('q') || '';
        sendJson(res, { members: store.listMembers(q), total: store.countMembers() });
        return;
      }
      if (p === '/api/members/import' && req.method === 'POST') {
        try {
          const buf = await readBody(req);
          const wb = XLSX.read(buf, { type: 'buffer' });
          let rows = [];
          let headers = [];
          // 遍历所有 sheet，自动识别包含“姓名/学号”的表头行
          for (const sheetName of wb.SheetNames) {
            const sheet = wb.Sheets[sheetName];
            const arr = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
            if (!arr || !arr.length) continue;
            let headerIdx = 0;
            for (let i = 0; i < Math.min(arr.length, 10); i++) {
              const joined = arr[i].map(c => String(c)).join('');
              if (/姓名|名字|学号|student|name/i.test(joined)) { headerIdx = i; break; }
            }
            const headerRow = arr[headerIdx].map(c => String(c).trim());
            headers = headerRow;
            for (let i = headerIdx + 1; i < arr.length; i++) {
              const row = {};
              let hasAny = false;
              headerRow.forEach((h, j) => {
                const v = arr[i][j];
                if (v !== undefined && v !== '') hasAny = true;
                row[h] = (v == null ? '' : v);
              });
              if (hasAny) rows.push(row);
            }
            if (rows.length) break;
          }
          store.clearMembers();
          let imported = 0;
          for (const row of rows) {
            const name = String(pickValue(row, ['姓名', '名字', '学生姓名', 'name'])).trim();
            if (!name) continue;
            store.insertMember({
              name,
              student_id: String(pickValue(row, ['学号', '学籍号', 'student_id', '学号/'])).trim(),
              gender: String(pickValue(row, ['性别', 'gender'])).trim(),
              phone: String(pickValue(row, ['电话', '手机', '手机号', '联系方式', 'phone'])).trim(),
              class_name: String(pickValue(row, ['班级', '专业班级', 'class'])).trim(),
              role: String(pickValue(row, ['职务', '职位', '担任职务', 'role'])).trim(),
              fields: JSON.stringify(row),
            });
            imported++;
          }
          sendJson(res, { ok: true, imported, total: store.countMembers(), headers });
        } catch (e) {
          sendJson(res, { ok: false, error: e.message });
        }
        return;
      }

      if (p === '/api/members/clear' && req.method === 'POST') {
        store.clearMembers();
        sendJson(res, { ok: true });
        return;
      }

      /* ===== 班级简介 ===== */
      if (p === '/api/classinfo' && req.method === 'GET') { sendJson(res, store.getClassInfo()); return; }
      if (p === '/api/classinfo' && req.method === 'POST') {
        const ci = JSON.parse((await readBody(req)).toString());
        sendJson(res, store.updateClassInfo(ci));
        return;
      }
      if (p === '/api/classinfo/autofill' && req.method === 'POST') { sendJson(res, store.autofillClassInfo()); return; }

      /* ===== 背景 ===== */
      if (p === '/api/backgrounds' && req.method === 'GET') {
        const list = [];
        const push = (dir, prefix) => {
          let files = [];
          try { files = fs.readdirSync(dir); } catch (_) {}
          for (const f of files) {
            if (/\.(jpg|jpeg|png|webp)$/i.test(f)) list.push({ url: prefix + '/' + f, name: f });
          }
        };
        push(bgDir, '/backgrounds');
        push(path.join(bgDir, 'uploads'), '/backgrounds/uploads');
        sendJson(res, { backgrounds: list });
        return;
      }
      if (p === '/api/background/upload' && req.method === 'POST') {
        const uploadDir = path.join(bgDir, 'uploads');
        fs.mkdirSync(uploadDir, { recursive: true });
        const ext = sanitizeSeg(u.searchParams.get('ext') || 'jpg').replace(/[^a-z0-9]/gi, '');
        const filename = 'up_' + Date.now() + '.' + ext;
        const dest = path.join(uploadDir, filename);
        const ws = fs.createWriteStream(dest);
        req.pipe(ws);
        ws.on('finish', () => sendJson(res, { ok: true, url: '/backgrounds/uploads/' + filename }));
        ws.on('error', () => { res.writeHead(500); res.end('{"ok":false}'); });
        return;
      }

      if (p === '/api/background/delete' && req.method === 'POST') {
        const name = sanitizeSeg(u.searchParams.get('name') || '');
        const dir = sanitizeSeg(u.searchParams.get('dir') || 'root');
        if (!name) { sendJson(res, { ok: false, error: 'name missing' }); return; }
        const dirPath = dir === 'uploads' ? path.join(bgDir, 'uploads') : bgDir;
        const target = path.join(dirPath, name);
        if (target.startsWith(bgDir) && fs.existsSync(target)) {
          fs.unlinkSync(target);
          sendJson(res, { ok: true });
        } else {
          sendJson(res, { ok: false, error: 'not found' });
        }
        return;
      }

      /* ===== 班级照片轮播 ===== */
      if (p === '/api/classphotos' && req.method === 'GET') {
        const dir = path.join(publicDir, 'classphotos');
        let files = [];
        try { files = fs.readdirSync(dir); } catch (_) {}
        const list = files.filter(f => /\.(jpg|jpeg|png|webp)$/i.test(f)).map(f => ({ url: '/classphotos/' + f, name: f }));
        sendJson(res, { photos: list });
        return;
      }
      if (p === '/api/classphotos' && req.method === 'POST') {
        const dir = path.join(publicDir, 'classphotos');
        fs.mkdirSync(dir, { recursive: true });
        const ext = sanitizeSeg(u.searchParams.get('ext') || 'jpg').replace(/[^a-z0-9]/gi, '');
        const filename = 'cp_' + Date.now() + '.' + ext;
        const dest = path.join(dir, filename);
        const ws = fs.createWriteStream(dest);
        req.pipe(ws);
        ws.on('finish', () => sendJson(res, { ok: true, url: '/classphotos/' + filename }));
        ws.on('error', () => { res.writeHead(500); res.end('{"ok":false}'); });
        return;
      }
      if (p === '/api/classphotos/delete' && req.method === 'POST') {
        const name = sanitizeSeg(u.searchParams.get('name') || '');
        const dir = path.join(publicDir, 'classphotos');
        const target = path.join(dir, name);
        if (name && target.startsWith(dir) && fs.existsSync(target)) { fs.unlinkSync(target); sendJson(res, { ok: true }); }
        else sendJson(res, { ok: false, error: 'not found' });
        return;
      }

      /* ===== 手动上传到指定分类 ===== */
      if (p === '/api/directupload' && req.method === 'POST') {
        const VALID = ['荣誉证书', '团日活动', '活动照片-全班', '活动照片-个人', '待确认', '未归类'];
        const category = u.searchParams.get('category') || '待确认';
        const person = u.searchParams.get('person') || '';
        if (!VALID.includes(category)) { sendJson(res, { ok: false, error: 'invalid category' }); return; }
        const ext = sanitizeSeg(u.searchParams.get('ext') || 'jpg').replace(/[^a-z0-9]/gi, '');
        const dir = path.join(photosAbs, category);
        fs.mkdirSync(dir, { recursive: true });
        const filename = 'up_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) + '.' + ext;
        const dest = path.join(dir, filename);
        const ws = fs.createWriteStream(dest);
        req.pipe(ws);
        ws.on('finish', () => {
          store.insertPhoto({
            filename, original_name: filename, category,
            relative_path: category + '/' + filename,
            description: '', people: person, event_date: '', confidence: 'manual', source: '手动上传',
          });
          sendJson(res, { ok: true, url: '/photos/' + category + '/' + filename });
        });
        ws.on('error', () => { res.writeHead(500); res.end('{"ok":false}'); });
        return;
      }

      /* ===== 导出 Word ===== */
      if (p === '/api/export/records' || p === '/api/export/records/open') {
        const buf = await exporter.buildRecordsDocx(store, photosAbs);
        if (p.endsWith('/open')) {
          sendJson(res, { ok: true, file: saveOpenDocx(buf, '班级记录库') });
        } else {
          res.writeHead(200, {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'Content-Disposition': 'attachment; filename="records.docx"',
          });
          res.end(buf);
        }
        return;
      }
      if (p === '/api/export/member' || p === '/api/export/member/open') {
        const name = u.searchParams.get('name') || '';
        const buf = await exporter.buildMemberDocx(store, photosAbs, name);
        if (p.endsWith('/open')) {
          sendJson(res, { ok: true, file: saveOpenDocx(buf, '成员档案_' + name) });
        } else {
          res.writeHead(200, {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'Content-Disposition': 'attachment; filename="member.docx"',
          });
          res.end(buf);
        }
        return;
      }

      /* ===== 静态 & 数据 ===== */
      if (p === '/') { serveFile(res, path.join(publicDir, 'index.html')); return; }
      if (!p.startsWith('/api/') && !p.startsWith('/photos/')) {
        const abs = path.resolve(publicDir, '.' + p);
        const pubRoot = path.resolve(publicDir) + path.sep;
        if (abs.startsWith(pubRoot) && fs.existsSync(abs)) { serveFile(res, abs); return; }
      }

      if (p === '/api/photos') {
        const q = u.searchParams;
        const data = store.listPhotos({
          category: q.get('category') || '',
          q: q.get('q') || '',
          person: q.get('person') || '',
          limit: Math.min(parseInt(q.get('limit') || '500', 10) || 500, 1000),
          offset: parseInt(q.get('offset') || '0', 10) || 0,
        });
        sendJson(res, data);
        return;
      }
      if (p === '/api/photos/assign' && req.method === 'POST') {
        const body = JSON.parse((await readBody(req)).toString());
        store.assignPhotoPeople(Number(body.id), String(body.people || ''));
        sendJson(res, { ok: true });
        return;
      }
      if (p === '/api/photos/delete' && req.method === 'POST') {
        const body = JSON.parse((await readBody(req)).toString());
        const rel = store.deletePhoto(Number(body.id));
        if (rel) {
          const abs = path.resolve(photosAbs, rel);
          if (abs.startsWith(photosAbs) && fs.existsSync(abs)) fs.unlinkSync(abs);
        }
        sendJson(res, { ok: !!rel });
        return;
      }
      if (p === '/api/stats') { sendJson(res, store.stats()); return; }

      if (p.startsWith('/photos/')) {
        const rel = decodeURIComponent(p.slice('/photos/'.length));
        const abs = path.resolve(photosAbs, rel);
        if (abs !== photosAbs && !abs.startsWith(photosAbs + path.sep)) { res.writeHead(403); res.end('forbidden'); return; }
        serveFile(res, abs);
        return;
      }

      res.writeHead(404); res.end('not found');
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('server error: ' + e.message);
    }
  });

  server.listen(port, () => {
    log(`班长工作台已启动：http://localhost:${port}`);
  });
}

module.exports = { startServer };
