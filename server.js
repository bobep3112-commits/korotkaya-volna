'use strict';
// Короткая волна: мессенджер на чистом Node.js, без внешних зависимостей.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const BAK_FILE = DB_FILE + '.bak';
const PUBLIC_DIR = path.join(__dirname, 'public');
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const CHANNELS = ['general', 'ideas', 'offtop'];
// Облачное хранилище (необязательно): бесплатная база Upstash Redis через REST.
// Нужно на хостингах, где файлы пропадают при перезапуске (Render Free и т.п.).
const REMOTE_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
const REMOTE_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const REMOTE = !!(REMOTE_URL && REMOTE_TOKEN);
const REMOTE_KEY = 'kv-db';
const MAX_MESSAGES = REMOTE ? 3000 : 10000;
const MAX_TEXT = 2000;
const SESSION_MS = 30 * 24 * 3600 * 1000;

// ---------- хранилище: один JSON-файл ----------
const UP_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UP_DIR, { recursive: true });
let db = { users: {}, sessions: {}, messages: [], uploads: {}, stickers: {}, tickets: [] };
function loadFrom(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
try {
  db = Object.assign(db, loadFrom(DB_FILE));
} catch (e) {
  if (e.code !== 'ENOENT') console.error('db.json повреждён, пробую резервную копию:', e.message);
  try { db = Object.assign(db, loadFrom(BAK_FILE)); } catch (e2) { /* пустая база */ }
}
// Запись идёт синхронно, до ответа клиенту: «отправлено» значит «уже на диске».
// Предыдущая версия хранится как db.json.bak (обновляется не чаще раза в минуту).
let lastBak = 0;
function save() {
  try {
    const tmp = DB_FILE + '.tmp';
    const fd = fs.openSync(tmp, 'w');
    fs.writeSync(fd, JSON.stringify(db));
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    if (Date.now() - lastBak > 60000) {
      try { fs.copyFileSync(DB_FILE, BAK_FILE); lastBak = Date.now(); } catch (e) { /* первой записи ещё нет */ }
    }
    fs.renameSync(tmp, DB_FILE);
  } catch (e) { console.error('не удалось сохранить базу:', e); }
  schedulePush();
}
async function remoteCmd(cmd) {
  const r = await fetch(REMOTE_URL, {
    method: 'POST', headers: { Authorization: 'Bearer ' + REMOTE_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd), signal: AbortSignal.timeout(8000)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || ('HTTP ' + r.status));
  return d.result;
}
let dirty = false, pushing = false, pushTimer = null;
function schedulePush(delay) {
  if (!REMOTE) return;
  dirty = true;
  if (!pushTimer) pushTimer = setTimeout(() => { pushTimer = null; pushRemote(); }, delay || 1500);
}
async function pushRemote() {
  if (!REMOTE || pushing || !dirty) return;
  pushing = true; dirty = false;
  try {
    const now = Date.now();
    const sessions = {};
    for (const [k, v] of Object.entries(db.sessions)) if (v.exp > now) sessions[k] = v;
    await remoteCmd(['SET', REMOTE_KEY, JSON.stringify(Object.assign({}, db, { sessions }))]);
  } catch (e) {
    console.error('облачная база: не удалось записать:', e.message);
    dirty = true; schedulePush(10000);
  } finally {
    pushing = false;
    if (dirty && !pushTimer) schedulePush();
  }
}
async function flush() {
  const t = Date.now();
  while (pushing && Date.now() - t < 4000) await new Promise((r) => setTimeout(r, 50));
  dirty = true; await pushRemote();
}
// Если облачная база настроена, но недоступна, лучше не стартовать: иначе пустая локальная база перезапишет облачную.
async function init() {
  if (!REMOTE) return;
  for (let i = 0; i < 4; i++) {
    try {
      const v = await remoteCmd(['GET', REMOTE_KEY]);
      if (v) { db = Object.assign({ users: {}, sessions: {}, messages: [], uploads: {}, stickers: {}, tickets: [] }, JSON.parse(v)); console.log('База загружена из облака.'); }
      else if (Object.keys(db.users).length) { dirty = true; await pushRemote(); console.log('Локальная база отправлена в облако.'); }
      return;
    } catch (e) { console.error('облачная база недоступна:', e.message); await new Promise((r) => setTimeout(r, 2000)); }
  }
  console.error('Не удалось подключиться к облачной базе, выключаюсь.'); process.exit(1);
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, async () => { save(); try { await flush(); } catch (e) { /* ничего */ } process.exit(0); });
}

// ---------- лимиты запросов ----------
const buckets = new Map();
function allow(key, max, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now > b.reset) { b = { n: 0, reset: now + windowMs }; buckets.set(key, b); }
  b.n++;
  return b.n <= max;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (now > b.reset) buckets.delete(k);
}, 60000).unref();

