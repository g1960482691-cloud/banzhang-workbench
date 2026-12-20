'use strict';
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const { classifyImage, isImageFile } = require('./classifier');
const { insertPhoto } = require('./store');

let busy = false;

function uniquePath(dir, name) {
  const base = path.basename(name);
  const ext = path.extname(base);
  const stem = base.slice(0, base.length - ext.length);
  let candidate = path.join(dir, base);
  let i = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${stem}-${i}${ext}`);
    i++;
  }
  return candidate;
}

function moveTo(src, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const dest = uniquePath(destDir, path.basename(src));
  fs.renameSync(src, dest);
  return dest;
}

function collectImages(dir) {
  const out = [];
  const walk = (d) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name.startsWith('._')) continue;
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (isImageFile(full)) out.push(full);
    }
  };
  walk(dir);
  return out;
}

async function handleImage(imgPath, photosRoot, source, log) {
  const originalName = path.basename(imgPath);
  try {
    log(`识别中：${originalName}`);
    const r = await classifyImage(imgPath);
    const dest = moveTo(imgPath, path.join(photosRoot, r.category));
    const rel = path.relative(photosRoot, dest).split(path.sep).join('/');
    insertPhoto({
      filename: path.basename(dest),
      original_name: originalName,
      category: r.category,
      relative_path: rel,
      description: r.description,
      people: r.people,
      event_date: r.event_date,
      confidence: r.confidence,
      source,
    });
    log(`已归档：${originalName} → ${r.category}（${r.confidence}）`);
  } catch (e) {
    log(`处理失败：${originalName} - ${e.message}`);
    try { moveTo(imgPath, path.join(photosRoot, '未归类')); } catch (_) {}
  }
}

async function handleZip(zipPath, inbox, photosRoot, log) {
  const name = path.basename(zipPath);
  const extractDir = path.join(inbox, '._extract_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6));
  fs.mkdirSync(extractDir, { recursive: true });
  try {
    const zip = new AdmZip(zipPath);
    zip.extractAllTo(extractDir, true);
    const images = collectImages(extractDir);
    log(`压缩包 ${name} 解压出 ${images.length} 张图片`);
    for (const img of images) await handleImage(img, photosRoot, '压缩包:' + name, log);
  } catch (e) {
    log(`解压失败：${name} - ${e.message}`);
  } finally {
    try { fs.rmSync(extractDir, { recursive: true, force: true }); } catch (_) {}
  }
  try { moveTo(zipPath, path.join(photosRoot, '已处理', '压缩包')); } catch (_) {}
}

async function handleDirectory(dir, photosRoot, log) {
  const images = collectImages(dir);
  for (const img of images) await handleImage(img, photosRoot, '文件夹:' + path.basename(dir), log);

  const leftover = [];
  const walk = (d) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name.startsWith('._')) continue;
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else leftover.push(full);
    }
  };
  walk(dir);
  for (const f of leftover) {
    try { moveTo(f, path.join(photosRoot, '未归类')); log(`非图片文件移到 未归类/：${path.basename(f)}`); } catch (_) {}
  }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
}

async function processInbox(photosRoot, log) {
  if (busy) return;
  busy = true;
  const inbox = path.join(photosRoot, '待处理');
  try {
    const entries = fs.readdirSync(inbox);
    for (const name of entries) {
      if (name.startsWith('.') || name.startsWith('._')) continue;
      const full = path.join(inbox, name);
      let st;
      try { st = fs.statSync(full); } catch (_) { continue; }
      if (st.isDirectory()) {
        await handleDirectory(full, photosRoot, log);
      } else if (name.toLowerCase().endsWith('.zip')) {
        await handleZip(full, inbox, photosRoot, log);
      } else if (isImageFile(full)) {
        await handleImage(full, photosRoot, '直接拖入', log);
      } else {
        log(`跳过不支持的文件：${name}`);
        try { moveTo(full, path.join(photosRoot, '未归类')); } catch (_) {}
      }
    }
  } catch (e) {
    log('扫描待处理文件夹出错：' + e.message);
  } finally {
    busy = false;
  }
}

function startWatcher({ photosRoot, pollIntervalMs, log }) {
  log(`开始监听：${path.join(photosRoot, '待处理')}（每 ${pollIntervalMs}ms 扫描）`);
  processInbox(photosRoot, log);
  setInterval(() => { processInbox(photosRoot, log); }, pollIntervalMs);
}

module.exports = { startWatcher };
