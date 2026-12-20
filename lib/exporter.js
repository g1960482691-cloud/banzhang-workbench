'use strict';
const fs = require('fs');
const path = require('path');
const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ImageRun, AlignmentType } = require('docx');
const sizeOf = require('image-size');

const IMAGE_W = 150;

function textCell(text, bold) {
  return new TableCell({
    children: [new Paragraph({ children: [new TextRun({ text: String(text == null ? '' : text), bold: !!bold, size: 20 })] })],
  });
}

function imageCell(imgPath) {
  try {
    const ext = path.extname(imgPath).toLowerCase();
    let type = 'jpg';
    if (ext === '.png') type = 'png';
    else if (ext === '.gif') type = 'gif';
    else if (ext === '.bmp') type = 'bmp';
    const data = fs.readFileSync(imgPath);
    const dim = sizeOf(imgPath);
    const h = Math.max(24, Math.round(IMAGE_W * dim.height / dim.width));
    return new TableCell({
      children: [new Paragraph({ children: [new ImageRun({ data, type, transformation: { width: IMAGE_W, height: h } })] })],
    });
  } catch (_) {
    return textCell('');
  }
}

function headerRow() {
  return new TableRow({
    children: ['序号', '分类', '照片', '描述', '人物', '日期'].map(h => textCell(h, true)),
  });
}

function photoRow(i, p, photosRoot) {
  return new TableRow({
    children: [
      textCell(i + 1),
      textCell(p.category),
      imageCell(path.join(photosRoot, p.relative_path)),
      textCell(p.description || ''),
      textCell(p.people || ''),
      textCell(p.event_date || (p.created_at || '').slice(0, 10)),
    ],
  });
}

function title(text) {
  return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [new TextRun({ text, bold: true, size: 52, font: '宋体' })] });
}
function sub(text) {
  return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 240 }, children: [new TextRun({ text, size: 22, font: '宋体' })] });
}

async function buildRecordsDocx(store, photosRoot) {
  const stats = store.stats();
  const ci = store.getClassInfo();
  const photos = store.listPhotos({ limit: 1000 }).rows;
  const children = [title('班级记录库')];
  if (ci && ci.intro) children.push(sub(ci.intro));
  children.push(new Paragraph({
    spacing: { after: 200 },
    children: [new TextRun({ text: `共 ${stats.total} 条记录 · 荣誉证书 ${stats.byCategory['荣誉证书'] || 0} · 团日活动 ${stats.byCategory['团日活动'] || 0} · 活动照片-个人 ${stats.byCategory['活动照片-个人'] || 0} · 活动照片-全班 ${stats.byCategory['活动照片-全班'] || 0}`, size: 22, font: '宋体' })],
  }));
  const rows = [headerRow()];
  photos.forEach((p, i) => rows.push(photoRow(i, p, photosRoot)));
  children.push(new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } }));
  const doc = new Document({ sections: [{ children }] });
  return Packer.toBuffer(doc);
}

async function buildMemberDocx(store, photosRoot, name) {
  const photos = store.listPhotos({ person: name, limit: 1000 }).rows;
  const children = [title(name + ' 的档案'), sub(`共 ${photos.length} 条记录`)];
  const rows = [headerRow()];
  photos.forEach((p, i) => rows.push(photoRow(i, p, photosRoot)));
  children.push(new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } }));
  const doc = new Document({ sections: [{ children }] });
  return Packer.toBuffer(doc);
}

module.exports = { buildRecordsDocx, buildMemberDocx };