// ---------- вспомогательное ----------
function clientIp(req) {
  if (TRUST_PROXY) {
    const f = req.headers['x-forwarded-for'];
    if (f) return String(f).split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}
function sha256(s) { return crypto.createHash('sha256').update(s).digest('hex'); }
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function send(res, status, obj, headers) {
  const body = JSON.stringify(obj);
  res.writeHead(status, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  }, headers));
  res.end(body);
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) return reject({ status: 415, msg: 'Нужен JSON' });
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 10 * 1024) { reject({ status: 413, msg: 'Слишком большой запрос' }); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch (e) { reject({ status: 400, msg: 'Некорректный JSON' }); }
    });
    req.on('error', () => reject({ status: 400, msg: 'Ошибка запроса' }));
  });
}
function secureCookie(req) {
  return process.env.COOKIE_SECURE === '1' || req.headers['x-forwarded-proto'] === 'https';
}
function sessionCookie(req, token, maxAgeSec) {
  return `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}` + (secureCookie(req) ? '; Secure' : '');
}
// Возвращает ключ пользователя (имя в нижнем регистре) или null.
function currentUserKey(req) {
  const sid = parseCookies(req).sid;
  if (!sid) return null;
  const h = sha256(sid);
  const s = db.sessions[h];
  if (!s) return null;
  if (Date.now() > s.exp) { delete db.sessions[h]; save(); return null; }
  return db.users[s.user] && !db.users[s.user].banned ? s.user : null;
}
function createSession(req, res, userKey, status, payload) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions[sha256(token)] = { user: userKey, exp: Date.now() + SESSION_MS };
  save();
  send(res, status, payload, { 'Set-Cookie': sessionCookie(req, token, SESSION_MS / 1000) });
}
// ---------- вложения: фото, видео, аудио ----------
// Роли: владелец (задаётся переменной OWNER) -> админы -> пользователи. Премиум выдаёт админ или владелец.
const OWNER_KEY = String(process.env.OWNER || 'богданн').trim().toLowerCase();
const DONATE_URL = /^https:\/\//.test(process.env.DONATE_URL || '') ? process.env.DONATE_URL : '';
const THEMES = ['cyan', 'orange', 'red', 'blue', 'green', 'purple', 'pink', 'yellow', 'white'];
const isOwner = (k) => k === OWNER_KEY;
const isAdmin = (k) => isOwner(k) || !!(db.users[k] && db.users[k].admin);
// Премиум временный: тарифы по дням, «навсегда» хранится как -1.
const PLANS = { week: { name: 'Неделя', days: 7 }, month: { name: 'Месяц', days: 30 }, quarter: { name: '3 месяца', days: 90 }, year: { name: 'Год', days: 365 }, forever: { name: 'Навсегда', days: 0 } };
const PRICES = {};
for (const part of String(process.env.PRICES || '').split(',')) { const [k, v] = part.split('='); if (k && v && PLANS[k.trim()]) PRICES[k.trim()] = v.trim(); }
const CURRENCY = process.env.CURRENCY || '₽';
function premiumActive(u) { return !!u && (u.premium === true || u.premiumUntil === -1 || u.premiumUntil > Date.now()); }
const isPremium = (k) => isAdmin(k) || premiumActive(db.users[k]);
function grantPlan(u, plan, byName) {
  const p = PLANS[plan], now = Date.now();
  if (p.days === 0 || u.premiumUntil === -1 || u.premium === true) u.premiumUntil = -1;
  else u.premiumUntil = (u.premiumUntil > now ? u.premiumUntil : now) + p.days * 86400000;
  u.premium = false; u.premiumBy = byName; u.premiumPlan = plan; u.premiumSince = now;
}
const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '👎', '🙏'];
const adminKeys = () => Object.keys(db.users).filter(isAdmin);
function view(m, viewer) {
  let o = m;
  if (m.reacts) { const r = {}; for (const [e, keys] of Object.entries(m.reacts)) r[e] = keys.map((k) => (db.users[k] ? db.users[k].name : k)); o = Object.assign({}, o, { reacts: r }); }
  if (m.delAt) { o = Object.assign({}, o); delete o.delAt; delete o.delBy; if (viewer && m.delBy === viewer) o.pending = m.delAt; }
  return o;
}
const timers = new Map();
function commitDelete(id) {
  timers.delete(id);
  const i = db.messages.findIndex((x) => x.id === id);
  if (i < 0 || !db.messages[i].delAt) return;
  const [m] = db.messages.splice(i, 1);
  if (m.file) releaseFile(m.file.id);
  save();
  broadcast('delete', { id: m.id, ch: m.ch }, m.ch.startsWith('dm:') ? m.ch.split(':').slice(1) : null);
}
function resumeDeletes() {
  for (const m of db.messages.slice()) if (m.delAt) { if (timers.has(m.id)) continue; timers.set(m.id, setTimeout(() => commitDelete(m.id), Math.max(m.delAt - Date.now(), 0))); }
}
const STICKERS = new Set(['img-vas', 'bye', 'cry', 'shy', 'gift', 'hi', 'love', 'laugh', 'cool', 'wow', 'sleep', 'sad', 'angry', 'cheer', 'ok', 'think', 'party']);
const MB = 1024 * 1024;
const MEDIA = {
  'image/jpeg': 'image', 'image/png': 'image', 'image/webp': 'image', 'image/gif': 'image',
  'video/mp4': 'video', 'video/webm': 'video', 'video/quicktime': 'video', 'video/3gpp': 'video',
  'audio/mpeg': 'audio', 'audio/mp4': 'audio', 'audio/aac': 'audio', 'audio/ogg': 'audio',
  'audio/webm': 'audio', 'audio/wav': 'audio', 'audio/x-wav': 'audio', 'audio/x-m4a': 'audio', 'audio/flac': 'audio'
};
const MEDIA_LIMIT = { image: 8 * MB, audio: 15 * MB, video: 30 * MB };
const MAX_TOTAL = (Number(process.env.MAX_UPLOAD_TOTAL_MB) || 500) * MB;
const MAX_STICKERS = 40;
function usedBytes() {
  let n = 0; const seen = new Set();
  for (const m of db.messages) if (m.file && !seen.has(m.file.id)) { seen.add(m.file.id); n += m.file.size || 0; }
  for (const [id, st] of Object.entries(db.stickers || {})) if (!seen.has(id)) n += st.size || 0;
  for (const u of Object.values(db.uploads || {})) n += u.size || 0;
  return n;
}
function fileOk(id) { return typeof id === 'string' && /^[0-9a-f]{32}$/.test(id); }
function dropFile(id) { if (fileOk(id)) fs.unlink(path.join(UP_DIR, id), () => {}); }
// Файл удаляется с диска, только если его больше не использует ни сообщение, ни набор стикеров.
function releaseFile(id) {
  if (!id || (db.stickers && db.stickers[id])) return;
  if (db.messages.some((x) => x.file && x.file.id === id)) return;
  dropFile(id);
}
function looksRight(kind, mime, b) {
  if (kind !== 'image') return b.length > 0;
  if (mime === 'image/jpeg') return b[0] === 0xFF && b[1] === 0xD8;
  if (mime === 'image/png') return b[0] === 0x89 && b[1] === 0x50;
  if (mime === 'image/gif') return b.slice(0, 3).toString() === 'GIF';
  if (mime === 'image/webp') return b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP';
  return false;
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0, tooBig = false; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) tooBig = true; else chunks.push(c); });
    req.on('end', () => (tooBig ? reject({ status: 413, msg: `Файл слишком большой (максимум ${Math.round(limit / MB)} МБ).` }) : resolve(Buffer.concat(chunks))));
    req.on('error', () => reject({ status: 400, msg: 'Загрузка прервана.' }));
  });
}
setInterval(() => {
  const now = Date.now(); let ch = false;
  for (const [id, u] of Object.entries(db.uploads || {})) if (now - u.ts > 3600 * 1000) { dropFile(id); delete db.uploads[id]; ch = true; }
  if (ch) save();
}, 10 * 60 * 1000).unref();
const NAME_RE = /^[\p{L}\p{N}_-]{3,20}$/u;

