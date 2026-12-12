(function () {
  'use strict';

  // ===== 儲存 =====
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  var K_TOKEN = 'lv_token', K_DATA = 'lv_data';

  var S = {
    token: store.get(K_TOKEN) || '',
    data: parseJSON(store.get(K_DATA)),
    tab: 'grid',
    ym: '',
    major: '',          // 管理者篩選大分類（空白 = 全部）
    month: null,        // getMonth 結果
    view: '',           // 'table' 或 'cal'（空白 = 依螢幕寬度）
    logYm: '',
    logs: null
  };

  var $app = document.getElementById('app');
  var $who = document.getElementById('who');
  var $modal = document.getElementById('modal');
  var $mbody = document.getElementById('modalBody');

  var WK = ['日', '一', '二', '三', '四', '五', '六'];
  var LABEL = { '全': '整天', '上': 'AM', '下': 'PM', '特': '特休' };

  // ===== 共用 =====
  function parseJSON(s) { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(msg, err) {
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.className = 'toast' + (err ? ' err' : '');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.className = 'toast hidden'; }, err ? 4500 : 2200);
  }
  function busy(on, text) {
    if (on) { clearTimeout(toast._t); document.getElementById('toast').className = 'toast hidden'; }
    document.getElementById('busy').className = on ? 'busy' : 'busy hidden';
    document.getElementById('busyText').textContent = on && text ? text : '';
  }

  function api(action, payload, quiet, text) {
    if (!window.CONFIG || !window.CONFIG.API_URL) { toast('尚未設定系統網址（config.js）', true); return Promise.reject({}); }
    var body = Object.assign({ action: action, token: S.token }, payload || {});
    if (!quiet) busy(true, text);
    return fetch(window.CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, error: '連線失敗，請確認網路後再試', net: true }; })
      .then(function (res) {
        if (!quiet) busy(false);
        if (!res.ok) {
          if (res.code === 'AUTH') { resetLocal(); toast(res.error, true); return Promise.reject(res); }
          if (!quiet) toast(res.error, true);
          return Promise.reject(res);
        }
        return res.data;
      });
  }

  function setData(d) { S.data = d; store.set(K_DATA, JSON.stringify(d)); }
  function q(id) { return document.getElementById(id); }
  function all(sel, root) { return Array.prototype.slice.call((root || $app).querySelectorAll(sel)); }
  function openModal(html) { $mbody.innerHTML = html; $modal.className = 'modal'; $mbody.scrollTop = 0; }
  function closeModal() { $modal.className = 'modal hidden'; $mbody.innerHTML = ''; }
  $modal.addEventListener('click', function (e) { if (e.target === $modal) closeModal(); });

  function isAdmin() { return !!(S.data && S.data.isAdmin); }
  function md(date) { var d = Number(date.slice(8, 10)), m = Number(date.slice(5, 7)); return m + '/' + d; }
  function mdw(date) {
    var wd = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10))).getUTCDay();
    return md(date) + '（' + WK[wd] + '）';
  }
  function ymText(ym) { return ym ? ym.slice(0, 4) + ' 年 ' + Number(ym.slice(5, 7)) + ' 月' : ''; }
  function num(n) { return Math.round(n * 10) / 10; }
  function monthState(m) { return m.status !== '開放' ? m.status : (m.locked ? '已截止' : '開放'); }
  function narrow() { return window.innerWidth < 720; }
  function viewMode() { return S.view || (narrow() && !isAdmin() ? 'cal' : 'table'); }

  // 剩餘上班人數的顏色
  function remClass(r) {
    if (r.skip) return 'rs';
    var n = Math.min(r.am, r.pm);
    return n <= 0 ? 'r0' : n === 1 ? 'r1' : n === 2 ? 'r2' : '';
  }
  function remText(r) {
    if (r.skip) return '–';
    return r.am === r.pm ? String(r.am) : r.am + '/' + r.pm;
  }
  function remTitle(r) {
    if (r.skip) return '假日不需留人';
    return 'AM 剩 ' + r.am + ' 人、PM 剩 ' + r.pm + ' 人上班';
  }

  // ===== 驗證 =====
  function resetLocal() {
    store.del(K_TOKEN); store.del(K_DATA);
    S.token = ''; S.data = null; S.month = null; S.ym = '';
    closeModal();
    renderVerify();
  }

  function renderVerify() {
    $who.innerHTML = '';
    $app.className = '';
    $app.innerHTML =
      '<form class="verify" id="vf">' +
      '<img class="vlogo" src="logo-large.png" alt="芊馨園護理之家">' +
      '<h1>第一次使用，請確認身分</h1>' +
      '<p class="muted small">驗證一次，這支手機或電腦就會記住你，之後打開直接使用。</p>' +
      '<label for="vn">姓名</label><input type="text" id="vn" autocomplete="name" required>' +
      '<label for="vp">手機號碼</label><input type="tel" id="vp" inputmode="numeric" autocomplete="tel" placeholder="09xxxxxxxx" required>' +
      '<button class="btn primary block" type="submit">確認</button>' +
      '<p class="muted small" style="margin-top:14px">只有管理者設定的人員能使用。輸入正確仍無法通過，請洽管理者。</p>' +
      '</form>';
    q('vf').onsubmit = function (e) {
      e.preventDefault();
      api('login', { name: q('vn').value, phone: q('vp').value }, false, '確認中…').then(function (r) {
        S.token = r.token;
        store.set(K_TOKEN, r.token);
        setData(r.data);
        S.tab = 'grid';
        toast('驗證完成，歡迎 ' + r.data.user.name);
        pickMonth();
        loadMonth();
      }, function () {});
    };
  }

  function switchUser() {
    openModal('<h2>換人使用</h2><p>這台裝置會忘記「' + esc(S.data.user.name) + '」，下次要重新驗證身分。</p>' +
      '<div class="foot"><button class="btn" id="cx">取消</button><button class="btn danger" id="ok">確定</button></div>');
    q('cx').onclick = closeModal;
    q('ok').onclick = function () { api('logout', null, true).then(resetLocal, resetLocal); };
  }

  // ===== 月份 =====
  // 預設：開放中未截止、最早的月份；沒有就最新的一個
  function pickMonth() {
    var ms = S.data.months;
    if (S.ym && ms.some(function (m) { return m.ym === S.ym; })) return;
    var open = ms.filter(function (m) { return m.status === '開放' && !m.locked; }).map(function (m) { return m.ym; }).sort();
    S.ym = open[0] || (ms[0] ? ms[0].ym : '');
  }

  function loadMonth(quiet) {
    if (!S.ym) { S.month = null; render(); return Promise.resolve(); }
    return api('getMonth', { ym: S.ym, major: S.major }, quiet, '讀取中…').then(function (m) {
      S.month = m; render();
    }, function () { if (!quiet) { S.month = null; render(); } });
  }

  function refresh() {
    if (!S.token) return;
    api('bootstrap', null, true).then(function (d) {
      setData(d); pickMonth();
      if ($modal.classList.contains('hidden')) loadMonth(true);
    }, function () {});
  }

  // ===== 主畫面 =====
  function tabsFor() {
    if (!isAdmin()) return [];
    return [
      { k: 'grid', label: '預假表' }, { k: 'months', label: '月份' }, { k: 'cats', label: '分類' },
      { k: 'users', label: '人員' }, { k: 'logs', label: '紀錄' }
    ];
  }

  function render() {
    if (!S.token || !S.data) { renderVerify(); return; }
    var u = S.data.user;
    $who.innerHTML = esc(u.name) + '<span class="role">' + esc(u.minor || u.role) + '</span>';
    var tabs = tabsFor();
    if (!isAdmin()) S.tab = 'grid';
    var html = '';
    if (tabs.length) {
      html += '<div class="nav">' + tabs.map(function (t) {
        return '<button data-tab="' + t.k + '" class="' + (S.tab === t.k ? 'on' : '') + '">' + t.label + '</button>';
      }).join('') + '</div>';
    }
    if (S.tab === 'grid') html += viewGrid();
    else if (S.tab === 'months') html += viewMonths();
    else if (S.tab === 'cats') html += viewCats();
    else if (S.tab === 'users') html += viewUsers();
    else if (S.tab === 'logs') html += viewLogs();
    html += '<div class="foot-note">' + esc(u.name) + ' 使用中　<button class="link" id="switchUser">換人使用</button></div>';
    $app.className = S.tab === 'grid' && viewMode() === 'table' ? 'wide' : '';
    $app.innerHTML = html;
    bind();
  }

  function bind() {
    all('[data-tab]').forEach(function (b) {
      b.onclick = function () {
        S.tab = b.getAttribute('data-tab');
        if (S.tab === 'logs' && !S.logs) loadLogs();
        else render();
        window.scrollTo(0, 0);
      };
    });
    q('switchUser').onclick = switchUser;
    if (S.tab === 'grid') bindGrid();
    if (S.tab === 'months') bindMonths();
    if (S.tab === 'cats') bindCats();
    if (S.tab === 'users') bindUsers();
    if (S.tab === 'logs') bindLogs();
  }

  // ===== 預假表 =====
  function viewGrid() {
    var d = S.data, html = '';
    if (!d.months.length) {
      return '<div class="empty">' + (isAdmin() ? '還沒有月份，請到「月份」新增並設定國定假日。' : '目前沒有開放預假的月份。') + '</div>';
    }
    var m = S.month;
    html += '<div class="monthbar"><select id="ymSel">' + d.months.map(function (x) {
      return '<option value="' + x.ym + '"' + (x.ym === S.ym ? ' selected' : '') + '>' + ymText(x.ym) + '（' + monthState(x) + '）</option>';
    }).join('') + '</select>';
    if (isAdmin()) {
      var majors = [];
      d.cats.forEach(function (c) { if (majors.indexOf(c.major) < 0) majors.push(c.major); });
      if (majors.length > 1) {
        html += '<select id="majSel"><option value="">全部分類</option>' + majors.map(function (x) {
          return '<option' + (x === S.major ? ' selected' : '') + '>' + esc(x) + '</option>';
        }).join('') + '</select>';
      }
    }
    html += '<span class="sp"></span>';
    html += '<button class="btn sm" id="viewBtn">' + (viewMode() === 'cal' ? '看全員表' : (isAdmin() ? '' : '看我的月曆')) + '</button>';
    html += '</div>';
    if (!m || m.ym !== S.ym) return html + '<div class="center muted">載入中…</div>';

    html += tiles(m);
    if (m.status !== '開放') html += '<div class="alertbox">這個月份還在「準備中」，人員看不到。設定好後到「月份」改成開放。</div>';
    else if (m.locked && !isAdmin()) html += '<div class="alertbox">已過截止時間，只能查看。要修改請洽管理者。</div>';
    else if (m.locked) html += '<div class="alertbox">已過截止時間，人員只能查看；你修改的紀錄會註明「截止後修改」。</div>';

    html += viewMode() === 'cal' ? calendar(m) : matrix(m);
    html += '<div class="legend">' +
      '<span><i style="background:#eef3f6"></i>週六日</span><span><i style="background:#fbf1df"></i>國定假日</span>' +
      '<span>全 整天、上 AM、下 PM、特 特休</span>' +
      '<span>剩餘上班人數：<i class="r2"></i>2 人 <i class="r1"></i>1 人 <i class="r0"></i>0 人</span>' +
      '<span>「1/2」表示 AM 剩 1、PM 剩 2；「–」表示假日不需留人</span></div>';
    return html;
  }

  function tiles(m) {
    var html = '<div class="tiles" style="margin-bottom:12px">';
    html += '<div class="tile"><div class="tl">本月可休基準</div><div class="tv">' + m.base + ' 天</div>' +
      '<div class="ts">週六日 ' + m.weekendCount + '＋國定假日 ' + m.holidayCount + '</div></div>';
    var s = m.summary[m.meId];
    if (s) {
      html += '<div class="tile' + (s.days > m.base ? ' over' : '') + '"><div class="tl">我已預</div><div class="tv">' + num(s.days) + ' 天</div>' +
        '<div class="ts">特休 ' + num(s.special) + ' 天' + (s.days > m.base ? '　已超過基準' : '') + '</div></div>';
    }
    html += '<div class="tile"><div class="tl">截止時間</div><div class="tv">' + esc(md(m.deadline.slice(0, 10))) + '</div>' +
      '<div class="ts">' + esc(m.deadline.slice(11)) + (m.locked ? '　已截止' : ' 後不能改') + '</div></div>';
    return html + '</div>';
  }

  function canEditRow(m, uid) { return isAdmin() || (m.canEdit && uid === m.meId); }

  function matrix(m) {
    var days = m.days;
    var html = '<div class="mxwrap"><table class="mx"><thead><tr><th class="nm">' + Number(m.ym.slice(5, 7)) + ' 月</th>';
    days.forEach(function (d) { html += '<th class="' + dayCls(d) + '">' + d.d + '</th>'; });
    html += '<th class="sum">已預</th></tr><tr><th class="nm wd"></th>';
    days.forEach(function (d) { html += '<th class="wd ' + dayCls(d) + '">' + WK[d.wd] + '</th>'; });
    html += '<th class="sum wd"></th></tr></thead><tbody>';
    var byId = {};
    m.people.forEach(function (p) { byId[p.id] = p; });
    var showMajor = isAdmin() && !S.major && m.groups.some(function (g) { return g.major !== m.groups[0].major; });
    m.groups.forEach(function (g) {
      html += '<tr class="grp"><td colspan="' + (days.length + 2) + '">' + (showMajor ? esc(g.major) + '／' : '') + esc(g.minor) +
        '<small>' + g.members.length + ' 人' + (g.holidayFree ? '　假日不需留人' : '') + '</small></td></tr>';
      g.members.forEach(function (id) {
        var p = byId[id], lv = m.leaves[id] || {}, s = m.summary[id], edit = canEditRow(m, id);
        html += '<tr class="' + (id === m.meId ? 'me' : '') + '"><td class="nm">' + esc(p.name) + '</td>';
        days.forEach(function (d) {
          var t = lv[d.date];
          html += '<td class="c ' + (t ? 'lv t-' + t : dayCls(d)) + (edit ? ' edit' : '') + '"' +
            (edit ? ' data-u="' + id + '" data-d="' + d.date + '"' : '') + '>' + (t || '') + '</td>';
        });
        html += '<td class="sum' + (s.days > m.base ? ' over' : '') + '"><b>' + num(s.days) + '</b>' + (s.special ? '＋特' + num(s.special) : '') + '</td></tr>';
      });
      html += '<tr class="rm"><td class="nm">剩餘上班</td>';
      days.forEach(function (d) {
        var r = g.remain[d.date];
        html += '<td class="' + remClass(r) + '" title="' + remTitle(r) + '">' + remText(r) + '</td>';
      });
      html += '<td class="sum"></td></tr>';
    });
    html += '</tbody></table></div>';
    if (!m.people.length) html += '<div class="empty">這個分類還沒有人員</div>';
    return html;
  }

  function dayCls(d) { return d.holiday ? 'hol' : d.weekend ? 'off' : ''; }

  function myGroup(m) {
    return m.groups.filter(function (g) { return g.members.indexOf(m.meId) >= 0; })[0];
  }

  function calendar(m) {
    var g = myGroup(m);
    if (!g) return '<div class="empty">你沒有設定分類，請洽管理者</div>';
    var lv = m.leaves[m.meId] || {};
    var html = '<div class="cal"><div class="row">' + WK.map(function (w) { return '<div class="wh">' + w + '</div>'; }).join('') + '</div><div class="row">';
    for (var i = 0; i < m.days[0].wd; i++) html += '<div class="day blank"></div>';
    m.days.forEach(function (d) {
      var t = lv[d.date], r = g.remain[d.date];
      html += '<div class="day ' + dayCls(d) + (m.canEdit ? ' edit' : '') + '" data-u="' + m.meId + '" data-d="' + d.date + '">' +
        '<span class="dn">' + d.d + '</span>' +
        (t ? '<span class="mine t-' + t + '">' + LABEL[t] + '</span>' : '') +
        '<span class="rem ' + remClass(r) + '" title="' + remTitle(r) + '">' + (r.skip ? '' : '剩 ' + remText(r)) + '</span></div>';
    });
    return html + '</div></div><p class="hint">點日期可以預假或取消，也可以看當天誰休假。「剩」是你這組當天還有幾人上班。</p>';
  }

  function bindGrid() {
    var sel = q('ymSel');
    if (sel) sel.onchange = function () { S.ym = sel.value; S.month = null; render(); loadMonth(); };
    var ms = q('majSel');
    if (ms) ms.onchange = function () { S.major = ms.value; loadMonth(); };
    var vb = q('viewBtn');
    if (vb) {
      if (!vb.textContent) vb.className = 'hidden';
      vb.onclick = function () { S.view = viewMode() === 'cal' ? 'table' : 'cal'; render(); };
    }
    all('[data-d]').forEach(function (c) {
      c.onclick = function () { openPick(c.getAttribute('data-u'), c.getAttribute('data-d')); };
    });
  }

  function openPick(uid, date) {
    var m = S.month;
    var p = m.people.filter(function (x) { return x.id === uid; })[0];
    var g = m.groups.filter(function (x) { return x.members.indexOf(uid) >= 0; })[0];
    var cur = (m.leaves[uid] || {})[date] || '';
    var edit = canEditRow(m, uid);
    var r = g.remain[date];
    var html = '<h2>' + esc(mdw(date)) + '　' + esc(p.name) + '</h2>';
    html += '<div class="muted small">' + esc(g.minor) + '：' + remTitle(r) + '</div>';
    if (edit) {
      html += '<div class="pick">' + ['全', '上', '下', '特'].map(function (t) {
        return '<button class="choice' + (cur === t ? ' on' : '') + '" data-t="' + t + '">' + LABEL[t] + '</button>';
      }).join('') + '</div>';
      if (cur) html += '<div class="foot"><button class="btn danger" data-t="">取消這天的預假</button></div>';
    } else if (!m.canEdit) {
      html += '<div class="alertbox">' + (m.locked ? '已過截止時間，只能查看。' : '這個月份還不能預假。') + '</div>';
    }
    // 當天同大分類誰休
    var offs = [];
    m.groups.forEach(function (gg) {
      gg.members.forEach(function (id) {
        var t = (m.leaves[id] || {})[date];
        if (t) offs.push({ name: m.people.filter(function (x) { return x.id === id; })[0].name, minor: gg.minor, t: t });
      });
    });
    html += '<div class="sec">當天預假</div><div class="offlist">' + (offs.length ? offs.map(function (o) {
      return '<div class="r"><span>' + esc(o.name) + ' <span class="muted small">' + esc(o.minor) + '</span></span><span>' + LABEL[o.t] + '</span></div>';
    }).join('') : '<div class="muted">沒有人預假</div>') + '</div>';
    html += '<div class="foot"><button class="btn" id="cx">關閉</button></div>';
    openModal(html);
    q('cx').onclick = closeModal;
    all('[data-t]', $mbody).forEach(function (b) {
      b.onclick = function () {
        var t = b.getAttribute('data-t');
        if (t === cur) { closeModal(); return; }
        api('setLeave', { userId: uid, date: date, type: t, major: S.major }, false, '儲存中…').then(function (res) {
          S.month = res; closeModal(); render();
          toast(t ? mdw(date) + ' ' + LABEL[t] : mdw(date) + ' 已取消');
        }, function () {});
      };
    });
  }

  // ===== 月份設定（管理者） =====
  function viewMonths() {
    var ms = S.data.months;
    var html = '<div class="sechead"><div class="group">月份（' + ms.length + '）</div><button class="btn primary sm" id="addMonth">新增月份</button></div>';
    if (!ms.length) html += '<div class="empty">還沒有月份</div>';
    ms.forEach(function (m) {
      html += '<div class="card" data-month="' + m.ym + '" style="cursor:pointer"><h3>' + ymText(m.ym) +
        ' <span class="tag s-' + monthState(m) + '">' + monthState(m) + '</span></h3>' +
        '<div class="meta">可休基準 ' + m.base + ' 天（週六日 ' + m.weekendCount + '＋國定假日 ' + m.holidayCount + '）　截止 ' + esc(m.deadline) + '</div>' +
        (m.holidays.length ? '<div class="meta">國定假日：' + m.holidays.map(mdw).join('、') + '</div>' : '') + '</div>';
    });
    return html;
  }

  function bindMonths() {
    q('addMonth').onclick = function () { openMonth(null); };
    all('[data-month]').forEach(function (c) {
      c.onclick = function () { openMonth(S.data.months.filter(function (m) { return m.ym === c.getAttribute('data-month'); })[0]); };
    });
  }

  function nextYm() {
    var t = S.data.today, y = +t.slice(0, 4), mo = +t.slice(5, 7) + 1;
    if (mo > 12) { y++; mo = 1; }
    return y + '-' + ('0' + mo).slice(-2);
  }

  function calc(ym, hol) {
    var y = +ym.slice(0, 4), mo = +ym.slice(5, 7), n = new Date(Date.UTC(y, mo, 0)).getUTCDate(), wk = 0;
    for (var d = 1; d <= n; d++) { var w = new Date(Date.UTC(y, mo - 1, d)).getUTCDay(); if (w === 0 || w === 6) wk++; }
    return { wk: wk, hol: hol.length, base: wk + hol.length };
  }

  function openMonth(m) {
    var isNew = !m;
    var ym = m ? m.ym : nextYm();
    var hol = m ? m.holidays.slice() : [];
    var status = m ? m.status : '準備中';
    var dl = m ? m.deadline : '';
    function draw() {
      var c = calc(ym, hol);
      var html = '<h2>' + (isNew ? '新增月份' : ymText(ym)) + '</h2>';
      if (isNew) html += '<label>月份</label><input type="month" id="mYm" value="' + ym + '">';
      html += '<label>狀態</label><div class="choices">' + ['準備中', '開放'].map(function (s) {
        return '<button class="choice' + (status === s ? ' on' : '') + '" data-st="' + s + '">' + s + '<small>' +
          (s === '準備中' ? '只有管理者看得到' : '人員可以預假') + '</small></button>';
      }).join('') + '</div>';
      html += '<label>截止時間</label><div class="row2"><input type="date" id="mDd" value="' + esc(dl.slice(0, 10)) + '">' +
        '<input type="time" id="mDt" value="' + esc(dl.slice(11) || '17:00') + '"></div>';
      html += '<label>國定假日、補休日<span class="opt">週六日系統自動算，不用加</span></label>' +
        '<div class="row2"><input type="date" id="mHd" min="' + ym + '-01" max="' + ym + '-31"><button class="btn" id="mHa" style="flex:0 0 auto">加入</button></div>' +
        '<div class="chips">' + hol.map(function (h) { return '<span class="chip">' + mdw(h) + '<button data-rm="' + h + '" aria-label="移除">×</button></span>'; }).join('') + '</div>';
      html += '<div class="sumbox" style="background:var(--soft);border-radius:10px;padding:10px 12px;margin-top:14px">可休基準 <b>' + c.base + ' 天</b>（週六日 ' + c.wk + '＋國定假日 ' + c.hol + '）</div>';
      html += '<div class="foot"><button class="btn" id="cx">取消</button><button class="btn primary" id="ok">儲存</button></div>';
      openModal(html);
      q('cx').onclick = closeModal;
      if (isNew) q('mYm').onchange = function () {
        var v = q('mYm').value; if (!v) return;
        ym = v; hol = hol.filter(function (h) { return h.slice(0, 7) === ym; }); keep(); draw();
      };
      all('[data-st]', $mbody).forEach(function (b) { b.onclick = function () { keep(); status = b.getAttribute('data-st'); draw(); }; });
      all('[data-rm]', $mbody).forEach(function (b) { b.onclick = function () { keep(); hol = hol.filter(function (h) { return h !== b.getAttribute('data-rm'); }); draw(); }; });
      q('mHa').onclick = function () {
        var v = q('mHd').value;
        if (!v) { toast('請先選日期', true); return; }
        if (v.slice(0, 7) !== ym) { toast('日期不在 ' + ymText(ym), true); return; }
        var w = new Date(Date.UTC(+v.slice(0, 4), +v.slice(5, 7) - 1, +v.slice(8, 10))).getUTCDay();
        if (w === 0 || w === 6) { toast('週六日已經自動算進去，不用另外加', true); return; }
        keep();
        if (hol.indexOf(v) < 0) hol.push(v);
        hol.sort(); draw();
      };
      q('ok').onclick = function () {
        keep();
        if (!dl.slice(0, 10)) { toast('請設定截止日期', true); return; }
        api('saveMonth', { ym: ym, status: status, deadline: dl, holidays: hol }, false, '儲存中…').then(function (d) {
          setData(d); closeModal(); S.ym = ym; S.month = null; toast(ymText(ym) + ' 已儲存'); render(); loadMonth(true);
        }, function () {});
      };
    }
    function keep() {
      var dd = q('mDd'), dt = q('mDt');
      if (dd) dl = dd.value ? dd.value + ' ' + (dt.value || '17:00') : '';
    }
    draw();
  }

  // ===== 分類（管理者） =====
  function viewCats() {
    var users = S.data.users;
    var html = '<div class="sechead"><div class="group">分類（' + S.data.cats.length + '）</div><button class="btn primary sm" id="addCat">新增分類</button></div>';
    html += '<div class="tblwrap"><table class="tbl"><thead><tr><th>大分類</th><th>小分類</th><th>假日</th><th>人數</th><th></th></tr></thead><tbody>';
    S.data.cats.forEach(function (c) {
      var n = users.filter(function (u) { return u.active && u.major === c.major && u.minor === c.minor; }).length;
      html += '<tr><td>' + esc(c.major) + '</td><td>' + esc(c.minor) + '</td><td>' + (c.holidayFree === 'Y' ? '不需留人' : '要留人') + '</td>' +
        '<td>' + n + '</td><td style="text-align:right"><button class="btn sm" data-cat="' + c.id + '">編輯</button></td></tr>';
    });
    html += '</tbody></table></div><p class="hint">同一大分類的人互相看得到預假；留人下限依小分類計算。</p>';
    return html;
  }

  function bindCats() {
    q('addCat').onclick = function () { openCat(null); };
    all('[data-cat]').forEach(function (b) {
      b.onclick = function () { openCat(S.data.cats.filter(function (c) { return c.id === b.getAttribute('data-cat'); })[0]); };
    });
  }

  function openCat(c) {
    var html = '<h2>' + (c ? '編輯分類' : '新增分類') + '</h2>' +
      '<div class="grid2"><div><label>大分類</label><input type="text" id="cMa" value="' + esc(c ? c.major : '') + '" placeholder="行政"></div>' +
      '<div><label>小分類</label><input type="text" id="cMi" value="' + esc(c ? c.minor : '') + '" placeholder="司機"></div></div>' +
      '<label>排序<span class="opt">數字小的排前面</span></label><input type="number" id="cSo" value="' + esc(c ? c.sort : '') + '">' +
      '<label class="check"><input type="checkbox" id="cHf"' + (c && c.holidayFree === 'Y' ? ' checked' : '') + '>假日不需留人（週六日、國定假日不檢查至少 1 人上班）</label>' +
      '<div class="foot">' + (c ? '<button class="btn danger" id="del">刪除</button>' : '') +
      '<button class="btn" id="cx">取消</button><button class="btn primary" id="ok">儲存</button></div>';
    openModal(html);
    q('cx').onclick = closeModal;
    q('ok').onclick = function () {
      api('saveCategory', { id: c ? c.id : '', major: q('cMa').value, minor: q('cMi').value, sort: q('cSo').value, holidayFree: q('cHf').checked }, false, '儲存中…')
        .then(function (d) { setData(d); closeModal(); toast('分類已儲存'); S.month = null; render(); loadMonth(true); }, function () {});
    };
    if (c) q('del').onclick = function () {
      api('deleteCategory', { id: c.id }, false, '刪除中…').then(function (d) { setData(d); closeModal(); toast('分類已刪除'); render(); }, function () {});
    };
  }

  // ===== 人員（管理者） =====
  function viewUsers() {
    var users = S.data.users;
    var html = '<div class="sechead"><div class="group">人員（啟用 ' + users.filter(function (u) { return u.active; }).length + '）</div>' +
      '<button class="btn primary sm" id="addUser">新增人員</button></div>';
    html += '<div class="tblwrap"><table class="tbl"><thead><tr><th>姓名</th><th>分類</th><th>權限</th><th>手機</th><th></th></tr></thead><tbody>';
    users.forEach(function (u) {
      html += '<tr class="' + (u.active ? '' : 'dim') + '"><td>' + esc(u.name) + (u.active ? '' : '（停用）') + '</td>' +
        '<td>' + (u.major ? esc(u.major) + '／' + esc(u.minor) : '<span class="muted">未設定</span>') + '</td>' +
        '<td>' + esc(u.role) + '</td><td>' + esc(u.phone) + '</td>' +
        '<td style="text-align:right"><button class="btn sm" data-user="' + u.id + '">編輯</button></td></tr>';
    });
    html += '</tbody></table></div><p class="hint">人員用「姓名＋手機」驗證。管理者可以不設分類（不會出現在預假表上）。</p>';
    return html;
  }

  function bindUsers() {
    q('addUser').onclick = function () { openUser(null); };
    all('[data-user]').forEach(function (b) {
      b.onclick = function () { openUser(S.data.users.filter(function (u) { return u.id === b.getAttribute('data-user'); })[0]); };
    });
  }

  function openUser(u) {
    var self = !!(u && u.id === S.data.user.id);
    var f = {
      name: u ? u.name : '', phone: u ? u.phone : '', sort: u ? u.sort : '', role: u ? u.role : '人員',
      cat: u && u.major ? u.major + '／' + u.minor : '', active: u ? u.active : true
    };
    function keep() {
      f.name = q('uNm').value; f.phone = q('uPh').value; f.sort = q('uSo').value; f.cat = q('uCat').value;
      if (q('uAc')) f.active = q('uAc').checked;
    }
    function draw() {
      var html = '<h2>' + (u ? '編輯人員' : '新增人員') + '</h2>' +
        '<div class="grid2"><div><label>姓名</label><input type="text" id="uNm" value="' + esc(f.name) + '"></div>' +
        '<div><label>手機</label><input type="tel" id="uPh" inputmode="numeric" placeholder="09xxxxxxxx" value="' + esc(f.phone) + '"></div></div>' +
        '<label>分類' + (f.role === '管理者' ? '<span class="opt">管理者可以不設</span>' : '') + '</label><select id="uCat"><option value="">（不設定）</option>' +
        S.data.cats.map(function (c) { var v = c.major + '／' + c.minor; return '<option' + (v === f.cat ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('') + '</select>' +
        '<label>權限</label><div class="choices">' + ['人員', '管理者'].map(function (r) {
          return '<button class="choice' + (f.role === r ? ' on' : '') + '" data-role="' + r + '"' + (self ? ' disabled' : '') + '>' + r + '<small>' +
            (r === '人員' ? '只能預自己的假' : '可代預、改設定') + '</small></button>';
        }).join('') + '</div>' +
        '<label>排序<span class="opt">同分類內，數字小的排前面</span></label><input type="number" id="uSo" value="' + esc(f.sort) + '">';
      if (u && !self) html += '<label class="check"><input type="checkbox" id="uAc"' + (f.active ? ' checked' : '') + '>啟用（離職請取消勾選，預假紀錄會保留）</label>';
      html += '<div class="foot">' + (u ? '<button class="btn" id="reset">重設驗證</button>' : '') +
        '<button class="btn" id="cx">取消</button><button class="btn primary" id="ok">儲存</button></div>';
      if (u) html += '<p class="hint">重設驗證：這個人所有裝置都要重新輸入姓名＋手機（換手機或手機遺失時用）。</p>';
      openModal(html);
      q('cx').onclick = closeModal;
      all('[data-role]', $mbody).forEach(function (b) {
        b.onclick = function () { keep(); f.role = b.getAttribute('data-role'); draw(); };
      });
      q('ok').onclick = function () {
        keep();
        var parts = f.cat ? f.cat.split('／') : ['', ''];
        var body = { name: f.name, phone: f.phone, role: f.role, major: parts[0], minor: parts[1], sort: f.sort };
        if (u) { body.id = u.id; body.active = self ? true : f.active; }
        api(u ? 'updateUser' : 'createUser', body, false, '儲存中…').then(function (d) {
          setData(d); closeModal(); toast('人員已儲存'); S.month = null; render(); loadMonth(true);
        }, function () {});
      };
      if (u) q('reset').onclick = function () {
        api('resetLogin', { id: u.id }, false, '處理中…').then(function (d) { setData(d); closeModal(); toast(u.name + ' 要重新驗證'); render(); }, function () {});
      };
    }
    draw();
  }

  // ===== 紀錄（管理者） =====
  function loadLogs() {
    api('getLogs', { ym: S.logYm }, false, '讀取中…').then(function (d) { S.logs = d; render(); }, function () {});
  }

  function viewLogs() {
    var html = '<div class="monthbar"><select id="logYm"><option value="">全部月份</option>' + S.data.months.map(function (m) {
      return '<option value="' + m.ym + '"' + (m.ym === S.logYm ? ' selected' : '') + '>' + ymText(m.ym) + '</option>';
    }).join('') + '</select><span class="sp"></span><button class="btn sm" id="logRe">重新整理</button></div>';
    if (!S.logs) return html + '<div class="center muted">載入中…</div>';
    var list = S.logs.logs;
    if (!list.length) return html + '<div class="empty">沒有紀錄</div>';
    html += '<div class="tblwrap"><table class="tbl"><thead><tr><th>時間</th><th>操作人</th><th>動作</th><th>對象</th><th>日期</th><th>內容</th><th>備註</th></tr></thead><tbody>';
    list.forEach(function (l) {
      var what = l.before || l.after ? esc(l.before || '（無）') + ' → ' + esc(l.after || '（無）') : '';
      html += '<tr><td style="white-space:nowrap">' + esc(l.at.slice(5, 16)) + '</td><td style="white-space:nowrap">' + esc(l.user) + '</td><td style="white-space:nowrap">' + esc(l.action) + '</td>' +
        '<td style="white-space:nowrap">' + esc(l.target) + '</td><td style="white-space:nowrap">' + (l.date && l.date.length === 10 ? esc(mdw(l.date)) : esc(l.date)) + '</td>' +
        '<td>' + what + '</td><td>' + (l.note === '截止後修改' ? '<span class="tag s-已截止">' + esc(l.note) + '</span>' : '<span class="muted small">' + esc(l.note) + '</span>') + '</td></tr>';
    });
    html += '</tbody></table></div>';
    if (S.logs.total > list.length) html += '<p class="hint">只顯示最新 ' + list.length + ' 筆，完整紀錄在試算表「紀錄」工作表。</p>';
    return html;
  }

  function bindLogs() {
    var s = q('logYm');
    s.onchange = function () { S.logYm = s.value; S.logs = null; render(); loadLogs(); };
    q('logRe').onclick = loadLogs;
  }

  // ===== 啟動 =====
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refresh(); });
  var lastNarrow = narrow();
  window.addEventListener('resize', function () {
    if (narrow() !== lastNarrow) { lastNarrow = narrow(); if (S.tab === 'grid' && $modal.classList.contains('hidden')) render(); }
  });

  if (S.token && S.data) { pickMonth(); render(); loadMonth(true); refresh(); }
  else render();
})();
