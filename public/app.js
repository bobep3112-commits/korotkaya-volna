(function () {
  'use strict';
  var CHANNELS = [
    { id: 'general', name: 'Общий' },
    { id: 'ideas', name: 'Идеи' },
    { id: 'offtop', name: 'Оффтоп' }
  ];
  var PALETTE = ['#FF8A3D', '#FFC24D', '#FF7A90', '#6CB8FF', '#5FD3A6', '#B7A1FF', '#B6E04F', '#E6D3B3'];
  // Стикеры: герой ВОВЕР в разных настроениях. Рисуются кодом, сервер хранит только имя.
  var plans = [], currency = '₽', premiumInfo = { until: 0, by: '', plan: '', auto: false }, openTickets = 0, pend = {}, pendTimer = null;
  var selId = '', REACTS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '👎', '🙏'];
  var role = 'user', premium = false, badgeOff = false, theme = 'cyan', donateUrl = '', ownerName = '';
  var badges = { admins: [], premium: [] };
  var THEMES = {
    cyan: ['Голубой', '#7FDBFF', '#CFF4FF', '#5B8794', '#0E7490'], orange: ['Оранжевый', '#FF8A3D', '#FFE0C9', '#9A6B4F', '#C2410C'],
    red: ['Красный', '#FF6B6B', '#FFD6D6', '#9A6262', '#B91C1C'], blue: ['Синий', '#6FA8FF', '#D6E6FF', '#5F7699', '#1D4ED8'],
    green: ['Зелёный', '#5FD3A6', '#D3F5E8', '#5B8A79', '#0F766E'], purple: ['Фиолетовый', '#B7A1FF', '#E6DEFF', '#7A6E9A', '#6D28D9'],
    pink: ['Розовый', '#FF8FB1', '#FFDCE8', '#9A6678', '#BE185D'], yellow: ['Жёлтый', '#FFD36B', '#FFF0C7', '#8F7B44', '#A16207'],
    white: ['Белый', '#F4F4F2', '#F4F4F2', '#6E6E69', '#52525B']
  };
  function applyTheme(id) {
    var t = THEMES[id] || THEMES.cyan, r = document.documentElement.style;
    r.setProperty('--accent', t[1]); r.setProperty('--own', t[2]); r.setProperty('--own-meta', t[3]); r.setProperty('--own-del', t[4]); r.setProperty('--logo', t[2]);
  }
  function has(list, n) { n = String(n).toLowerCase(); return list.some(function (x) { return x.toLowerCase() === n; }); }
  function decorate(n) { return n + (has(badges.admins, n) ? ' ★' : '') + (has(badges.premium, n) ? ' 🌑' : ''); }
  function setMeChip() { if (me) $('meName').textContent = decorate(me); }
  function loadBadges() {
    api('GET', '/api/badges').then(function (r) { if (r.ok) { badges = r.data; setMeChip(); if (me) render(); } });
  }
  function readMe(d) {
    plans = d.plans || []; currency = d.currency || '₽'; premiumInfo = d.premiumInfo || premiumInfo; openTickets = d.openTickets || 0;
    $('bellBadge').hidden = !openTickets; $('bellBadge').textContent = openTickets > 9 ? '9+' : openTickets;
    role = d.role || 'user'; premium = !!d.premium; badgeOff = !!d.badgeOff; theme = d.theme || 'cyan'; donateUrl = d.donate || ''; ownerName = d.ownerName || '';
    applyTheme(theme);
  }
  function refreshMe() { api('GET', '/api/me').then(function (r) { if (r.ok) { var was = premium; readMe(r.data); if (!was && premium && role === 'user') flash('Вам выдан премиум' + (premiumInfo.by ? ' (выдал ' + premiumInfo.by + ')' : '') + '!', false, 6000); } else if (r.status === 401 || r.status === 403) leaveChat(); }); }
  var STK = (function () {
    var BODY = 'M3 17.5C4.5 17.5 5.2 12.8 7.6 12.8S10.2 20.8 12 20.8 14 12.8 16.4 12.8 19.5 17.5 21 17.5';
    var UP = 'M3 8.2C4.5 8.2 5.2 12.8 7.6 12.8S10.2 20.8 12 20.8 14 12.8 16.4 12.8 19.5 8.2 21 8.2';
    var D = '#0A0A0A';
    var eyes = '<ellipse cx="10.6" cy="4.8" rx=".8" ry="1.2" fill="' + D + '"/><ellipse cx="13.4" cy="4.8" rx=".8" ry="1.2" fill="' + D + '"/>';
    var smile = '<path d="M10.4 6.5q1.6 1.4 3.2 0" fill="none" stroke="' + D + '" stroke-width=".6" stroke-linecap="round"/>';
    function mk(c, body, face, extra) {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="4" fill="' + c + '"/>' + face +
        '<path d="' + body + '" fill="none" stroke="' + c + '" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>' + (extra || '') + '</svg>';
    }
    var line = function (d) { return '<path d="' + d + '" fill="none" stroke="' + D + '" stroke-width=".7" stroke-linecap="round" stroke-linejoin="round"/>'; };
    var heart = function (x, y, s, c) { return '<path transform="translate(' + x + ' ' + y + ') scale(' + s + ')" d="M0 .9C-1.4-.6-1.4-1.9 0-1.9c.5 0 .9.3 1 .7.1-.4.5-.7 1-.7 1.4 0 1.4 1.3 0 2.8z" fill="' + c + '"/>'; };
    return {
      hi: mk('#CFF4FF', UP, eyes + smile),
      love: mk('#FF8FB1', BODY, heart(10.6, 5, 1.1, '#E5484D') + heart(13.4, 5, 1.1, '#E5484D') + smile, heart(19, 3, 1.4, '#FF6B8A')),
      laugh: mk('#FFD36B', UP, line('M9.7 5.2q.9-1.2 1.8 0M12.5 5.2q.9-1.2 1.8 0') + '<path d="M10.2 6.4q1.8 2 3.6 0z" fill="' + D + '"/>'),
      cool: mk('#7FDBFF', BODY, '<rect x="8.6" y="3.7" width="3" height="1.9" rx=".7" fill="' + D + '"/><rect x="12.4" y="3.7" width="3" height="1.9" rx=".7" fill="' + D + '"/><path d="M11.6 4.4h.8" stroke="' + D + '" stroke-width=".5"/>' + smile),
      wow: mk('#B7A1FF', UP, '<circle cx="10.6" cy="4.6" r="1" fill="' + D + '"/><circle cx="13.4" cy="4.6" r="1" fill="' + D + '"/><ellipse cx="12" cy="6.6" rx=".7" ry=".9" fill="' + D + '"/>', '<path d="M18.5 1.5l.4 1.2M20 2.5l-.9.9M21 4h-1.2" stroke="#B7A1FF" stroke-width=".6" stroke-linecap="round"/>'),
      sleep: mk('#9FB3C8', BODY, line('M9.8 5q.8.7 1.6 0M12.6 5q.8.7 1.6 0') + '<circle cx="12" cy="6.6" r=".5" fill="' + D + '"/>', '<text x="17" y="4" font-size="3.4" font-weight="700" fill="#9FB3C8" font-family="sans-serif">Zz</text>'),
      sad: mk('#8FB8FF', BODY, eyes + line('M10.4 7.2q1.6-1.3 3.2 0'), '<path d="M10 6.2q-.4 1 0 1.6" fill="none" stroke="#7FDBFF" stroke-width=".6" stroke-linecap="round"/>'),
      angry: mk('#FF7A6B', BODY, eyes + line('M9.4 3.2l2.2 1M14.6 3.2l-2.2 1') + line('M10.4 7q1.6-1.2 3.2 0')),
      cheer: mk('#5FD3A6', UP, eyes + smile, '<path d="M2 3l.6 1.6M4 1.6l-.2 1.6M22 3l-.6 1.6M20 1.6l.2 1.6" stroke="#FFD36B" stroke-width=".7" stroke-linecap="round"/>'),
      ok: mk('#CFF4FF', BODY, eyes + smile, '<path d="M17.6 14.2l1.4 1.4 2.6-3" fill="none" stroke="#5FD3A6" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>'),
      think: mk('#FFC24D', BODY, eyes + line('M10.8 6.8h2.4'), '<circle cx="17.2" cy="2.6" r=".5" fill="#FFC24D"/><circle cx="18.6" cy="1.6" r=".8" fill="#FFC24D"/><text x="19.6" y="2.6" font-size="3" fill="#FFC24D" font-family="sans-serif" font-weight="700">?</text>'),
      bye: mk('#A0E7E5', 'M3 17.5C4.5 17.5 5.2 12.8 7.6 12.8S10.2 20.8 12 20.8 14 12.8 16.4 12.8 19.5 8.2 21 8.2', eyes + smile, '<path d="M21.6 4.4l.6 1M23 6.2h-1" stroke="#A0E7E5" stroke-width=".6" stroke-linecap="round"/>'),
      cry: mk('#8FB8FF', BODY, line('M9.7 4.8q.9-.9 1.8 0M12.5 4.8q.9-.9 1.8 0') + line('M10.4 7.3q1.6-1.4 3.2 0'), '<path d="M10.2 5.4v2M13.8 5.4v2" stroke="#7FDBFF" stroke-width=".7" stroke-linecap="round"/>'),
      shy: mk('#FFB5C2', BODY, line('M9.8 4.7q.8.8 1.6 0M12.6 4.7q.8.8 1.6 0') + '<circle cx="9.4" cy="6" r=".8" fill="#FF6B8A" opacity=".7"/><circle cx="14.6" cy="6" r=".8" fill="#FF6B8A" opacity=".7"/>' + line('M11.2 6.8q.8.5 1.6 0')),
      gift: mk('#FFC24D', UP, eyes + smile, '<rect x=".8" y="1" width="4.6" height="3.8" rx=".5" fill="#E5484D"/><path d="M3.1 1v3.8M.8 2.9h4.6" stroke="#FFD36B" stroke-width=".6"/>'),
      party: mk('#FF8A3D', UP, eyes + smile, '<path d="M9.6 2.2L12 .2l2.4 2z" fill="#FFD36B"/><circle cx="12" cy=".2" r=".5" fill="#E5484D"/>')
    };
  })();
  var STK_IDS = Object.keys(STK);
  var STK_IMG = { 'img-vas': '/stickers/vas.png' };
  var BIG_EMOJI = /^(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D|\p{Emoji_Modifier})*\s*){1,3}$/u;
  var EMOJI = [
    { icon: '⭐', stickers: true },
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
    $('pw2wrap').hidden = m === 'login'; $('password2').value = '';
    $('password').autocomplete = m === 'login' ? 'current-password' : 'new-password';
    $('authError').hidden = true;
  }
  $('tabLogin').addEventListener('click', function () { setMode('login'); });
  $('tabRegister').addEventListener('click', function () { setMode('register'); });
  $('eye').addEventListener('click', function () {
    var show = $('password').type === 'password';
    $('password').type = show ? 'text' : 'password'; $('password2').type = show ? 'text' : 'password';
    this.setAttribute('aria-pressed', show ? 'true' : 'false'); this.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
  });
  $('authForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (mode === 'register' && $('password').value !== $('password2').value) {
      $('authError').textContent = 'Пароли не совпадают. Проверьте оба поля.'; $('authError').hidden = false; return;
    }
    var btn = $('authSubmit'); btn.disabled = true; $('authError').hidden = true;
    api('POST', mode === 'login' ? '/api/login' : '/api/register',
      { username: $('username').value, password: $('password').value }).then(function (r) {
      btn.disabled = false;
      if (!r.ok) { $('authError').textContent = (r.data && r.data.error) || 'Не получилось. Попробуйте ещё раз.'; $('authError').hidden = false; return; }
      $('password').value = ''; $('password2').value = ''; offerAfterLogin = true;
      boot();
    });
  });
  // ---------- настройки, пожертвования, управление ----------
  function fmtDate(ts) { return new Date(ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }); }
  function fmtDT(ts) { return new Date(ts).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  function planName(id) { var p = plans.filter(function (x) { return x.id === id; })[0]; return p ? p.name : ''; }
  function premiumLine() {
    if (premiumInfo.auto) return 'Включён автоматически (права администратора)';
    if (!premium) return 'Нет';
    var by = premiumInfo.by ? ' · выдал ' + premiumInfo.by : '', pl = planName(premiumInfo.plan) ? ' · тариф «' + planName(premiumInfo.plan) + '»' : '';
    if (premiumInfo.until === -1) return 'Навсегда' + pl + by;
    return 'до ' + fmtDate(premiumInfo.until) + ' (осталось ' + Math.max(Math.ceil((premiumInfo.until - Date.now()) / 86400000), 0) + ' дн.)' + pl + by;
  }
  function openDonate(planId) {
    openSheet('Премиум');
    var L = $('sheetList'), A = $('sheetActions');
    L.appendChild(mk('p', 'hint', 'Премиум открывает цвета оформления (красный, синий, зелёный и другие) и значок 🌑 после ника. Он действует выбранный срок.'));
    if (premium) L.appendChild(mk('p', 'hint ok', 'Сейчас: ' + premiumLine()));
    if (!planId) {
      plans.forEach(function (p) {
        var b = mk('button', 'plan'); b.type = 'button';
        b.append(mk('span', 'pn', p.name), mk('span', 'pp', p.price ? p.price + ' ' + currency : (p.days ? p.days + ' дн.' : '')));
        b.addEventListener('click', function () { openDonate(p.id); });
        L.appendChild(b);
      });
      A.appendChild(btn('Закрыть', 'ghost', closeSheet));
      return;
    }
    var p = plans.filter(function (x) { return x.id === planId; })[0] || { name: planId, price: '' };
    L.appendChild(mk('div', 'set-h', 'Тариф: ' + p.name + (p.price ? ' · ' + p.price + ' ' + currency : '')));
    if (donateUrl) {
      var link = mk('a', 'primary linkbtn', '1. Оплатить'); link.href = donateUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
      A.appendChild(link);
    } else L.appendChild(mk('p', 'hint', 'Ссылка для оплаты пока не настроена владельцем.' + (role === 'owner' ? ' Задайте переменную DONATE_URL на сервере.' : '')));
    var note = document.createElement('input'); note.placeholder = 'Время и сумма платежа (по желанию)'; note.maxLength = 200;
    var out = mk('p', 'hint', '');
    L.append(mk('p', 'hint', donateUrl ? '2. После оплаты нажмите «Я оплатил(а)». Заявка уйдёт администратору, он проверит платёж и выдаст премиум.' : 'Когда оплатите, нажмите «Я оплатил(а)».'), note, out);
    A.append(
      btn('Я оплатил(а)', donateUrl ? 'ghost' : 'primary', function () {
        api('POST', '/api/tickets', { type: 'premium', plan: planId, text: note.value }).then(function (r) {
          if (r.ok) { closeSheet(); flash('Заявка отправлена. Администратор проверит платёж.', false, 6000); } else out.textContent = (r.data && r.data.error) || 'Не получилось отправить.';
        });
      }),
      btn('Назад', 'ghost', function () { openDonate(); }));
  }
  var TK_STATUS = { open: 'Ждёт ответа', done: 'Решено', granted: 'Премиум выдан', rejected: 'Отклонено' };
  function openSupport() {
    var admin = role !== 'user';
    openSheet(admin ? 'Заявки' : 'Поддержка', admin ? '' : 'Опишите проблему, жалобу или вопрос. Ответит администратор.');
    var L = $('sheetList'), A = $('sheetActions');
    if (!admin) {
      var ta = document.createElement('textarea'); ta.placeholder = 'Что случилось?'; ta.maxLength = 500; ta.rows = 3;
      var out = mk('p', 'hint', '');
      L.append(ta, out);
      A.append(btn('Отправить', 'primary', function () {
        api('POST', '/api/tickets', { type: 'support', text: ta.value }).then(function (r) {
          if (r.ok) { ta.value = ''; out.textContent = 'Отправлено. Ответ появится в списке ниже.'; openSupport(); } else out.textContent = (r.data && r.data.error) || 'Не получилось.';
        });
      }), btn('Закрыть', 'ghost', closeSheet));
    } else A.appendChild(btn('Закрыть', 'ghost', closeSheet));
    var box = mk('div', 'tks'); L.appendChild(box);
    api('GET', '/api/tickets').then(function (r) {
      if (!r.ok) return;
      var ts = r.data.tickets || [];
      if (!ts.length) box.appendChild(mk('p', 'hint', admin ? 'Заявок нет.' : 'У вас пока нет заявок.'));
      ts.forEach(function (t) {
        var c = mk('div', 'tk' + (t.status === 'open' ? ' open' : ''));
        var kind = t.type === 'premium' ? 'Премиум «' + (t.planName || t.plan) + '»' : 'Поддержка';
        c.appendChild(mk('div', 'tk-h', (admin ? '@' + t.user + ' · ' : '') + kind + ' · ' + fmtDT(t.ts)));
        if (t.text) c.appendChild(mk('div', 'tk-t', t.text));
        if (t.status !== 'open') c.appendChild(mk('div', 'tk-s ' + t.status, TK_STATUS[t.status] + (t.by && admin ? ' · ' + t.by : '')));
        else if (admin) {
          var row = mk('div', 'tk-a');
          var go = function (action) { api('POST', '/api/tickets/' + t.id + '/resolve', { action: action }).then(function (r2) { if (r2.ok) { refreshMe(); openSupport(); } else flash((r2.data && r2.data.error) || 'Не получилось.', true, 4000); }); };
          if (t.type === 'premium') row.appendChild(btn('Выдать «' + (t.planName || t.plan) + '»', 'primary sm', function () { go('grant'); }));
          else row.appendChild(btn('Решено', 'primary sm', function () { go('done'); }));
          row.appendChild(btn('Отклонить', 'ghost sm', function () { go('reject'); }));
          c.appendChild(row);
        } else c.appendChild(mk('div', 'tk-s open', TK_STATUS.open));
        box.appendChild(c);
      });
    });
  }
  $('bellBtn').addEventListener('click', openSupport);
  function openSettings() {
    openSheet('Настройки');
    var L = $('sheetList');
    var r1 = mk('div', 'set-row'); r1.appendChild(mk('span', null, 'Значок 🌑 после ника'));
    if (premium) {
      r1.appendChild(btn(badgeOff ? 'Выключен' : 'Включён', 'ghost sm' + (badgeOff ? '' : ' on'), function () {
        api('POST', '/api/settings', { badgeOff: !badgeOff }).then(function (r) { if (r.ok) { badgeOff = !badgeOff; openSettings(); } });
      }));
    } else r1.appendChild(mk('span', 'muted', 'нужен премиум'));
    L.appendChild(r1);
    var pr = mk('div', 'set-row col'); pr.append(mk('span', null, 'Премиум'), mk('span', 'muted', premiumLine()));
    if (!premium) pr.appendChild(btn('Купить премиум', 'ghost sm', function () { openDonate(); }));
    L.appendChild(pr);
    L.appendChild(mk('div', 'set-h', 'Цвет оформления'));
    var sw = mk('div', 'swatches');
    Object.keys(THEMES).forEach(function (id) {
      var b = mk('button', 'sw' + (id === theme ? ' on' : '') + (id !== 'cyan' && !premium ? ' lock' : '')); b.type = 'button';
      b.setAttribute('aria-label', THEMES[id][0]); b.title = THEMES[id][0]; b.style.setProperty('--c', THEMES[id][1]);
      b.addEventListener('click', function () {
        if (id !== 'cyan' && !premium) return openDonate();
        api('POST', '/api/settings', { theme: id }).then(function (r) { if (r.ok) { theme = id; applyTheme(id); openSettings(); } else flash((r.data && r.data.error) || 'Не получилось.', true, 4000); });
      });
      sw.appendChild(b);
    });
    L.appendChild(sw);
    if (!premium) L.appendChild(mk('p', 'hint', 'Другие цвета открываются с премиумом. Он выдаётся после пожертвования.'));
    if (role !== 'user') {
      L.appendChild(mk('div', 'set-h', 'Управление'));
      var inp = document.createElement('input'); inp.placeholder = 'Ник пользователя'; inp.autocomplete = 'off'; inp.autocapitalize = 'none'; inp.spellcheck = false; inp.maxLength = 21;
      var out = mk('p', 'hint', ''); var grid = mk('div', 'adm-grid');
      function act(path, body, label) {
        var n = inp.value.trim().replace(/^@/, '');
        if (!n) { out.textContent = 'Введите ник.'; return; }
        body.name = n;
        api('POST', path, body).then(function (r) { out.textContent = r.ok ? 'Готово: ' + label + ' для ' + n + '.' : ((r.data && r.data.error) || 'Не получилось.'); });
      }
      var sel = document.createElement('select'); plans.forEach(function (p) { var o = document.createElement('option'); o.value = p.id; o.textContent = p.name; sel.appendChild(o); });
      var items = [['Выдать премиум', '/api/admin/grant', { what: 'premium', on: true }, true], ['Снять премиум', '/api/admin/grant', { what: 'premium', on: false }],
        ['Забанить', '/api/admin/ban', { on: true }], ['Разбанить', '/api/admin/ban', { on: false }]];
      if (role === 'owner') items.push(['Сделать админом', '/api/admin/grant', { what: 'admin', on: true }], ['Снять админа', '/api/admin/grant', { what: 'admin', on: false }]);
      items.forEach(function (it) { grid.appendChild(btn(it[0], 'ghost sm', function () { var body = Object.assign({}, it[2]); if (it[3]) body.plan = sel.value; act(it[1], body, it[0].toLowerCase()); })); });
      L.append(inp, sel, grid, out);
    }
    $('sheetActions').appendChild(btn('Закрыть', 'ghost', closeSheet));
  }
  $('setBtn').addEventListener('click', function () { closeDrawer(); openSettings(); });
  $('donBtn').addEventListener('click', function () { closeDrawer(); openDonate(); });
  if ([0, 11].indexOf(new Date().getMonth()) >= 0) document.documentElement.classList.add('ny');

  // ---------- установка как приложение ----------
  var installEv = null;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(function () {});
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEv = e; });
  window.addEventListener('appinstalled', function () { installEv = null; });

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
    if (installEv) $('sheetActions').appendChild(btn('Установить приложение', 'ghost', function () { var e = installEv; installEv = null; closeSheet(); e.prompt(); }));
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
    role = 'user'; premium = false; theme = 'cyan'; applyTheme('cyan');
    $('emoji').hidden = true; $('addDmForm').hidden = true;
    showAuth();
  }
  function boot() {
    api('GET', '/api/me').then(function (r) {
      if (!r.ok) return showAuth();
      readMe(r.data); me = r.data.user; dms = r.data.dms || []; blocked = (r.data.blocked || []).map(function (n) { return n.toLowerCase(); });
      var saved = null;
      try { saved = JSON.parse(store('kv.cur') || 'null'); } catch (e) {}
      if (saved && ((saved.t === 'ch' && CHANNELS.some(function (c) { return c.id === saved.id; })) || (saved.t === 'dm' && dms.indexOf(saved.id) >= 0))) cur = saved;
      $('auth').hidden = true; $('app').hidden = false;
      setMeChip(); $('meAva').textContent = Array.from(me)[0].toUpperCase(); $('meAva').style.setProperty('--c', 'var(--accent)'); loadBadges();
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
    $('msg').placeholder = lock ? 'Заблокирован' : 'Сообщение';
    $('msg').disabled = lock; $('fileBtn').disabled = lock; $('micBtn').disabled = lock; updateSend();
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
  document.addEventListener('visibilitychange', function () { if (!document.hidden && me) { loadMessages(true); loadBadges(); refreshMe(); } });
  function loadMessages(quiet) {
    var k = keyOf(cur);
    var url = cur.t === 'ch' ? '/api/messages?ch=' + cur.id : '/api/messages?with=' + encodeURIComponent(cur.id);
    api('GET', url).then(function (r) {
      if (r.status === 401) return leaveChat();
      if (k === keyOf(cur)) $('list').classList.remove('swapping');
      if (!r.ok || k !== keyOf(cur)) return;
      msgs = r.data.messages.filter(vis); seen = {};
      msgs.forEach(function (m) { seen[m.id] = true; });
      stickNext = true; render();
      if (!quiet) { var l = $('list'); l.classList.remove('enter'); void l.offsetWidth; l.classList.add('enter'); }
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
        loadMessages(true);
        api('GET', '/api/me').then(function (r) {
          if (r.ok && (r.data.dms || []).length !== dms.length) { dms = r.data.dms; renderTabs(); }
        });
      }
      hadOpen = true;
    };
    es.addEventListener('message', function (e) { addMessage(JSON.parse(e.data)); });
    es.addEventListener('profiles', function () { loadBadges(); refreshMe(); });
    es.addEventListener('tickets', function () { refreshMe(); });
    es.addEventListener('react', function (e) {
      var d = JSON.parse(e.data), m = msgs.filter(function (x) { return x.id === d.id; })[0];
      if (!m) return;
      if (Object.keys(d.reacts || {}).length) m.reacts = d.reacts; else delete m.reacts;
      render();
    });
    es.addEventListener('delete', function (e) {
      var d = JSON.parse(e.data); delete pend[d.id];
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

  function react(id, e) {
    var m = msgs.filter(function (x) { return x.id === id; })[0];
    if (m) {
      var r = JSON.parse(JSON.stringify(m.reacts || {})), had = has(r[e] || [], me);
      Object.keys(r).forEach(function (k) { r[k] = r[k].filter(function (n) { return n.toLowerCase() !== me.toLowerCase(); }); if (!r[k].length) delete r[k]; });
      if (!had) (r[e] = r[e] || []).push(me);
      if (Object.keys(r).length) m.reacts = r; else delete m.reacts;
      render();
    }
    api('POST', '/api/messages/' + encodeURIComponent(id) + '/react', { emoji: e }).then(function (r2) {
      if (!r2.ok) { flash((r2.data && r2.data.error) || 'Реакция не поставилась.', true, 4000); loadMessages(true); }
    });
  }
  function startDelete(id) {
    api('DELETE', '/api/messages/' + encodeURIComponent(id)).then(function (r) {
      if (!r.ok) return flash((r.data && r.data.error) || 'Не удалось удалить.', true, 4000);
      selId = ''; pend[id] = Date.now() + 10000; render();
    });
  }
  function undoDelete(id) {
    api('POST', '/api/messages/' + encodeURIComponent(id) + '/undo').then(function (r) {
      delete pend[id];
      if (!r.ok) { flash((r.data && r.data.error) || 'Не получилось отменить.', true, 4000); loadMessages(true); } else { var m = msgs.filter(function (x) { return x.id === id; })[0]; if (m) delete m.pending; render(); }
    });
  }
  function tickPend() {
    if (pendTimer) return;
    pendTimer = setInterval(function () {
      var ids = Object.keys(pend);
      if (!ids.length) { clearInterval(pendTimer); pendTimer = null; return; }
      var now = Date.now(), removed = false;
      ids.forEach(function (id) {
        var left = Math.ceil((pend[id] - now) / 1000);
        if (left <= 0) { delete pend[id]; msgs = msgs.filter(function (m) { return m.id !== id; }); removed = true; }
        else { var el = document.querySelector('[data-pend="' + id + '"]'); if (el) el.textContent = 'Сообщение будет удалено через ' + left + ' с'; }
      });
      if (removed) render();
    }, 250);
  }
  function fileNode(f) {
    var src = '/api/files/' + f.id;
    var w = document.createElement('div'); w.className = 'att ' + f.kind;
    var el;
    if (f.kind === 'image') {
      var link = document.createElement('a'); link.href = src; link.target = '_blank'; link.rel = 'noopener';
      el = document.createElement('img'); el.src = src; el.alt = ''; el.loading = 'lazy';
      if (f.w && f.h) { el.width = f.w; el.height = f.h; }
      link.appendChild(el); w.appendChild(link);
    } else if (f.kind === 'video') {
      el = document.createElement('video'); el.src = src; el.controls = true; el.preload = 'metadata'; el.playsInline = true; w.appendChild(el);
    } else {
      el = document.createElement('audio'); el.src = src; el.controls = true; el.preload = 'none'; w.appendChild(el);
    }
    el.addEventListener('error', function () { w.className = 'att gone'; w.textContent = 'Файл недоступен (сервер мог перезапуститься)'; });
    return w;
  }
  var pinned = false;
  $('list').addEventListener('load', function () { if (pinned) $('list').scrollTop = $('list').scrollHeight; }, true);
  $('list').addEventListener('loadedmetadata', function () { if (pinned) $('list').scrollTop = $('list').scrollHeight; }, true);
  $('list').addEventListener('scroll', function () { var l = $('list'); pinned = l.scrollHeight - l.scrollTop - l.clientHeight < 140; }, { passive: true });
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
      if (m.pending && !pend[m.id]) pend[m.id] = Math.min(m.pending, Date.now() + 10000);
      if (pend[m.id]) {
        var pr = document.createElement('div'); pr.className = 'row pending' + (m.user === me ? ' mine' : '');
        var pb = document.createElement('div'); pb.className = 'bubble pend';
        var ps = document.createElement('span'); ps.setAttribute('data-pend', m.id); ps.textContent = 'Сообщение будет удалено через ' + Math.max(Math.ceil((pend[m.id] - Date.now()) / 1000), 0) + ' с';
        var pu = document.createElement('button'); pu.type = 'button'; pu.className = 'undo'; pu.textContent = 'Отменить';
        pu.addEventListener('click', function () { undoDelete(m.id); });
        pb.append(ps, pu); pr.appendChild(pb); nodes.push(pr); prev = m; prevDay = dk;
        return;
      }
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
        var who = document.createElement('span'); who.className = 'who'; who.textContent = decorate(m.user);
        who.style.setProperty('--c', color);
        bub.appendChild(who);
      }
      if (m.stk && m.file) {
        bub.classList.add('stk'); var ms = document.createElement('div'); ms.className = 'sticker photo';
        var mi = document.createElement('img'); mi.src = '/api/files/' + m.file.id; mi.alt = '';
        if (m.file.w && m.file.h) { mi.width = m.file.w; mi.height = m.file.h; }
        mi.addEventListener('error', function () { ms.className = 'att gone'; ms.textContent = 'Стикер недоступен'; });
        ms.appendChild(mi); bub.appendChild(ms);
      } else if (m.sticker && STK_IMG[m.sticker]) {
        bub.classList.add('stk'); var is = document.createElement('div'); is.className = 'sticker photo';
        var ii = document.createElement('img'); ii.src = STK_IMG[m.sticker]; ii.alt = ''; is.appendChild(ii); bub.appendChild(is);
      } else if (m.sticker && STK[m.sticker]) { bub.classList.add('stk'); var sk = document.createElement('div'); sk.className = 'sticker'; sk.innerHTML = STK[m.sticker]; bub.appendChild(sk); }
      if (m.file && !m.stk) bub.appendChild(fileNode(m.file));
      if (m.text) { var tx = document.createElement('div'); tx.className = 'txt' + (!m.file && BIG_EMOJI.test(m.text) ? ' big' : ''); tx.textContent = m.text; bub.appendChild(tx); }
      var meta = document.createElement('div'); meta.className = 'meta';
      var rx = m.reacts || {}, rkeys = Object.keys(rx);
      if (rkeys.length) {
        var chips = document.createElement('div'); chips.className = 'rxs';
        rkeys.forEach(function (e) {
          var c = document.createElement('button'); c.type = 'button'; c.className = 'rx' + (has(rx[e], me) ? ' mine' : '');
          c.textContent = e + ' ' + rx[e].length; c.title = rx[e].join(', ');
          c.addEventListener('click', function (ev) { ev.stopPropagation(); react(m.id, e); });
          chips.appendChild(c);
        });
        bub.appendChild(chips);
      }
      if (mine || (role !== 'user' && cur.t === 'ch')) {
        var del = document.createElement('button'); del.type = 'button'; del.className = 'del'; del.textContent = 'Удалить';
        del.addEventListener('click', function (ev) { ev.stopPropagation(); startDelete(m.id); });
        meta.appendChild(del);
      }
      bub.addEventListener('click', function (ev) { if (ev.target.closest('a,audio,video,button,input')) return; selId = selId === m.id ? '' : m.id; row.classList.toggle('sel', selId === m.id); });
      var tm = document.createElement('span'); tm.textContent = timeLabel(m.ts); meta.appendChild(tm);
      bub.appendChild(meta);
      if (selId === m.id) row.classList.add('sel');
      var bar = document.createElement('div'); bar.className = 'rbar';
      REACTS.forEach(function (e) {
        var rb = document.createElement('button'); rb.type = 'button'; rb.textContent = e; rb.setAttribute('aria-label', 'Реакция ' + e);
        rb.addEventListener('click', function (ev) { ev.stopPropagation(); selId = ''; row.classList.remove('sel'); react(m.id, e); });
        bar.appendChild(rb);
      });
      bub.appendChild(bar); row.appendChild(bub); nodes.push(row);
      prev = m; prevDay = dk;
    });
    list.replaceChildren.apply(list, nodes);
    fresh = {}; pinned = stick;
    if (Object.keys(pend).length) tickPend();
    if (stick) { if (instant) list.scrollTop = list.scrollHeight; else list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' }); }
  }

  // ---------- эмодзи ----------
  var gridAnim = false;
  $('emojiGrid').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); } });
  function renderEmoji() {
    var cats = $('emojiCats');
    if (cats.children.length === EMOJI.length) {
      Array.prototype.forEach.call(cats.children, function (b, i) { b.setAttribute('aria-selected', i === emojiCat ? 'true' : 'false'); });
    } else EMOJI.forEach(function (c, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', i === emojiCat ? 'true' : 'false');
      b.textContent = c.icon;
      b.addEventListener('click', function () { emojiCat = i; gridAnim = true; renderEmoji(); $('emojiGrid').scrollTop = 0; });
      cats.appendChild(b);
    });
    var grid = $('emojiGrid'); grid.replaceChildren();
    grid.className = 'emoji-grid' + (EMOJI[emojiCat].stickers ? ' stk' : '') + (gridAnim ? ' enter' : ''); gridAnim = false;
    if (EMOJI[emojiCat].stickers) {
      var add = document.createElement('button'); add.type = 'button'; add.className = 'stk-add'; add.setAttribute('aria-label', 'Сделать стикер из фото');
      add.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>Свой</span>';
      add.addEventListener('click', function () { $('stkIn').click(); });
      grid.appendChild(add);
      if (myStk === null) loadMyStk();
      (myStk || []).forEach(function (s) {
        var cell = document.createElement('div'); cell.className = 'stk-cell';
        var b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'Мой стикер');
        var im = document.createElement('img'); im.src = '/api/files/' + s.id; im.alt = ''; im.loading = 'lazy'; b.appendChild(im);
        b.addEventListener('click', function () { sendSticker(null, s.id); });
        var x = document.createElement('button'); x.type = 'button'; x.className = 'stk-x'; x.textContent = '×'; x.setAttribute('aria-label', 'Удалить стикер');
        var armed = false;
        x.addEventListener('click', function () {
          if (!armed) { armed = true; x.textContent = 'Удалить?'; x.classList.add('on'); setTimeout(function () { armed = false; x.textContent = '×'; x.classList.remove('on'); }, 3000); return; }
          api('DELETE', '/api/stickers/' + s.id).then(function (r) { if (r.ok) { myStk = myStk.filter(function (q) { return q.id !== s.id; }); renderEmoji(); } });
        });
        cell.append(b, x); grid.appendChild(cell);
      });
      Object.keys(STK_IMG).forEach(function (id) {
        var b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'Стикер'); var im = document.createElement('img'); im.src = STK_IMG[id]; im.alt = ''; b.appendChild(im);
        b.addEventListener('click', function () { sendSticker(id); });
        grid.appendChild(b);
      });
      STK_IDS.forEach(function (id) {
        var b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'Стикер ' + id); b.innerHTML = STK[id];
        b.addEventListener('click', function () { sendSticker(id); });
        grid.appendChild(b);
      });
      return;
    }
    EMOJI[emojiCat].list.split(' ').forEach(function (em) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = em;
      b.addEventListener('click', function () { insertEmoji(em); });
      grid.appendChild(b);
    });
  }
  var myStk = null;
  function loadMyStk() {
    myStk = [];
    api('GET', '/api/stickers').then(function (r) { if (r.ok) { myStk = r.data.stickers || []; if (!$('emoji').hidden && EMOJI[emojiCat].stickers) renderEmoji(); } else myStk = null; });
  }
  $('stkIn').addEventListener('change', function () {
    var file = this.files && this.files[0]; this.value = '';
    if (!file || !window.createImageBitmap) return;
    flash('Делаю стикер…');
    createImageBitmap(file).then(function (bm) {
      var pad = 8, max = 480, sc = Math.min(1, max / Math.max(bm.width, bm.height));
      var iw = Math.round(bm.width * sc), ih = Math.round(bm.height * sc), W = iw + pad * 2, H = ih + pad * 2;
      var c = document.createElement('canvas'); c.width = W; c.height = H; var g = c.getContext('2d');
      function rr(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
      var rad = Math.min(iw, ih) * 0.14;
      g.fillStyle = '#fff'; rr(0, 0, W, H, rad + pad); g.fill();
      g.save(); rr(pad, pad, iw, ih, rad); g.clip(); g.drawImage(bm, pad, pad, iw, ih); g.restore();
      c.toBlob(function (blob) {
        if (!blob) return flash('Не получилось сделать стикер.', true, 4000);
        upload2(blob, W, H);
      }, 'image/webp', 0.85);
    }).catch(function () { flash('Не получилось открыть картинку.', true, 4000); });
  });
  function upload2(blob, w, h) {
    fetch('/api/stickers?w=' + w + '&h=' + h, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': blob.type || 'image/webp' }, body: blob })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; }); })
      .catch(function () { return { ok: false, data: { error: 'Нет связи с сервером.' } }; })
      .then(function (r) {
        if (!r.ok) return flash((r.data && r.data.error) || 'Стикер не сохранён.', true, 5000);
        flash('Стикер сохранён', false, 2000);
        myStk = (myStk || []).concat([{ id: r.data.id, w: w, h: h }]);
        if (!$('emoji').hidden) renderEmoji();
      });
  }
  function sendSticker(id, mine) {
    var body = cur.t === 'ch' ? { ch: cur.id } : { to: cur.id };
    if (mine) body.my = mine; else body.sticker = id;
    forceStick = true;
    toggleEmoji(false);
    api('POST', '/api/messages', body).then(function (r) {
      if (r.ok) return addMessage(r.data.message);
      if (r.status === 401) return leaveChat();
      flash((r.data && r.data.error) || 'Стикер не отправлен.', true, 5000);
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
  function updateSend() { var has = !!$('msg').value.trim(); $('send').disabled = $('msg').disabled || !has; $('send').hidden = !has; $('micBtn').hidden = has; }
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
  // ---------- фото, видео, аудио, голосовые ----------
  var LIMITS = { image: 8, audio: 15, video: 30 };
  var EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', '3gp': 'video/3gpp', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac' };
  function mimeOf(file) {
    var t = (file.type || '').toLowerCase();
    if (t === 'audio/x-m4a') t = 'audio/mp4'; if (t === 'audio/x-wav') t = 'audio/wav';
    if (t) return t;
    return EXT[(file.name.split('.').pop() || '').toLowerCase()] || '';
  }
  function flash(text, isErr, ms) { setStatus(text, isErr); if (ms) setTimeout(function () { setStatus(''); }, ms); }
  function upload(blob, mime, name, dims) {
    return fetch('/api/upload' + (dims ? '?w=' + dims.w + '&h=' + dims.h : ''), {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': mime, 'X-Name': encodeURIComponent(name || 'file') }, body: blob
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); })
      .catch(function () { return { ok: false, status: 0, data: { error: 'Нет связи с сервером.' } }; });
  }
  function postFile(blob, mime, name, dims) {
    var caption = $('msg').value.trim();
    flash('Отправляю файл…');
    return upload(blob, mime, name, dims).then(function (r) {
      if (r.status === 401) return leaveChat();
      if (!r.ok) return flash((r.data && r.data.error) || 'Не удалось загрузить файл.', true, 6000);
      var body = cur.t === 'ch' ? { ch: cur.id } : { to: cur.id };
      body.text = caption; body.file = r.data.id;
      return api('POST', '/api/messages', body).then(function (r2) {
        if (!r2.ok) return flash((r2.data && r2.data.error) || 'Сообщение не отправлено.', true, 6000);
        flash(''); $('msg').value = ''; autosize(); updateSend(); forceStick = true; addMessage(r2.data.message);
      });
    });
  }
  function prepImage(file) {
    return new Promise(function (resolve) {
      if (file.type === 'image/gif' || !window.createImageBitmap) return resolve({ blob: file, mime: mimeOf(file) });
      createImageBitmap(file).then(function (bm) {
        var s = Math.min(1, 1600 / Math.max(bm.width, bm.height));
        var w = Math.round(bm.width * s), h = Math.round(bm.height * s);
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(bm, 0, 0, w, h);
        c.toBlob(function (b) { resolve(b ? { blob: b, mime: 'image/jpeg', dims: { w: w, h: h } } : { blob: file, mime: mimeOf(file) }); }, 'image/jpeg', 0.82);
      }).catch(function () { resolve({ blob: file, mime: mimeOf(file) }); });
    });
  }
  $('fileBtn').addEventListener('click', function () {
    if (rec) { rec.cancel = true; return stopRec(); }
    $('fileIn').click();
  });
  $('fileIn').addEventListener('change', function () {
    var file = this.files && this.files[0]; this.value = '';
    if (!file) return;
    var mime = mimeOf(file), kind = mime.split('/')[0];
    if (!LIMITS[kind]) return flash('Можно отправлять только фото, видео и аудио.', true, 5000);
    if (file.size > LIMITS[kind] * 1048576 && kind !== 'image') return flash('Файл слишком большой, максимум ' + LIMITS[kind] + ' МБ.', true, 5000);
    if (kind === 'image') prepImage(file).then(function (p) { postFile(p.blob, p.mime, file.name, p.dims); });
    else postFile(file, mime, file.name);
  });
  var rec = null;
  function fmtT(ms) { var s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function recUi() {
    $('micBtn').classList.toggle('rec', !!rec);
    $('msg').disabled = !!rec || (cur.t === 'dm' && isBlocked(cur.id));
    if (rec) flash('● Запись ' + fmtT(Date.now() - rec.t0) + '. Микрофон: отправить, скрепка: отмена');
    else if ($('status').textContent.indexOf('● Запись') === 0) flash('');
  }
  function stopRec() { if (rec && rec.mr.state !== 'inactive') rec.mr.stop(); }
  $('micBtn').addEventListener('click', function () {
    if (rec) return stopRec();
    if (!navigator.mediaDevices || !window.MediaRecorder) return flash('Запись звука не поддерживается в этом браузере.', true, 5000);
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].filter(function (t) { return MediaRecorder.isTypeSupported(t); })[0];
      var mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined), chunks = [];
      var r = rec = { mr: mr, t0: Date.now(), cancel: false, timer: null };
      mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      mr.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); }); clearInterval(r.timer);
        var long = Date.now() - r.t0; rec = null; recUi();
        if (r.cancel || !chunks.length || long < 600) return;
        var mime = (mr.mimeType || type || 'audio/webm').split(';')[0];
        var ext = mime.indexOf('mp4') > 0 ? 'm4a' : mime.indexOf('ogg') > 0 ? 'ogg' : 'webm';
        postFile(new Blob(chunks, { type: mime }), mime, 'voice.' + ext);
      };
      mr.start(); r.timer = setInterval(function () { if (Date.now() - r.t0 > 300000) stopRec(); else recUi(); }, 500); recUi();
    }).catch(function () { flash('Нет доступа к микрофону. Разреши его в настройках браузера.', true, 6000); });
  });
  $('form').addEventListener('submit', function (e) { e.preventDefault(); send(); });
  $('msg').addEventListener('input', function () { autosize(); updateSend(); });
  $('msg').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); }
  });

  // ---------- старт ----------
  setMode('login');
  boot();
})();