// Личный чат: id из двух ключей по алфавиту, например dm:anna:boris
function dmId(a, b) { return 'dm:' + [a, b].sort().join(':'); }
function addDm(aKey, bKey) {
  const u = db.users[aKey];
  if (!u) return;
  if (!Array.isArray(u.dms)) u.dms = [];
  if (!u.dms.includes(bKey)) u.dms.push(bKey);
}

// ---------- realtime (Server-Sent Events) ----------
const clients = new Map(); // ответ -> ключ пользователя
function broadcast(event, data, audience) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const [c, key] of clients) if (!audience || audience.includes(key)) c.write(payload);
}
setInterval(() => { for (const c of clients.keys()) c.write(': ping\n\n'); }, 25000).unref();

// ---------- API ----------
async function handleApi(req, res, url) {
  const route = req.method + ' ' + url.pathname;
  const ip = clientIp(req);

  if (route === 'POST /api/register') {
    if (!allow('reg:' + ip, 5, 3600 * 1000)) return send(res, 429, { error: 'Слишком много регистраций. Попробуйте позже.' });
    const b = await readJson(req);
    const name = String(b.username || '').trim();
    const pw = String(b.password || '');
    if (!NAME_RE.test(name)) return send(res, 400, { error: 'Ник: 3–20 символов, буквы, цифры, _ и -.' });
    if (pw.length < 8 || pw.length > 100) return send(res, 400, { error: 'Пароль: от 8 до 100 символов.' });
    const key = name.toLowerCase();
    if (db.users[key]) return send(res, 409, { error: 'Этот ник уже занят.' });
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = (await scrypt(pw, salt, 64)).toString('hex');
    if (db.users[key]) return send(res, 409, { error: 'Этот ник уже занят.' });
    db.users[key] = { name, salt, hash, created: Date.now(), dms: [] };
    return createSession(req, res, key, 201, { user: name });
  }

  if (route === 'POST /api/login') {
    if (!allow('login:' + ip, 10, 60 * 1000)) return send(res, 429, { error: 'Слишком много попыток. Подождите минуту.' });
    const b = await readJson(req);
    const key = String(b.username || '').trim().toLowerCase();
    const pw = String(b.password || '');
    const u = db.users[key];
    const salt = u ? u.salt : 'x'.repeat(32);
    const hash = await scrypt(pw.slice(0, 100), salt, 64);
    const ok = u && crypto.timingSafeEqual(hash, Buffer.from(u.hash, 'hex'));
    if (!ok) return send(res, 401, { error: 'Неверный ник или пароль.' });
    if (u.banned) return send(res, 403, { error: 'Аккаунт заблокирован администратором.' });
    return createSession(req, res, key, 200, { user: u.name });
  }

  if (route === 'POST /api/logout') {
    const sid = parseCookies(req).sid;
    if (sid) { delete db.sessions[sha256(sid)]; save(); }
    return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
  }

  if (route === 'GET /api/health') return send(res, 200, { ok: true, cloud: REMOTE });

  // Сохранённые аккаунты: отдельный токен устройства, вход по нему без пароля.
  if (route === 'POST /api/token-login') {
    if (!allow('tok:' + ip, 30, 60 * 1000)) return send(res, 429, { error: 'Слишком много попыток.' });
    const b = await readJson(req);
    const token = String(b.token || '');
    const sess = /^[0-9a-f]{64}$/.test(token) ? db.sessions[sha256(token)] : null;
    if (!sess || Date.now() > sess.exp || !db.users[sess.user] || db.users[sess.user].banned) return send(res, 401, { error: 'Сохранение устарело. Войдите с паролем.' });
    return send(res, 200, { user: db.users[sess.user].name }, { 'Set-Cookie': sessionCookie(req, token, SESSION_MS / 1000) });
  }
  if (route === 'POST /api/forget') {
    const b = await readJson(req);
    const token = String(b.token || '');
    if (/^[0-9a-f]{64}$/.test(token)) { delete db.sessions[sha256(token)]; save(); }
    return send(res, 200, { ok: true });
  }

  const ukey = currentUserKey(req);
  if (!ukey) return send(res, 401, { error: 'Нужно войти.' });
  if (route === 'POST /api/device-token') {
    const token = crypto.randomBytes(32).toString('hex');
    db.sessions[sha256(token)] = { user: ukey, exp: Date.now() + SESSION_MS };
    save();
    return send(res, 200, { token });
  }
  const me = db.users[ukey];
  const user = me.name;

  if (route === 'GET /api/me') {
    const dms = (me.dms || []).map((k) => db.users[k] && db.users[k].name).filter(Boolean);
    const blocked = (me.blocked || []).map((k) => db.users[k] && db.users[k].name).filter(Boolean);
    const owner = db.users[OWNER_KEY];
    return send(res, 200, {
      user, channels: CHANNELS, dms, blocked,
      role: isOwner(ukey) ? 'owner' : isAdmin(ukey) ? 'admin' : 'user',
      premium: isPremium(ukey), badgeOff: !!me.badgeOff, theme: isPremium(ukey) ? (me.theme || 'cyan') : 'cyan',
      premiumInfo: { until: premiumActive(me) ? (me.premiumUntil > 0 ? me.premiumUntil : -1) : 0, by: me.premiumBy || '', plan: me.premiumPlan || '', auto: isAdmin(ukey) },
      plans: Object.entries(PLANS).map(([id, p]) => ({ id, name: p.name, days: p.days, price: PRICES[id] || '' })), currency: CURRENCY,
      openTickets: isAdmin(ukey) ? db.tickets.filter((t) => t.status === 'open').length : 0,
      donate: DONATE_URL, ownerName: owner ? owner.name : OWNER_KEY
    });
  }

  if (route === 'POST /api/tickets') {
    if (!allow('tk:' + ukey, 6, 10 * 60 * 1000)) return send(res, 429, { error: 'Слишком много заявок. Подождите немного.' });
    const b = await readJson(req);
    const type = b.type === 'premium' ? 'premium' : 'support';
    const text = String(b.text || '').trim().slice(0, 500);
    if (type === 'support' && !text) return send(res, 400, { error: 'Напишите, что случилось.' });
    if (type === 'premium' && !PLANS[b.plan]) return send(res, 400, { error: 'Выберите тариф.' });
    if (db.tickets.filter((t) => t.user === user && t.status === 'open').length >= 3) return send(res, 400, { error: 'У вас уже 3 открытые заявки. Дождитесь ответа.' });
    const t = { id: crypto.randomUUID(), user, type, plan: type === 'premium' ? b.plan : '', text, ts: Date.now(), status: 'open' };
    db.tickets.push(t);
    if (db.tickets.length > 500) db.tickets.splice(0, db.tickets.length - 500);
    save(); broadcast('tickets', {}, adminKeys());
    return send(res, 201, { ok: true });
  }
  if (route === 'GET /api/tickets') {
    const all = isAdmin(ukey);
    const list = db.tickets.filter((t) => all || t.user === user).slice().reverse();
    list.sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1));
    return send(res, 200, { tickets: list.slice(0, 100).map((t) => Object.assign({}, t, { planName: t.plan && PLANS[t.plan] ? PLANS[t.plan].name : '' })) });
  }
  if (req.method === 'POST' && /^\/api\/tickets\/[0-9a-f-]{36}\/resolve$/.test(url.pathname)) {
    if (!isAdmin(ukey)) return send(res, 403, { error: 'Нет прав.' });
    const t = db.tickets.find((x) => x.id === url.pathname.split('/')[3]);
    if (!t) return send(res, 404, { error: 'Заявка не найдена.' });
    if (t.status !== 'open') return send(res, 400, { error: 'Заявка уже закрыта.' });
    const b = await readJson(req);
    const action = ['grant', 'done', 'reject'].includes(b.action) ? b.action : 'done';
    if (action === 'grant') {
      const tk = t.user.toLowerCase(), target = db.users[tk];
      if (t.type !== 'premium' || !PLANS[t.plan] || !target) return send(res, 400, { error: 'Эту заявку нельзя выдать.' });
      grantPlan(target, t.plan, user);
      t.status = 'granted';
    } else t.status = action === 'reject' ? 'rejected' : 'done';
    t.by = user; t.doneTs = Date.now();
    save(); broadcast('tickets', {}, adminKeys());
    if (action === 'grant') broadcast('profiles', {});
    return send(res, 200, { ok: true });
  }

  if (req.method === 'POST' && /^\/api\/messages\/[^/]+\/react$/.test(url.pathname)) {
    const m = db.messages.find((x) => x.id === decodeURIComponent(url.pathname.split('/')[3]));
    if (!m || (m.ch.startsWith('dm:') && !m.ch.split(':').slice(1).includes(ukey))) return send(res, 404, { error: 'Сообщение не найдено.' });
    const b = await readJson(req);
    if (!REACTIONS.includes(b.emoji)) return send(res, 400, { error: 'Такой реакции нет.' });
    if (!allow('rx:' + ukey, 60, 60 * 1000)) return send(res, 429, { error: 'Слишком часто.' });
    m.reacts = m.reacts || {};
    const had = (m.reacts[b.emoji] || []).includes(ukey);
    for (const e of Object.keys(m.reacts)) { m.reacts[e] = m.reacts[e].filter((k) => k !== ukey); if (!m.reacts[e].length) delete m.reacts[e]; }
    if (!had) (m.reacts[b.emoji] = m.reacts[b.emoji] || []).push(ukey);
    if (!Object.keys(m.reacts).length) delete m.reacts;
    save();
    broadcast('react', { id: m.id, ch: m.ch, reacts: view(m).reacts || {} }, m.ch.startsWith('dm:') ? m.ch.split(':').slice(1) : null);
    return send(res, 200, { ok: true });
  }
  if (req.method === 'POST' && /^\/api\/messages\/[^/]+\/undo$/.test(url.pathname)) {
    const m = db.messages.find((x) => x.id === decodeURIComponent(url.pathname.split('/')[3]));
    if (!m || !m.delAt || m.delBy !== ukey) return send(res, 404, { error: 'Отменять уже нечего.' });
    clearTimeout(timers.get(m.id)); timers.delete(m.id);
    delete m.delAt; delete m.delBy; save();
    return send(res, 200, { ok: true });
  }

  if (route === 'GET /api/badges') {
    const admins = [], premium = [];
    for (const [k, u] of Object.entries(db.users)) {
      if (isAdmin(k)) admins.push(u.name);
      if (isPremium(k) && !u.badgeOff) premium.push(u.name);
    }
    return send(res, 200, { admins, premium });
  }

  if (route === 'POST /api/settings') {
    const b = await readJson(req);
    if (typeof b.badgeOff === 'boolean') me.badgeOff = b.badgeOff;
    if (b.theme !== undefined) {
      const t = String(b.theme);
      if (!THEMES.includes(t)) return send(res, 400, { error: 'Нет такого цвета.' });
      if (t !== 'cyan' && !isPremium(ukey)) return send(res, 403, { error: 'Цвета доступны с премиумом.' });
      me.theme = t;
    }
    save(); broadcast('profiles', {});
    return send(res, 200, { ok: true });
  }

  if (route === 'POST /api/admin/grant' || route === 'POST /api/admin/ban') {
    if (!isAdmin(ukey)) return send(res, 403, { error: 'Нет прав.' });
    const b = await readJson(req);
    const tk = String(b.name || '').trim().replace(/^@/, '').toLowerCase();
    const target = db.users[tk];
    if (!target) return send(res, 404, { error: 'Такого ника нет.' });
    if (route === 'POST /api/admin/grant') {
      const what = b.what === 'admin' ? 'admin' : b.what === 'premium' ? 'premium' : null;
      if (!what) return send(res, 400, { error: 'Нельзя.' });
      if (what === 'admin' && !isOwner(ukey)) return send(res, 403, { error: 'Админов назначает только владелец.' });
      if (what === 'admin' && isOwner(tk)) return send(res, 400, { error: 'Владелец уже главный.' });
      if (what === 'premium') {
        if (b.on === false) { target.premiumUntil = 0; target.premium = false; }
        else { if (!PLANS[b.plan]) return send(res, 400, { error: 'Выберите тариф.' }); grantPlan(target, b.plan, me.name); }
      } else target[what] = !!b.on;
    } else {
      if (tk === ukey || isOwner(tk) || (isAdmin(tk) && !isOwner(ukey))) return send(res, 403, { error: 'Этого пользователя забанить нельзя.' });
      target.banned = b.on !== false;
      if (target.banned) for (const [h, sess] of Object.entries(db.sessions)) if (sess.user === tk) delete db.sessions[h];
    }
    save(); broadcast('profiles', {});
    return send(res, 200, { ok: true });
  }

  if (route === 'POST /api/block' || route === 'POST /api/unblock') {
    const b = await readJson(req);
    const okey = String(b.name || '').trim().replace(/^@/, '').toLowerCase();
    if (!db.users[okey] || okey === ukey) return send(res, 400, { error: 'Нельзя.' });
    const set = new Set(me.blocked || []);
    if (route === 'POST /api/block') set.add(okey); else set.delete(okey);
    me.blocked = [...set];
    save();
    return send(res, 200, { ok: true });
  }

  // Добавить личный чат по нику
  if (route === 'POST /api/dms') {
    if (!allow('dm:' + ukey, 30, 60 * 1000)) return send(res, 429, { error: 'Слишком много запросов. Подождите минуту.' });
    const b = await readJson(req);
    const okey = String(b.name || '').trim().replace(/^@/, '').toLowerCase();
    const other = db.users[okey];
    if (!other) return send(res, 404, { error: 'Пользователь с таким ником не найден.' });
    if (okey === ukey) return send(res, 400, { error: 'Это ваш собственный ник.' });
    addDm(ukey, okey);
    save();
    return send(res, 200, { name: other.name });
  }

  if (route === 'POST /api/upload') {
    if (!allow('up:' + ukey, 12, 60 * 1000)) return send(res, 429, { error: 'Слишком много файлов. Подождите минуту.' });
    const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const kind = MEDIA[mime];
    if (!kind) return send(res, 415, { error: 'Такой тип файла не поддерживается. Можно фото, видео и аудио.' });
    const limit = MEDIA_LIMIT[kind];
    if (Number(req.headers['content-length'] || 0) > limit) return send(res, 413, { error: `Файл слишком большой (максимум ${Math.round(limit / MB)} МБ).` });
    if (usedBytes() > MAX_TOTAL) return send(res, 507, { error: 'Хранилище файлов заполнено.' });
    const buf = await readBody(req, limit);
    if (!looksRight(kind, mime, buf)) return send(res, 400, { error: 'Файл повреждён или не подходит.' });
    const id = crypto.randomBytes(16).toString('hex');
    await fs.promises.writeFile(path.join(UP_DIR, id), buf);
    let name = 'file';
    try { name = decodeURIComponent(String(req.headers['x-name'] || 'file')).replace(/[^\p{L}\p{N}._ -]/gu, '').slice(0, 60) || 'file'; } catch (e) { /* имя по умолчанию */ }
    const w = Math.min(Math.max(parseInt(url.searchParams.get('w'), 10) || 0, 0), 10000);
    const h = Math.min(Math.max(parseInt(url.searchParams.get('h'), 10) || 0, 0), 10000);
    db.uploads[id] = { owner: ukey, ts: Date.now(), size: buf.length, mime, kind, name, w: kind === 'image' ? w : 0, h: kind === 'image' ? h : 0 };
    save();
    return send(res, 201, { id });
  }

  if (route === 'GET /api/stickers') {
    const list = (me.stickers || []).map((id) => db.stickers[id] && { id, w: db.stickers[id].w, h: db.stickers[id].h }).filter(Boolean);
    return send(res, 200, { stickers: list });
  }
  if (route === 'POST /api/stickers') {
    if (!allow('stk:' + ukey, 10, 60 * 1000)) return send(res, 429, { error: 'Слишком много запросов. Подождите минуту.' });
    const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!['image/png', 'image/webp', 'image/jpeg'].includes(mime)) return send(res, 415, { error: 'Нужна картинка PNG, WebP или JPEG.' });
    if ((me.stickers || []).length >= MAX_STICKERS) return send(res, 400, { error: `Можно сохранить не больше ${MAX_STICKERS} стикеров. Удалите ненужные.` });
    if (usedBytes() > MAX_TOTAL) return send(res, 507, { error: 'Хранилище файлов заполнено.' });
    const buf = await readBody(req, 1 * MB);
    if (!looksRight('image', mime, buf)) return send(res, 400, { error: 'Файл повреждён или не подходит.' });
    const id = crypto.randomBytes(16).toString('hex');
    await fs.promises.writeFile(path.join(UP_DIR, id), buf);
    const w = Math.min(Math.max(parseInt(url.searchParams.get('w'), 10) || 0, 0), 2000);
    const h = Math.min(Math.max(parseInt(url.searchParams.get('h'), 10) || 0, 0), 2000);
    db.stickers[id] = { owner: ukey, ts: Date.now(), size: buf.length, mime, kind: 'image', name: 'sticker', w, h };
    if (!Array.isArray(me.stickers)) me.stickers = [];
    me.stickers.push(id);
    save();
    return send(res, 201, { id, w, h });
  }
  if (req.method === 'DELETE' && url.pathname.startsWith('/api/stickers/')) {
    const id = url.pathname.slice('/api/stickers/'.length);
    if (!fileOk(id) || !db.stickers[id] || db.stickers[id].owner !== ukey) return send(res, 404, { error: 'Стикер не найден.' });
    delete db.stickers[id];
    me.stickers = (me.stickers || []).filter((x) => x !== id);
    releaseFile(id);
    save();
    return send(res, 200, { ok: true });
  }

  if (req.method === 'GET' && url.pathname.startsWith('/api/files/')) {
    const id = url.pathname.slice('/api/files/'.length);
    if (!fileOk(id)) return send(res, 404, { error: 'Не найдено.' });
    const m = db.messages.find((x) => x.file && x.file.id === id);
    let meta;
    if (m) {
      if (m.ch.startsWith('dm:') && !m.ch.split(':').slice(1).includes(ukey)) return send(res, 404, { error: 'Не найдено.' });
      meta = m.file;
    } else {
      const st = db.stickers[id];
      if (!st || st.owner !== ukey) return send(res, 404, { error: 'Не найдено.' });
      meta = st;
    }
    const file = path.join(UP_DIR, id);
    let st;
    try { st = fs.statSync(file); } catch (e) { return send(res, 404, { error: 'Файл недоступен.' }); }
    const head = { 'Content-Type': meta.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400', 'Content-Disposition': 'inline' };
    const rg = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
    if (rg && (rg[1] || rg[2])) {
      let a = rg[1] === '' ? Math.max(st.size - Number(rg[2]), 0) : Number(rg[1]);
      let z = rg[1] === '' || rg[2] === '' ? st.size - 1 : Math.min(Number(rg[2]), st.size - 1);
      if (a > z || a >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, Object.assign(head, { 'Content-Range': `bytes ${a}-${z}/${st.size}`, 'Content-Length': z - a + 1 }));
      return fs.createReadStream(file, { start: a, end: z }).pipe(res);
    }
    res.writeHead(200, Object.assign(head, { 'Content-Length': st.size }));
    return fs.createReadStream(file).pipe(res);
  }

  if (route === 'GET /api/messages') {
    let channelId;
    const withName = url.searchParams.get('with');
    if (withName) {
      const okey = withName.trim().toLowerCase();
      if (!db.users[okey]) return send(res, 404, { error: 'Пользователь не найден.' });
      channelId = dmId(ukey, okey);
    } else {
      const ch = url.searchParams.get('ch');
      if (!CHANNELS.includes(ch)) return send(res, 400, { error: 'Нет такого канала.' });
      channelId = ch;
    }
    const list = [];
    for (let i = db.messages.length - 1; i >= 0 && list.length < 100; i--) {
      if (db.messages[i].ch === channelId) list.push(db.messages[i]);
    }
    return send(res, 200, { messages: list.reverse().map((x) => view(x, ukey)) });
  }

  if (route === 'POST /api/messages') {
    if (!allow('msg:' + ukey, 20, 10 * 1000)) return send(res, 429, { error: 'Слишком быстро. Подождите немного.' });
    const b = await readJson(req);
    const text = String(b.text || '').trim();
    const stk = b.sticker && STICKERS.has(String(b.sticker)) ? String(b.sticker) : null;
    if (b.sticker && !stk) return send(res, 400, { error: 'Нет такого стикера.' });
    const own = b.my ? db.stickers[String(b.my)] : null;
    if (b.my && (!own || own.owner !== ukey)) return send(res, 400, { error: 'Стикер не найден.' });
    const up = b.file ? db.uploads[String(b.file)] : null;
    if (b.file && (!up || up.owner !== ukey)) return send(res, 400, { error: 'Файл не найден. Загрузите его заново.' });
    if ((!text && !up && !stk && !own) || text.length > MAX_TEXT) return send(res, 400, { error: `Сообщение: от 1 до ${MAX_TEXT} символов.` });
    let channelId, to = null, audience = null;
    if (b.to) {
      const okey = String(b.to).trim().toLowerCase();
      const other = db.users[okey];
      if (!other) return send(res, 404, { error: 'Пользователь не найден.' });
      if (okey === ukey) return send(res, 400, { error: 'Нельзя писать самому себе.' });
      if ((other.blocked || []).includes(ukey)) return send(res, 403, { error: 'Этот пользователь вас заблокировал.' });
      if ((me.blocked || []).includes(okey)) return send(res, 403, { error: 'Вы заблокировали этого пользователя. Разблокируйте его, чтобы писать.' });
      channelId = dmId(ukey, okey); to = other.name; audience = [ukey, okey];
      addDm(ukey, okey); addDm(okey, ukey);
    } else {
      channelId = String(b.ch || '');
      if (!CHANNELS.includes(channelId)) return send(res, 400, { error: 'Нет такого канала.' });
    }
    const m = { id: crypto.randomUUID(), ch: channelId, user, text, ts: Date.now() };
    if (to) m.to = to;
    if (stk && !up) m.sticker = stk;
    if (own && !up) { m.stk = 1; m.file = { id: String(b.my), kind: 'image', mime: own.mime, size: own.size, name: 'sticker' }; if (own.w && own.h) { m.file.w = own.w; m.file.h = own.h; } }
    if (up) {
      m.file = { id: String(b.file), kind: up.kind, mime: up.mime, size: up.size, name: up.name };
      if (up.w && up.h) { m.file.w = up.w; m.file.h = up.h; }
      delete db.uploads[String(b.file)];
    }
    db.messages.push(m);
    if (db.messages.length > MAX_MESSAGES) {
      const gone = db.messages.splice(0, db.messages.length - MAX_MESSAGES);
      for (const old of gone) if (old.file) releaseFile(old.file.id);
    }
    save();
    broadcast('message', view(m), audience);
    return send(res, 201, { message: view(m) });
  }

  if (req.method === 'DELETE' && url.pathname.startsWith('/api/messages/')) {
    const id = decodeURIComponent(url.pathname.slice('/api/messages/'.length));
    const i = db.messages.findIndex((m) => m.id === id);
    if (i < 0) return send(res, 404, { error: 'Сообщение не найдено.' });
    if (db.messages[i].user !== user && !(isAdmin(ukey) && !db.messages[i].ch.startsWith('dm:'))) return send(res, 403, { error: 'Можно удалять только свои сообщения.' });
    const m = db.messages[i];
    if (!m.delAt) {
      m.delAt = Date.now() + 10000; m.delBy = ukey; save();
      timers.set(m.id, setTimeout(() => commitDelete(m.id), 10000));
    }
    return send(res, 200, { ok: true, delAt: m.delAt });
  }

  if (route === 'GET /api/stream') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.write('retry: 3000\n\n');
    clients.set(res, ukey);
    req.on('close', () => clients.delete(res));
    return;
  }

  return send(res, 404, { error: 'Не найдено.' });
}

// ---------- статические файлы ----------
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8'
};
function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  let p;
  try { p = decodeURIComponent(url.pathname); } catch (e) { res.writeHead(400); return res.end(); }
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Не найдено'); }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(req.method === 'HEAD' ? undefined : buf);
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; media-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch (e) { res.writeHead(400); return res.end(); }
  try {
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
    else serveStatic(req, res, url);
  } catch (e) {
    if (e && e.status) return send(res, e.status, { error: e.msg });
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'Ошибка сервера.' });
  }
});
init().then(() => { resumeDeletes(); return server.listen(PORT, HOST, () => console.log(`ВОВЕР: http://localhost:${PORT}`)); });
