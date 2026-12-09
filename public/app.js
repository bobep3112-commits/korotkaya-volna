(function () {
  'use strict';
  var CHANNELS = [
    { id: 'general', name: 'Общий' },
    { id: 'ideas', name: 'Идеи' },
    { id: 'offtop', name: 'Оффтоп' }
  ];
  var PALETTE = ['#FF8A3D', '#FFC24D', '#FF7A90', '#6CB8FF', '#5FD3A6', '#B7A1FF', '#B6E04F', '#E6D3B3'];
  var EMOJI = [
    { icon: '😀', list: '😀 😃 😄 😁 😆 😅 😂 🤣 🙂 😉 😊 😇 🥰 😍 🤩 😘 😋 😛 😜 🤪 😎 🤓 🥳 😏 😒 😔 😢 😭 😤 😡 🤯 😱 😳 🥺 😴 🤔 🤗 🙄 😬 🤐 😶 😐' },
    { icon: '👍', list: '👍 👎 👌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👋 🤚 ✋ 🖖 👏 🙌 🤝 🙏 💪 ✍️ 🫶 🤌 👀 🧠' },
    { icon: '❤️', list: '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 ❣️ 💕 💞 💓 💗 💖 💘 ✨ ⭐ 🌟 💫 🔥 💥 💯 ✅ ❌ ❗ ❓ ⚡' },
    { icon: '🐱', list: '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🦄 🐝 🦋 🐢 🐙 🐳 🐬 🌸 🌹 🌲' },
    { icon: '🍕', list: '🍎 🍌 🍉 🍓 🍒 🍑 🥑 🍅 🌽 🍕 🍔 🍟 🌭 🌮 🍣 🍜 🍩 🍪 🎂 🍫 🍿 ☕ 🍺 🍷 🥂' },
    { icon: '🎉', list: '🎉 🎊 🎁 🎈 🎮 🎧 🎵 🎬 📷 📱 💻 ⌚ 💡 🔑 🔒 📌 📎 ✏️ 📚 ⚽ 🏀 🚗 ✈️ 🚀 🌍 ☀️ 🌙 ⛄' }
  ];
  var $ = function (id) { return document.getElementById(id); };
  var me = null, dms = [], cur = { t: 'ch', id: 'general' }, msgs = [], seen = {}, unread = {};
  var es = null, hadOpen = false, stickNext = true, mode = 'login', emojiCat = 0;

  var blocked = [];
  function isBlocked(n) { return blocked.indexOf(String(n).toLowerCase()) >= 0; }
  function vis(m) { return m.ch.indexOf('dm:') === 0 || !isBlocked(m.user); }
  function keyOf(c) { return c.t + ':' + c.id; }
  function msgKey(m) {
    if (m.ch.indexOf('dm:') === 0) return 'dm:' + (m.user === me ? m.to : m.user);
    return 'ch:' + m.ch;
  }
  function colorFor(name) {
    var h = 0;
    for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    return PALETTE[h % PALETTE.length];
  }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }

  function api(method, url, body) {
    return fetch(url, {
      method: method, credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
    }).catch(function () { return { ok: false, status: 0, data: { error: 'Нет связи с сервером.' } }; });
  }
  function setStatus(text, isErr) {
    var el = $('status'); el.textContent = text || ''; el.hidden = !text; el.className = 'status' + (isErr ? ' err' : '');
  }

  // ---------- вход и регистрация ----------
  function setMode(m) {
    mode = m;
    $('tabLogin').setAttribute('aria-selected', m === 'login');
    $('tabRegister').setAttribute('aria-selected', m === 'register');
    $('authSubmit').textContent = m === 'login' ? 'Войти' : 'Создать аккаунт';
    $('authHint').hidden = m === 'login';
    $('password').autocomplete = m === 'login' ? 'current-password' : 'new-password';
    $('authError').hidden = true;
  }
  $('tabLogin').addEventListener('click', function () { setMode('login'); });
  $('tabRegister').addEventListener('click', function () { setMode('register'); });
  $('authForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = $('authSubmit'); btn.disabled = true; $('authError').hidden = true;
    api('POST', mode === 'login' ? '/api/login' : '/api/register',
      { username: $('username').value, password: $('password').value }).then(function (r) {
      btn.disabled = false;
      if (!r.ok) { $('authError').textContent = (r.data && r.data.error) || 'Не получилось. Попробуйте ещё раз.'; $('authError').hidden = false; return; }
      $('password').value = ''; offerAfterLogin = true;
      boot();
    });
  });
  // ---------- сохранённые аккаунты на этом устройстве ----------
  var offerAfterLogin = false;
  function saved() { try { return JSON.parse(store('kv.accs') || '[]'); } catch (e) { return []; } }
  function setSaved(l) { store('kv.accs', JSON.stringify(l)); }
  function isSaved(n) { return saved().some(function (a) { return a.name.toLowerCase() === n.toLowerCase(); }); }
  function mk(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function openSheet(title, text) {
    $('sheetTitle').textContent = title;
    $('sheetText').textContent = text || ''; $('sheetText').hidden = !text;
    $('sheetList').replaceChildren(); $('sheetActions').replaceChildren();
    $('sheet').hidden = false;
  }
  function closeSheet() { $('sheet').hidden = true; }
  $('sheet').addEventListener('click', function (e) { if (e.target === $('sheet')) closeSheet(); });
  function btn(label, cls, fn) { var b = mk('button', cls, label); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function offerSave() {
    openSheet('Сохранить аккаунт?', 'Аккаунт «' + me + '» появится в списке на этом устройстве, и переключаться можно будет одним нажатием.');
    $('sheetActions').append(
      btn('Сохранить', 'primary', function () {
        api('POST', '/api/device-token').then(function (r) {
          if (r.ok) { var l = saved().filter(function (a) { return a.name.toLowerCase() !== me.toLowerCase(); }); l.push({ name: me, token: r.data.token }); setSaved(l); }
          closeSheet();
        });
      }),
      btn('Не сейчас', 'ghost', closeSheet));
  }
  function openAccounts() {
    openSheet('Аккаунты');
    saved().forEach(function (a) {
      var row = mk('div', 'acc');
      var av = mk('span', 'ava', Array.from(a.name)[0].toUpperCase()); av.style.setProperty('--c', colorFor(a.name));
      var nm = mk('span', 'nm', a.name);
      row.append(av, nm);
      if (a.name.toLowerCase() === me.toLowerCase()) row.appendChild(mk('span', 'cur', 'сейчас'));
      else {
        row.tabIndex = 0; row.setAttribute('role', 'button');
        var go = function () {
          api('POST', '/api/token-login', { token: a.token }).then(function (r) {
            if (!r.ok) { setSaved(saved().filter(function (x) { return x.token !== a.token; })); openAccounts(); return; }
            closeSheet(); leaveChat(); boot();
          });
        };
        row.addEventListener('click', go);
        row.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
      }
      var rm = mk('button', 'rm', '×'); rm.type = 'button'; rm.setAttribute('aria-label', 'Убрать из списка');
      rm.addEventListener('click', function (e) {
        e.stopPropagation();
        api('POST', '/api/forget', { token: a.token });
        setSaved(saved().filter(function (x) { return x.token !== a.token; })); openAccounts();
      });
      row.appendChild(rm);
      $('sheetList').appendChild(row);
    });
    if (!isSaved(me)) $('sheetActions').appendChild(btn('Сохранить этот аккаунт', 'ghost', offerSave));
    $('sheetActions').append(
      btn('Добавить аккаунт', 'primary', function () { closeSheet(); api('POST', '/api/logout').then(leaveChat); }),
      btn('Выйти', 'ghost', function () { closeSheet(); api('POST', '/api/logout').then(leaveChat); }));
  }
  $('logout').addEventListener('click', openAccounts);

  function showAuth() { $('app').hidden = true; $('auth').hidden = false; $('username').focus(); }
  function leaveChat() {
    if (es) { es.close(); es = null; }
    me = null; blocked = []; dms = []; msgs = []; seen = {}; unread = {}; hadOpen = false;
    cur = { t: 'ch', id: 'general' };
    $('emoji').hidden = true; $('addDmForm').hidden = true;
    showAuth();
  }
  function boot() {
    api('GET', '/api/me').then(function (r) {
      if (!r.ok) return showAuth();
      me = r.data.user; dms = r.data.dms || []; blocked = (r.data.blocked || []).map(function (n) { return n.toLowerCase(); });
      var saved = null;
      try { saved = JSON.parse(store('kv.cur') || 'null'); } catch (e) {}
      if (saved && ((saved.t === 'ch' && CHANNELS.some(function (c) { return c.id === saved.id; })) || (saved.t === 'dm' && dms.indexOf(saved.id) >= 0))) cur = saved;
      $('auth').hidden = true; $('app').hidden = false;
      $('meName').textContent = me; $('meAva').textContent = Array.from(me)[0].toUpperCase(); $('meAva').style.setProperty('--c', '#7FDBFF');
      renderTabs(); updatePlaceholder(); loadMessages(); connect();
      if (offerAfterLogin) { offerAfterLogin = false; if (!isSaved(me)) offerSave(); }
    });
  }

  // ---------- вкладки: каналы и личные чаты ----------
  function tab(c, label) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'tab'; b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', keyOf(c) === keyOf(cur) ? 'true' : 'false');
    b.appendChild(document.createTextNode(label));
    var n = unread[keyOf(c)];
    if (n) { var s = document.createElement('span'); s.className = 'badge'; s.textContent = n > 99 ? '99+' : n; b.appendChild(s); }
    b.addEventListener('click', function () { closeDrawer(); select(c); });
    return b;
  }
  function openDrawer() { $('drawer').classList.add('open'); $('drawer').setAttribute('aria-hidden', 'false'); $('scrim').hidden = false; $('menuBtn').setAttribute('aria-expanded', 'true'); }
  function closeDrawer() { $('drawer').classList.remove('open'); $('drawer').setAttribute('aria-hidden', 'true'); $('scrim').hidden = true; $('menuBtn').setAttribute('aria-expanded', 'false'); }
  $('menuBtn').addEventListener('click', openDrawer);
  $('scrim').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDrawer(); });
  $('addBtn').addEventListener('click', function () {
    var f = $('addDmForm'); f.hidden = !f.hidden; $('dmError').hidden = true;
    if (!f.hidden) $('dmName').focus();
  });
  (function () { // свайп от левого края открывает список
    var x0 = null, y0 = 0;
    document.addEventListener('touchstart', function (e) { var t = e.touches[0]; x0 = t.clientX < 28 ? t.clientX : null; y0 = t.clientY; }, { passive: true });
    document.addEventListener('touchmove', function (e) { if (x0 === null) return; var t = e.touches[0]; if (t.clientX - x0 > 50 && Math.abs(t.clientY - y0) < 40) { x0 = null; if (me) openDrawer(); } }, { passive: true });
  })();
  function renderTabs() {
    var nav = $('tabs'); nav.replaceChildren();
    CHANNELS.forEach(function (c) { nav.appendChild(tab({ t: 'ch', id: c.id }, c.name)); });
    dms.forEach(function (n) { nav.appendChild(tab({ t: 'dm', id: n }, '@' + n)); });
    $('curName').textContent = cur.t === 'dm' ? '@' + cur.id : (CHANNELS.filter(function (c) { return c.id === cur.id; })[0] || { name: '' }).name;
    var active = nav.querySelector('[aria-selected="true"]');
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function updatePlaceholder() {
    var lock = cur.t === 'dm' && isBlocked(cur.id);
    $('msg').placeholder = lock ? 'Вы заблокировали ' + cur.id : cur.t === 'dm' ? 'Сообщение для ' + cur.id : 'Сообщение';
    $('msg').disabled = lock; updateSend();
    var bar = $('dmbar'); bar.hidden = cur.t !== 'dm';
    if (cur.t === 'dm') {
      $('dmbarName').textContent = '@' + cur.id;
      var b = $('blockBtn'); b.textContent = lock ? 'Разблокировать' : 'Заблокировать'; b.className = 'dmbtn' + (lock ? ' on' : ''); armed = false;
    }
  }
  var armed = false, armTimer = null;
  $('blockBtn').addEventListener('click', function () {
    var n = cur.id, lock = isBlocked(n);
    if (!lock && !armed) { armed = true; $('blockBtn').textContent = 'Точно заблокировать?'; clearTimeout(armTimer); armTimer = setTimeout(updatePlaceholder, 4000); return; }
    api('POST', lock ? '/api/unblock' : '/api/block', { name: n }).then(function (r) {
      if (!r.ok) return;
      blocked = blocked.filter(function (x) { return x !== n.toLowerCase(); });
      if (!lock) blocked.push(n.toLowerCase());
      updatePlaceholder(); loadMessages();
    });
  });
  function select(c) {
    if (keyOf(c) === keyOf(cur) && msgs.length) return;
    cur = c; unread[keyOf(c)] = 0; msgs = []; seen = {}; stickNext = true; fresh = {};
    $('list').classList.add('swapping');
    store('kv.cur', JSON.stringify(c));
    $('addDmForm').hidden = true;
    renderTabs(); updatePlaceholder(); loadMessages();
  }
  $('addDmForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('dmName').value.trim();
    if (!name) return;
    var btn = $('dmGo'); btn.disabled = true; $('dmError').hidden = true;
    api('POST', '/api/dms', { name: name }).then(function (r) {
      btn.disabled = false;
      if (!r.ok) { $('dmError').textContent = (r.data && r.data.error) || 'Не получилось.'; $('dmError').hidden = false; return; }
      var n = r.data.name;
      if (dms.indexOf(n) < 0) dms.push(n);
      $('dmName').value = '';
      select({ t: 'dm', id: n });
    });
  });

  // ---------- сообщения ----------
  var fresh = {}, forceStick = false;
  function loadMessages() {
    var k = keyOf(cur);
    var url = cur.t === 'ch' ? '/api/messages?ch=' + cur.id : '/api/messages?with=' + encodeURIComponent(cur.id);
    api('GET', url).then(function (r) {
      if (r.status === 401) return leaveChat();
      if (k === keyOf(cur)) $('list').classList.remove('swapping');
      if (!r.ok || k !== keyOf(cur)) return;
      msgs = r.data.messages.filter(vis); seen = {};
      msgs.forEach(function (m) { seen[m.id] = true; });
      stickNext = true; render();
      var l = $('list'); l.classList.remove('enter'); void l.offsetWidth; l.classList.add('enter');
    });
  }
  function addMessage(m) {
    if (!vis(m)) return;
    var k = msgKey(m);
    if (k.indexOf('dm:') === 0) {
      var peer = k.slice(3);
      if (dms.indexOf(peer) < 0) { dms.push(peer); renderTabs(); }
    }
    if (k !== keyOf(cur)) {
      if (m.user !== me) { unread[k] = (unread[k] || 0) + 1; renderTabs(); }
      return;
    }
    if (seen[m.id]) return;
    seen[m.id] = true; fresh[m.id] = true; msgs.push(m); render();
  }
  function connect() {
    if (es) es.close();
    es = new EventSource('/api/stream');
    es.onopen = function () {
      setStatus('');
      if (hadOpen) {
        loadMessages();
        api('GET', '/api/me').then(function (r) {
          if (r.ok && (r.data.dms || []).length !== dms.length) { dms = r.data.dms; renderTabs(); }
        });
      }
      hadOpen = true;
    };
    es.addEventListener('message', function (e) { addMessage(JSON.parse(e.data)); });
    es.addEventListener('delete', function (e) {
      var d = JSON.parse(e.data);
      var n = msgs.length;
      msgs = msgs.filter(function (m) { return m.id !== d.id; });
      if (msgs.length !== n) render();
    });
    es.onerror = function () {
      setStatus('Нет связи. Переподключаюсь…', true);
      if (es && es.readyState === 2) api('GET', '/api/me').then(function (r) { if (r.status === 401) leaveChat(); });
    };
  }

  function sameDay(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
  function dayLabel(ts) {
    var d = new Date(ts), t = new Date(), y = new Date(); y.setDate(t.getDate() - 1);
    if (sameDay(d, t)) return 'Сегодня';
    if (sameDay(d, y)) return 'Вчера';
    var o = { day: 'numeric', month: 'long' };
    if (d.getFullYear() !== t.getFullYear()) o.year = 'numeric';
    return d.toLocaleDateString('ru-RU', o);
  }
  function timeLabel(ts) { return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); }

  function render() {
    var list = $('list');
    var instant = stickNext;
    var stick = stickNext || forceStick || (list.scrollHeight - list.scrollTop - list.clientHeight < 140);
    stickNext = false; forceStick = false;
    var nodes = [];
    if (!msgs.length) {
      var e = document.createElement('div'); e.className = 'empty';
      var b = document.createElement('b'); b.textContent = 'Здесь пока тихо';
      e.appendChild(b);
      e.appendChild(document.createTextNode(cur.t === 'dm' ? 'Напишите первое сообщение для ' + cur.id + '.' : 'Напишите первое сообщение в этом канале.'));
      nodes.push(e);
    }
    var prev = null, prevDay = '';
    msgs.forEach(function (m, idx) {
      var dk = new Date(m.ts).toDateString();
      if (dk !== prevDay) { var s = document.createElement('div'); s.className = 'day'; s.textContent = dayLabel(m.ts); nodes.push(s); }
      var mine = m.user === me;
      var grouped = prev && prev.user === m.user && dk === prevDay && (m.ts - prev.ts) < 5 * 60000;
      var nx = msgs[idx + 1];
      var isLast = !(nx && nx.user === m.user && new Date(nx.ts).toDateString() === dk && (nx.ts - m.ts) < 5 * 60000);
      var color = colorFor(m.user);
      var row = document.createElement('div');
      row.className = 'row' + (mine ? ' mine' : '') + (grouped ? '' : ' first') + (fresh[m.id] ? ' new' : '');
      if (!mine) {
        var av = document.createElement('div'); av.className = 'ava' + (isLast ? '' : ' gap');
        av.style.setProperty('--c', color);
        if (isLast) av.textContent = Array.from(m.user)[0].toUpperCase();
        row.appendChild(av);
      }
      var bub = document.createElement('div'); bub.className = 'bubble';
      if (!mine && !grouped && cur.t === 'ch') {
        var who = document.createElement('span'); who.className = 'who'; who.textContent = m.user;
        who.style.setProperty('--c', color);
        bub.appendChild(who);
      }
      var tx = document.createElement('div'); tx.className = 'txt'; tx.textContent = m.text; bub.appendChild(tx);
      var meta = document.createElement('div'); meta.className = 'meta';
      if (mine) {
        var del = document.createElement('button'); del.type = 'button'; del.className = 'del'; del.textContent = 'Удалить';
        del.addEventListener('click', function (ev) {
          ev.stopPropagation();
          row.classList.add('gone');
          api('DELETE', '/api/messages/' + encodeURIComponent(m.id)).then(function (r) {
            if (!r.ok) { row.classList.remove('gone'); setStatus((r.data && r.data.error) || 'Не удалось удалить.', true); }
          });
        });
        meta.appendChild(del);
        bub.addEventListener('click', function () { row.classList.toggle('sel'); });
      }
      var tm = document.createElement('span'); tm.textContent = timeLabel(m.ts); meta.appendChild(tm);
      bub.appendChild(meta); row.appendChild(bub); nodes.push(row);
      prev = m; prevDay = dk;
    });
    list.replaceChildren.apply(list, nodes);
    fresh = {};
    if (stick) { if (instant) list.scrollTop = list.scrollHeight; else list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' }); }
  }

  // ---------- эмодзи ----------
  function renderEmoji() {
    var cats = $('emojiCats'); cats.replaceChildren();
    EMOJI.forEach(function (c, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', i === emojiCat ? 'true' : 'false');
      b.textContent = c.icon;
      b.addEventListener('click', function () { emojiCat = i; renderEmoji(); $('emojiGrid').scrollTop = 0; });
      cats.appendChild(b);
    });
    var grid = $('emojiGrid'); grid.replaceChildren();
    EMOJI[emojiCat].list.split(' ').forEach(function (em) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = em;
      b.addEventListener('click', function () { insertEmoji(em); });
      grid.appendChild(b);
    });
  }
  function insertEmoji(em) {
    var ta = $('msg');
    var s = ta.selectionStart == null ? ta.value.length : ta.selectionStart;
    var en = ta.selectionEnd == null ? s : ta.selectionEnd;
    ta.value = ta.value.slice(0, s) + em + ta.value.slice(en);
    var p = s + em.length;
    try { ta.setSelectionRange(p, p); } catch (e) {}
    updateSend(); autosize();
  }
  function toggleEmoji(open) {
    var panel = $('emoji');
    var show = open === undefined ? panel.hidden : open;
    panel.hidden = !show;
    $('emojiBtn').setAttribute('aria-expanded', show ? 'true' : 'false');
    if (show) { renderEmoji(); $('msg').blur(); }
  }
  $('emojiBtn').addEventListener('click', function () { toggleEmoji(); });
  $('msg').addEventListener('focus', function () { toggleEmoji(false); });

  // ---------- отправка ----------
  function updateSend() { $('send').disabled = $('msg').disabled || !$('msg').value.trim(); }
  function autosize() { var ta = $('msg'); ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 140) + 'px'; }
  function send() {
    var ta = $('msg'), text = ta.value.trim();
    if (!text) return;
    var body = cur.t === 'ch' ? { ch: cur.id, text: text } : { to: cur.id, text: text };
    ta.value = ''; autosize(); updateSend(); forceStick = true;
    api('POST', '/api/messages', body).then(function (r) {
      if (r.ok) { addMessage(r.data.message); return; }
      if (r.status === 401) return leaveChat();
      ta.value = text; autosize(); updateSend();
      setStatus((r.data && r.data.error) || 'Сообщение не отправлено.', true);
      setTimeout(function () { setStatus(''); }, 5000);
    });
  }
  $('form').addEventListener('submit', function (e) { e.preventDefault(); send(); });
  $('msg').addEventListener('input', function () { autosize(); updateSend(); });
  $('msg').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); }
  });

  // ---------- старт ----------
  setMode('login');
  boot();
})();
