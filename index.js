'use strict';
const fs = require('fs');
const path = require('path');
const config = require('./config.json');
const { init } = require('./lib/store');
const { startWatcher } = require('./lib/watcher');
const { startServer } = require('./server');

const root = __dirname;
const photosRoot = path.join(root, config.photos_root || '记录库');
const dbPath = path.join(root, 'data.db');

const FOLDERS = ['待处理', '荣誉证书', '团日活动', '活动照片-全班', '活动照片-个人', '待确认', '未归类', '已处理'];
for (const d of FOLDERS) fs.mkdirSync(path.join(photosRoot, d), { recursive: true });
fs.mkdirSync(path.join(photosRoot, '已处理', '压缩包'), { recursive: true });
try { fs.rmSync(path.join(photosRoot, '.staging'), { recursive: true, force: true }); } catch (_) {}

init(dbPath);

const log = (...a) => console.log('[' + new Date().toLocaleTimeString('zh-CN', { hour12: false }) + ']', ...a);

const port = Number(process.env.PORT) || config.port || 8756;
log('班长工作台启动中...');
startWatcher({ photosRoot, pollIntervalMs: config.poll_interval_ms || 3000, log });
startServer({ photosRoot, port, log });

if (config.auto_open_browser && !process.env.PORT) {
  setTimeout(() => {
    try { require('child_process').exec('start "" "http://localhost:' + port + '"'); } catch (_) {}
  }, 1500);
}
