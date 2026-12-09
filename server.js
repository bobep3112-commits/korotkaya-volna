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
fs.mkdirSync(DATA_DIR, { recursive: true });
let db = { users: {}, sessions: {}, messages: [] };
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
      if (v) { db = Object.assign({ users: {}, sessions: {}, messages: [] }, JSON.parse(v)); console.log('База загружена из облака.'); }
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
  return db.users[s.user] ? s.user : null;
}
function createSession(req, res, userKey, status, payload) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions[sha256(token)] = { user: userKey, exp: Date.now() + SESSION_MS };
  save();
  send(res, status, payload, { 'Set-Cookie': sessionCookie(req, token, SESSION_MS / 1000) });
}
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
    if (!sess || Date.now() > sess.exp || !db.users[sess.user]) return send(res, 401, { error: 'Сохранение устарело. Войдите с паролем.' });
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
    return send(res, 200, { user, channels: CHANNELS, dms, blocked });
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
    return send(res, 200, { messages: list.reverse() });
  }

  if (route === 'POST /api/messages') {
    if (!allow('msg:' + ukey, 20, 10 * 1000)) return send(res, 429, { error: 'Слишком быстро. Подождите немного.' });
    const b = await readJson(req);
    const text = String(b.text || '').trim();
    if (!text || text.length > MAX_TEXT) return send(res, 400, { error: `Сообщение: от 1 до ${MAX_TEXT} символов.` });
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
    db.messages.push(m);
    if (db.messages.length > MAX_MESSAGES) db.messages.splice(0, db.messages.length - MAX_MESSAGES);
    save();
    broadcast('message', m, audience);
    return send(res, 201, { message: m });
  }

  if (req.method === 'DELETE' && url.pathname.startsWith('/api/messages/')) {
    const id = decodeURIComponent(url.pathname.slice('/api/messages/'.length));
    const i = db.messages.findIndex((m) => m.id === id);
    if (i < 0) return send(res, 404, { error: 'Сообщение не найдено.' });
    if (db.messages[i].user !== user) return send(res, 403, { error: 'Можно удалять только свои сообщения.' });
    const [m] = db.messages.splice(i, 1);
    save();
    broadcast('delete', { id: m.id, ch: m.ch }, m.ch.startsWith('dm:') ? m.ch.split(':').slice(1) : null);
    return send(res, 200, { ok: true });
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
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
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
    "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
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
init().then(() => server.listen(PORT, HOST, () => console.log(`ВОВЕР: http://localhost:${PORT}`)));
