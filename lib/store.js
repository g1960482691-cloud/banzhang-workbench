'use strict';
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

let db = null;

function init(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      original_name TEXT,
      category TEXT NOT NULL,
      relative_path TEXT NOT NULL,
      description TEXT,
      people TEXT,
      event_date TEXT,
      confidence TEXT,
      source TEXT,
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );
    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      student_id TEXT,
      gender TEXT,
      phone TEXT,
      class_name TEXT,
      role TEXT,
      fields TEXT,
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );
    CREATE TABLE IF NOT EXISTS class_info (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      intro TEXT,
      motto TEXT,
      class_count INTEGER DEFAULT 0,
      league_count INTEGER DEFAULT 0,
      party_count INTEGER DEFAULT 0,
      updated_at TEXT DEFAULT (datetime('now','localtime'))
    );
  `);
  const ci = db.prepare('SELECT id FROM class_info WHERE id=1').get();
  if (!ci) {
    db.prepare('INSERT INTO class_info (id, intro, motto, class_count, league_count, party_count) VALUES (1, ?, ?, 0, 0, 0)')
      .run('郑州工商学院投资学本科2501班，是一个团结奋进、学风优良、充满活力的班集体。班级同学锐意进取，在专业学习、学科竞赛、社会实践与团日活动中表现突出，形成了崇德尚学、笃行致远的良好班风。', '笃学笃行 · 投资未来');
  }
  return db;
}

/* ===== 照片 ===== */
function insertPhoto(rec) {
  const stmt = db.prepare(`
    INSERT INTO photos (filename, original_name, category, relative_path, description, people, event_date, confidence, source)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(
    rec.filename, rec.original_name, rec.category, rec.relative_path,
    rec.description || '', rec.people || '', rec.event_date || '',
    rec.confidence || '', rec.source || ''
  );
  return info && typeof info.lastInsertRowid !== 'undefined' ? Number(info.lastInsertRowid) : 0;
}

function listPhotos({ category = '', q = '', person = '', limit = 100, offset = 0 } = {}) {
  const where = [];
  const params = [];
  if (category) { where.push('category = ?'); params.push(category); }
  if (person) { where.push('people LIKE ?'); params.push('%' + person + '%'); }
  if (q) {
    where.push('(description LIKE ? OR original_name LIKE ? OR filename LIKE ? OR people LIKE ?)');
    const like = '%' + q + '%';
    params.push(like, like, like, like);
  }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = Number(db.prepare(`SELECT COUNT(*) AS c FROM photos ${whereSql}`).get(...params).c);
  const rows = db.prepare(`SELECT * FROM photos ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
  return { total, rows };
}

function stats() {
  const total = Number(db.prepare('SELECT COUNT(*) AS c FROM photos').get().c);
  const byCategory = {};
  for (const r of db.prepare('SELECT category, COUNT(*) AS c FROM photos GROUP BY category').all()) {
    byCategory[r.category] = Number(r.c);
  }
  const byMonth = db.prepare("SELECT substr(created_at,1,7) AS m, COUNT(*) AS c FROM photos GROUP BY m ORDER BY m").all()
    .map(r => ({ m: r.m, c: Number(r.c) }));
  const byDate = db.prepare("SELECT substr(created_at,1,10) AS d, COUNT(*) AS c FROM photos GROUP BY d ORDER BY d DESC").all()
    .map(r => ({ d: r.d, c: Number(r.c) }));
  const byPeople = db.prepare("SELECT CASE WHEN trim(people)='' THEN '未标注' ELSE trim(people) END AS p, COUNT(*) AS c FROM photos GROUP BY p ORDER BY c DESC").all()
    .map(r => ({ people: r.p, c: Number(r.c) }));
  const recent = db.prepare('SELECT * FROM photos ORDER BY id DESC LIMIT 12').all();
  return { total, byCategory, byMonth, byDate, byPeople, recent };
}

/* ===== 成员档案 ===== */
function clearMembers() {
  db.exec('DELETE FROM members');
}
function insertMember(m) {
  const stmt = db.prepare(`
    INSERT INTO members (name, student_id, gender, phone, class_name, role, fields)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(m.name, m.student_id || '', m.gender || '', m.phone || '', m.class_name || '', m.role || '', m.fields || '');
}
function countMembers() {
  return Number(db.prepare('SELECT COUNT(*) AS c FROM members').get().c);
}
function listMembers(q = '') {
  const where = q ? "WHERE m.name LIKE ? OR m.student_id LIKE ? OR m.class_name LIKE ? OR m.phone LIKE ?" : '';
  const like = '%' + q + '%';
  const params = q ? [like, like, like, like] : [];
  return db.prepare(`
    SELECT m.*, (SELECT COUNT(*) FROM photos p WHERE p.people LIKE '%' || m.name || '%') AS photo_count
    FROM members m ${where} ORDER BY m.id
  `).all(...params);
}

function assignPhotoPeople(id, people) {
  db.prepare('UPDATE photos SET people=? WHERE id=?').run(people || '', id);
  return true;
}

function deletePhoto(id) {
  const row = db.prepare('SELECT relative_path FROM photos WHERE id=?').get(id);
  if (!row) return null;
  db.prepare('DELETE FROM photos WHERE id=?').run(id);
  return row.relative_path;
}

/* ===== 班级简介 ===== */
function getClassInfo() {
  return db.prepare('SELECT * FROM class_info WHERE id=1').get() || { intro: '', motto: '', class_count: 0, league_count: 0, party_count: 0 };
}
function updateClassInfo(ci) {
  db.prepare(`UPDATE class_info SET intro=?, motto=?, class_count=?, league_count=?, party_count=?, updated_at=datetime('now','localtime') WHERE id=1`)
    .run(ci.intro || '', ci.motto || '', Number(ci.class_count) || 0, Number(ci.league_count) || 0, Number(ci.party_count) || 0);
  return getClassInfo();
}
function autofillClassInfo() {
  const total = countMembers();
  const league = Number(db.prepare("SELECT COUNT(*) AS c FROM members WHERE fields LIKE '%团员%'").get().c);
  const party = Number(db.prepare("SELECT COUNT(*) AS c FROM members WHERE fields LIKE '%党员%' OR fields LIKE '%积极分子%' OR fields LIKE '%入党%'").get().c);
  db.prepare(`UPDATE class_info SET class_count=?, league_count=?, party_count=?, updated_at=datetime('now','localtime') WHERE id=1`)
    .run(total, league, party);
  return getClassInfo();
}

module.exports = { init, insertPhoto, listPhotos, stats, clearMembers, insertMember, countMembers, listMembers, assignPhotoPeople, deletePhoto, getClassInfo, updateClassInfo, autofillClassInfo };
