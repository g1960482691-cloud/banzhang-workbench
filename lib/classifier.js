'use strict';
const fs = require('fs');
const path = require('path');
const config = require('../config.json');

const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp']);
const MIME = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp',
};

const CATEGORY_FOLDERS = ['荣誉证书', '团日活动', '活动照片-全班', '活动照片-个人', '待确认'];

const SYSTEM_PROMPT = '你是班级照片资料库的分类与信息提取助手。你只输出一个 JSON 对象，不输出任何其他文字、解释或 Markdown。';

const USER_TEXT = `请判断这张图片属于以下哪一类：
- 荣誉证书：奖状、荣誉证书、获奖证书、锦旗、奖牌等，有官方证书外观或明确的获奖/表彰文字
- 团日活动：含共青团元素（团旗、团徽、团员、主题团日、团日活动横幅等）的党团活动照片
- 活动照片-全班：班级活动照片，多人/全班合影或集体活动场景
- 活动照片-个人：活动照片，画面以单个同学为主（个人特写、单人照）

判定优先级：荣誉证书 > 团日活动 > 活动照片-全班 > 活动照片-个人；实在无法判断才返回"待确认"。

请只返回一个 JSON 对象，字段如下：
{"category":"荣誉证书|团日活动|活动照片-全班|活动照片-个人|待确认","description":"一句话中文描述画面主要内容","people":"可识别的人名；多人则写多人；无人则空字符串","event_date":"能从图中推断出的日期(YYYY-MM-DD)；推断不出则为空字符串","confidence":"high|medium|low"}`;

function isImageFile(filepath) {
  return IMAGE_EXT.has(path.extname(filepath).toLowerCase());
}

function extractJson(text) {
  if (!text) return null;
  let t = String(text).trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '');
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(t.slice(start, end + 1));
  } catch (_) {
    return null;
  }
}

async function classifyImage(imagePath) {
  const stat = fs.statSync(imagePath);
  if (stat.size > 20 * 1024 * 1024) {
    throw new Error(`图片过大（${(stat.size / 1024 / 1024).toFixed(1)}MB），超过 20MB 暂跳过`);
  }
  const ext = path.extname(imagePath).toLowerCase();
  const mime = MIME[ext] || 'image/jpeg';
  const b64 = fs.readFileSync(imagePath).toString('base64');
  const dataUrl = `data:${mime};base64,${b64}`;

  const body = {
    model: config.model,
    temperature: 0,
    max_tokens: 400,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          { type: 'text', text: USER_TEXT },
          { type: 'image_url', image_url: { url: dataUrl } },
        ],
      },
    ],
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120000);
  let res;
  try {
    res = await fetch(config.base_url.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + config.api_key,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`DeepSeek API ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = await res.json();
  const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  const parsed = extractJson(content);
  if (!parsed) {
    return {
      category: '待确认',
      description: String(content || '').slice(0, 200),
      people: '', event_date: '', confidence: 'low',
    };
  }
  let category = String(parsed.category || '').trim();
  if (!CATEGORY_FOLDERS.includes(category)) category = '待确认';
  return {
    category,
    description: String(parsed.description || '').trim(),
    people: String(parsed.people || '').trim(),
    event_date: String(parsed.event_date || '').trim(),
    confidence: String(parsed.confidence || 'low').trim(),
  };
}

module.exports = { classifyImage, isImageFile, CATEGORY_FOLDERS };
