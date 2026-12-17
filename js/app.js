/* Saathi — application core.
   State, routing (rail + panel + content, bottom tabs on phones), conversation
   tree, streaming chat, providers, preferences and export.
   Provider I/O is delegated to window.Android (js/web-bridge.js). */
(function () {
  'use strict';

  var P = window.SaathiProviders;
  var MD = window.SaathiMarkdown;
  var I = window.SaathiI18n;
  var T = window.SaathiTree;
  var IC = window.SaathiIcons;

  var nodeById = T.nodeById;
  var childrenOf = T.childrenOf;
  var siblingsOf = T.siblingsOf;
  var activePath = T.activePath;
  var deepestLast = T.deepestLast;

  /* ================= helpers ================= */
  function $(id) { return document.getElementById(id); }
  function t(k) { return I.t(k); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function mk(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function svgInto(node, name, size) { node.innerHTML = IC.svg(name, size || 20); return node; }
  function btn(cls, name, size, label) {
    var b = mk('button', cls);
    if (name) svgInto(b, name, size);
    if (label) b.setAttribute('aria-label', label);
    return b;
  }
  function isCompact() { return window.innerWidth <= 900; }
  var raf = window.requestAnimationFrame ? window.requestAnimationFrame.bind(window)
    : function (fn) { fn(); };

  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove('show'); }, 1900);
  }

  /* ================= persistence ================= */
  function readStore(key, def) {
    try {
      var s = window.Android ? window.Android.readStore(key) : (localStorage.getItem(key) || '');
      if (!s) return def;
      return JSON.parse(s);
    } catch (e) { return def; }
  }
  function writeStore(key, val) {
    var s = JSON.stringify(val);
    try {
      if (window.Android) window.Android.writeStore(key, s);
      else localStorage.setItem(key, s);
    } catch (e) { /* quota / private mode */ }
  }

  /* ================= state ================= */
  var DEFAULT_SETTINGS = {
    theme: 'system',
    accent: '#0E6B5B',
    fontSize: 15,
    language: 'system',
    providers: [],
    activeProviderId: null,
    activeModel: null,
    systemPrompt: ''
  };

  var state = {
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
    convs: [],
    currentId: null,
    section: 'chat',
    providerId: null,
    settingsPage: null,
    streaming: false,
    activeCall: null,
    attachments: [],
    sysLocale: 'en',
    convLimit: 10,
    exportLimit: 10,
    exportSel: {},
    search: ''
  };

  var BUILD = 'build 2026.12.17.1638';

  var ACCENTS = ['#0E6B5B', '#1A73E8', '#7C4DFF', '#D81B60', '#E8710A', '#00897B', '#5D4037', '#455A64'];
  var LANGS = [
    { code: 'en', name: 'English' },
    { code: 'hi', name: 'हिन्दी' },
    { code: 'bn', name: 'বাংলা' },
    { code: 'mr', name: 'मराठी' },
    { code: 'ta', name: 'தமிழ்' },
    { code: 'te', name: 'తెలుగు' },
    { code: 'kn', name: 'ಕನ್ನಡ' },
    { code: 'ml', name: 'മലയാളം' },
    { code: 'gu', name: 'ગુજરાતી' },
    { code: 'pa', name: 'ਪੰਜਾਬੀ' },
    { code: 'or', name: 'ଓଡ଼ିଆ' },
    { code: 'as', name: 'অসমীয়া' },
    { code: 'ne', name: 'नेपाली' },
    { code: 'sa', name: 'संस्कृतम्' }
  ];
  var NAV = [
    { key: 'chat', icon: 'chat', label: 'nav.chat' },
    { key: 'chats', icon: 'chats', label: 'nav.chats' },
    { key: 'models', icon: 'models', label: 'settings.models' },
    { key: 'settings', icon: 'settings', label: 'nav.settings' }
  ];

  /* ================= theming / i18n ================= */
  function resolvedTheme() {
    if (state.settings.theme === 'light') return 'light';
    if (state.settings.theme === 'dark') return 'dark';
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  }
  function hexToRgb(hex) {
    var h = (hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    if (isNaN(n) || h.length !== 6) return { r: 14, g: 107, b: 91 };
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function applyTheme() {
    var root = document.documentElement;
    root.setAttribute('data-theme', resolvedTheme());
    var accent = state.settings.accent || '#0E6B5B';
    var c = hexToRgb(accent);
    var lum = (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
    root.style.setProperty('--accent', accent);
    root.style.setProperty('--accent-ink', lum > 0.62 ? '#0b1116' : '#ffffff');
    root.style.setProperty('--accent-soft', 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',0.09)');
    root.style.setProperty('--accent-line', 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',0.30)');
    root.style.setProperty('--fs', state.settings.fontSize + 'px');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', accent);
  }
  function currentLang() {
    if (state.settings.language && state.settings.language !== 'system') return state.settings.language;
    return (state.sysLocale || 'en').split(/[-_]/)[0].toLowerCase();
  }
  function applyLang() { I.setLanguage(currentLang()); }

  /* ================= conversation model ================= */
  function newConv() {
    var c = {
      id: uid(), title: '', createdAt: Date.now(), updatedAt: Date.now(),
      systemPrompt: '', providerId: null, model: null, nodes: [], leafId: null
    };
    state.convs.unshift(c);
    state.currentId = c.id;
    return c;
  }
  function convById(id) {
    for (var i = 0; i < state.convs.length; i++) if (state.convs[i].id === id) return state.convs[i];
    return null;
  }
  function currentConv() { return convById(state.currentId); }
  function addNode(c, parentId, role, content) {
    var n = { id: uid(), parentId: parentId || null, role: role, content: content || '', ts: Date.now() };
    c.nodes.push(n);
    c.leafId = n.id;
    c.updatedAt = Date.now();
    return n;
  }
  function saveConvs() { writeStore('conversations', state.convs); }
  function saveSettings() { writeStore('settings', state.settings); }

  function sortedConvs() {
    return state.convs.slice().sort(function (a, b) { return b.updatedAt - a.updatedAt; });
  }
  function versionsOf(c) {
    var max = 1;
    for (var i = 0; i < c.nodes.length; i++) {
      var s = siblingsOf(c, c.nodes[i]).length;
      if (s > max) max = s;
    }
    return max;
  }

  /* ================= time ================= */
  function relTime(ts) {
    if (!ts) return '';
    var now = Date.now(), d = new Date(ts), diff = now - ts;
    var min = Math.floor(diff / 60000);
    if (min < 1) return t('time.now');
    if (min < 60) return min + 'm';
    var nowD = new Date(now);
    if (d.toDateString() === nowD.toDateString()) return Math.floor(min / 60) + 'h';
    var y = new Date(now); y.setDate(y.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return t('time.yesterday');
    if (diff < 7 * 864e5) return d.toLocaleDateString(undefined, { weekday: 'short' });
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }
  function dayGroup(ts) {
    var now = new Date(), d = new Date(ts);
    if (d.toDateString() === now.toDateString()) return 0;
    var y = new Date(now); y.setDate(y.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return 1;
    return 2;
  }
  function fmtDate(ts) {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    } catch (e) { return ''; }
  }

  /* ================= providers / models ================= */
  function providerList() { return state.settings.providers || []; }
  function providerById(id) {
    var list = providerList();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function effectiveProvider(c) {
    var pid = (c && c.providerId) || state.settings.activeProviderId;
    var list = providerList();
    for (var i = 0; i < list.length; i++) if (list[i].id === pid) return list[i];
    return list[0] || null;
  }
  function effectiveModel(c) {
    var p = effectiveProvider(c);
    return (c && c.model) || state.settings.activeModel || (p ? (p.models || [])[0] : null);
  }
  function effectiveProviderId() {
    var list = providerList();
    if (state.providerId) {
      for (var i = 0; i < list.length; i++) if (list[i].id === state.providerId) return state.providerId;
    }
    if (!isCompact() && list.length) {
      var act = state.settings.activeProviderId;
      if (act) { for (var j = 0; j < list.length; j++) if (list[j].id === act) return act; }
      return list[0].id;
    }
    return null;
  }
  function effectiveSettingsPage() {
    if (state.settingsPage) return state.settingsPage;
    return isCompact() ? null : 'preferences';
  }

  /* ================= routing ================= */
  function go(section) {
    state.section = section;
    if (section === 'models') state.providerId = null;
    if (section === 'settings') state.settingsPage = null;
    closeModal();
    render();
  }
  function openProvider(id) { state.providerId = id; state.section = 'models'; render(); }
  function openSettingsPage(page) { state.settingsPage = page; state.section = 'settings'; render(); }
  function goBack() {
    if (state.section === 'models') { state.providerId = null; render(); return true; }
    if (state.section === 'settings') { state.settingsPage = null; render(); return true; }
    if (state.section === 'chats') { go('chat'); return true; }
    return false;
  }

  /* ================= rail / tabs ================= */
  function themeIcon() { return resolvedTheme() === 'dark' ? 'sun' : 'moon'; }

  function renderRail() {
    var rail = $('rail');
    rail.innerHTML = '';
    var mark = mk('div', 'rail-mark');
    svgInto(mark, 'sparkle', 18);
    mark.title = t('app.name');
    rail.appendChild(mark);

    var nav = mk('nav', 'rail-nav');
    NAV.forEach(function (item) {
      var b = btn('rail-btn' + (state.section === item.key ? ' on' : ''), item.icon, 20, t(item.label));
      b.title = t(item.label);
      b.setAttribute('data-section', item.key);
      b.addEventListener('click', function () { go(item.key); });
      nav.appendChild(b);
    });
    rail.appendChild(nav);

    var foot = mk('div', 'rail-foot');
    var tb = btn('rail-btn', themeIcon(), 20, t('appearance.theme'));
    tb.title = t('appearance.theme');
    tb.addEventListener('click', cycleTheme);
    foot.appendChild(tb);
    rail.appendChild(foot);
  }

  function renderTabs() {
    var tabs = $('tabs');
    tabs.innerHTML = '';
    NAV.forEach(function (item) {
      var on = state.section === item.key;
      var b = btn('tab' + (on ? ' on' : ''));
      b.appendChild(iconEl(item.icon, 20));
      b.appendChild(mk('span', null, t(item.label)));
      b.addEventListener('click', function () { go(item.key); });
      tabs.appendChild(b);
    });
  }
  function iconEl(name, size) { var s = mk('span'); svgInto(s, name, size); s.style.display = 'grid'; return s; }

  function cycleTheme() {
    var order = ['system', 'light', 'dark'];
    var i = order.indexOf(state.settings.theme);
    state.settings.theme = order[(i + 1) % 3];
    saveSettings();
    applyTheme();
    renderRail();
    toast(t('appearance.theme') + ': ' + t('appearance.theme' + state.settings.theme.charAt(0).toUpperCase() + state.settings.theme.slice(1)));
  }

  /* ================= top bar ================= */
  function renderTopbar() {
    var bar = $('topbar');
    bar.innerHTML = '';
    var compact = isCompact();
    var back = false;
    var title = '';
    var sub = '';

    if (state.section === 'chat' || state.section === 'chats') {
      var c = currentConv();
      if (state.section === 'chats' && compact) { title = t('nav.chats'); }
      else { title = c && c.title ? c.title : t('app.name'); }
      if (!compact && c && c.nodes.length) sub = c.nodes.length + ' ' + t('chat.messages');
    } else if (state.section === 'models') {
      var pid = effectiveProviderId();
      var p = pid ? providerById(pid) : null;
      if (p && (!compact || state.providerId)) { title = p.name; back = compact; sub = (p.models || []).length + ' ' + t('providers.models'); }
      else title = t('settings.models');
    } else if (state.section === 'settings') {
      var page = effectiveSettingsPage();
      if (page) { title = settingsPageTitle(page); back = compact; }
      else title = t('nav.settings');
    }

    if (back) {
      var bb = btn('icon-btn plain', 'arrowL', 20, t('common.back'));
      bb.addEventListener('click', goBack);
      bar.appendChild(bb);
    }

    var h = mk('div', 'topbar-title', title);
    bar.appendChild(h);
    if (sub) bar.appendChild(mk('span', 'topbar-sub', sub));

    if (state.section === 'chat' || state.section === 'chats') {
      if (state.section === 'chats' && compact) {
        var nb = btn('icon-btn', 'plus', 18, t('nav.newChat'));
        nb.addEventListener('click', startNewChat);
        bar.appendChild(nb);
      } else {
        var model = effectiveModel(currentConv());
        var chip = mk('button', 'chip');
        var dot = mk('span', 'dot' + (providerList().length ? '' : ' off'));
        chip.appendChild(dot);
        chip.appendChild(mk('span', 'chip-text', model || t('models.choose')));
        var chev = mk('span', 'chev'); svgInto(chev, 'chevD', 13);
        chip.appendChild(chev);
        chip.addEventListener('click', function () { go('models'); });
        bar.appendChild(chip);

        if (currentConv()) {
          var mb = btn('icon-btn plain', 'more', 18, t('nav.options'));
          mb.addEventListener('click', function () { convMenu(currentConv()); });
          bar.appendChild(mb);
        }
      }
    } else if (state.section === 'models') {
      var add = btn('icon-btn', 'plus', 18, t('providers.add'));
      add.addEventListener('click', addProvider);
      bar.appendChild(add);
      var pid2 = effectiveProviderId();
      if (pid2 && (!compact || state.providerId)) {
        var more = btn('icon-btn plain', 'more', 18, t('nav.options'));
        more.addEventListener('click', function () { providerMenu(providerById(pid2)); });
        bar.appendChild(more);
      }
    }
  }
  function settingsPageTitle(page) {
    if (page === 'export') return t('export.title');
    if (page === 'data') return t('prefs.data');
    return t('appearance.title');
  }

  /* ================= panel ================= */
  function renderPanel() {
    var panel = $('panel');
    if (isCompact()) { panel.innerHTML = ''; return; }
    panel.innerHTML = '';

    if (state.section === 'chat' || state.section === 'chats') renderChatsPanel(panel);
    else if (state.section === 'models') renderProvidersPanel(panel);
    else renderSettingsPanel(panel);
  }

  function renderChatsPanel(panel) {
    var head = mk('div', 'panel-head');
    var title = mk('div', 'panel-title');
    title.appendChild(document.createTextNode(t('nav.chats')));
    title.appendChild(mk('span', 'count', String(state.convs.length)));
    head.appendChild(title);
    var add = btn('icon-btn', 'plus', 16, t('nav.newChat'));
    add.addEventListener('click', startNewChat);
    head.appendChild(add);
    panel.appendChild(head);

    var searchWrap = mk('div', 'panel-search');
    var box = mk('div', 'search');
    var si = mk('span'); svgInto(si, 'search', 15);
    box.appendChild(si);
    var input = mk('input');
    input.type = 'search';
    input.placeholder = t('chat.search');
    input.value = state.search;
    input.addEventListener('input', function () {
      state.search = input.value;
      renderPanelBodyOnly();
    });
    box.appendChild(input);
    searchWrap.appendChild(box);
    panel.appendChild(searchWrap);

    var body = mk('div', 'panel-body');
    body.id = 'panelBody';
    panel.appendChild(body);
    fillChatsBody(body);
  }

  function renderPanelBodyOnly() {
    var body = $('panelBody');
    if (body) fillChatsBody(body);
  }

  function fillChatsBody(body) {
    body.innerHTML = '';
    var q = state.search.trim().toLowerCase();
    var list = sortedConvs().filter(function (c) {
      return !q || (c.title || '').toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) {
      var empty = mk('div', 'panel-empty');
      var inner = mk('div', 'pe-inner', q ? t('chat.noResults') : t('chat.noChats'));
      empty.appendChild(inner);
      body.appendChild(empty);
      return;
    }
    var shown = list.slice(0, state.convLimit);
    var lastGroup = -1;
    var labels = [t('time.today'), t('time.yesterday'), t('time.earlier')];
    shown.forEach(function (c) {
      var g = dayGroup(c.updatedAt);
      if (g !== lastGroup) {
        body.appendChild(mk('div', 'group-label', labels[g]));
        lastGroup = g;
      }
      body.appendChild(convRow(c));
    });
    if (list.length > shown.length) {
      var more = mk('button', 'load-more');
      var mi = mk('span'); svgInto(mi, 'chevD', 14);
      more.appendChild(mi);
      more.appendChild(mk('span', null, t('nav.loadMore')));
      more.addEventListener('click', function () { state.convLimit += 10; fillChatsBody(body); });
      body.appendChild(more);
    }
  }

  function convRow(c) {
    var on = c.id === state.currentId;
    var wrap = mk('div', 'item-row' + (on ? ' on' : ''));
    var row = mk('button', 'conv' + (on ? ' on' : ''));
    row.appendChild(mk('span', 'conv-title', c.title || t('nav.newChat')));
    var v = versionsOf(c);
    if (v > 1) row.appendChild(mk('span', 'conv-badge', v + ' ' + t('chat.versions')));
    row.appendChild(mk('span', 'conv-meta', relTime(c.updatedAt)));
    row.addEventListener('click', function () {
      state.currentId = c.id;
      state.attachments = [];
      if (isCompact()) state.section = 'chat';
      render();
    });
    wrap.appendChild(row);
    wrap.appendChild(itemMore(function () { convMenu(c); }));
    return wrap;
  }

  /* A per-row menu button, so actions never require opening the item first. */
  function itemMore(onClick) {
    var b = mk('button', 'item-more');
    svgInto(b, 'more', 16);
    b.setAttribute('aria-label', t('nav.options'));
    b.title = t('nav.options');
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      onClick();
    });
    return b;
  }

  function renderProvidersPanel(panel) {
    var head = mk('div', 'panel-head');
    var title = mk('div', 'panel-title');
    title.appendChild(document.createTextNode(t('settings.providers')));
    title.appendChild(mk('span', 'count', String(providerList().length)));
    head.appendChild(title);
    var add = btn('icon-btn', 'plus', 16, t('providers.add'));
    add.addEventListener('click', addProvider);
    head.appendChild(add);
    panel.appendChild(head);

    var body = mk('div', 'panel-body');
    panel.appendChild(body);

    var list = providerList();
    if (!list.length) {
      var empty = mk('div', 'panel-empty');
      empty.appendChild(mk('div', 'pe-inner', t('providers.none')));
      body.appendChild(empty);
    } else {
      var withKey = list.filter(function (p) { return p.type === 'ollama' || !!p.apiKey; });
      var without = list.filter(function (p) { return !(p.type === 'ollama' || !!p.apiKey); });
      if (withKey.length) {
        body.appendChild(mk('div', 'group-label', t('providers.connected')));
        withKey.forEach(function (p) { body.appendChild(provRow(p, true)); });
      }
      if (without.length) {
        body.appendChild(mk('div', 'group-label', t('providers.needsKey')));
        without.forEach(function (p) { body.appendChild(provRow(p, false)); });
      }
    }

    var foot = mk('div', 'panel-foot');
    var b = mk('button', 'btn btn-block');
    var bi = mk('span'); svgInto(bi, 'plus', 15);
    b.appendChild(bi);
    b.appendChild(mk('span', null, t('providers.add')));
    b.addEventListener('click', addProvider);
    foot.appendChild(b);
    panel.appendChild(foot);
  }

  function provRow(p, hasKey) {
    var on = p.id === effectiveProviderId();
    var wrap = mk('div', 'item-row' + (on ? ' on' : ''));
    var row = mk('button', 'prov' + (on ? ' on' : ''));
    row.appendChild(mk('span', 'dot' + (hasKey ? '' : ' off')));
    row.appendChild(mk('span', 'prov-name', p.name));
    row.appendChild(mk('span', 'prov-sub', String((p.models || []).length)));
    row.addEventListener('click', function () { openProvider(p.id); });
    wrap.appendChild(row);
    wrap.appendChild(itemMore(function () { providerMenu(p); }));
    return wrap;
  }

  function renderSettingsPanel(panel) {
    var head = mk('div', 'panel-head');
    head.appendChild(mk('div', 'panel-title', t('nav.settings')));
    panel.appendChild(head);

    var body = mk('div', 'panel-body');
    body.style.paddingTop = '4px';
    panel.appendChild(body);

    var page = effectiveSettingsPage();
    var items = [
      { key: 'preferences', icon: 'palette', label: t('appearance.title') },
      { key: 'export', icon: 'download', label: t('export.title') },
      { key: 'data', icon: 'trash', label: t('prefs.data') }
    ];
    items.forEach(function (it) {
      var row = mk('button', 'sect-row' + (page === it.key ? ' on' : ''));
      var ic = mk('span'); svgInto(ic, it.icon, 17);
      row.appendChild(ic);
      row.appendChild(mk('span', null, it.label));
      row.addEventListener('click', function () { openSettingsPage(it.key); });
      body.appendChild(row);
    });

    var foot = mk('div', 'panel-foot');
    var note = mk('div', 'made');
    note.style.padding = '4px 0 0';
    note.style.textAlign = 'left';
    note.appendChild(document.createTextNode(t('about.madeByPrefix') + ' '));
    note.appendChild(mk('b', null, 'Suryanarayan Panda'));
    foot.appendChild(note);
    panel.appendChild(foot);
  }

  /* ================= view ================= */
  function renderView() {
    var view = $('view');
    view.innerHTML = '';

    if (state.section === 'chat') { renderChatView(view); return; }
    if (state.section === 'chats') { view.appendChild(convListPage()); return; }
    if (state.section === 'models') {
      var pid = effectiveProviderId();
      if (pid) view.appendChild(providerPage(providerById(pid)));
      else view.appendChild(providersListPage());
      return;
    }
    var page = effectiveSettingsPage();
    if (!page) { view.appendChild(settingsListPage()); return; }
    if (page === 'export') view.appendChild(exportPage());
    else if (page === 'data') view.appendChild(dataPage());
    else view.appendChild(preferencesPage());
  }

  /* ---------- chat view ---------- */
  function renderChatView(view) {
    var c = currentConv();
    var path = c ? activePath(c) : [];
    if (!path.length) view.appendChild(emptyState());
    else view.appendChild(buildThread(c, path));
    view.appendChild(buildComposer());
    scrollBottom();
  }

  function buildThread(c, path) {
    var thread = mk('div', 'thread');
    thread.id = 'thread';
    var inner = mk('div', 'thread-inner');
    inner.id = 'threadInner';
    path.forEach(function (n) { inner.appendChild(renderMessage(c, n)); });
    thread.appendChild(inner);
    return thread;
  }

  function emptyState() {
    if (!providerList().length) return welcomeState();
    var box = mk('div', 'thread-empty');
    var inner = mk('div', 'te-inner');
    inner.appendChild(mk('div', 'te-title', t('chat.startTitle')));
    inner.appendChild(mk('p', 'te-sub', t('chat.startHint')));
    box.appendChild(inner);
    return box;
  }

  function welcomeState() {
    var wrap = mk('div', 'welcome');
    var inner = mk('div', 'welcome-inner');

    var greet = mk('h1', 'greeting');
    greet.appendChild(document.createTextNode(t('welcome.greeting')));
    var em = mk('em', null, t('welcome.name'));
    greet.appendChild(em);
    greet.appendChild(document.createTextNode('.'));
    inner.appendChild(greet);
    inner.appendChild(mk('p', 'welcome-sub', t('welcome.sub')));

    var banner = mk('div', 'banner');
    var bi = mk('span', 'b-ico'); svgInto(bi, 'key', 16);
    banner.appendChild(bi);
    var bm = mk('div', 'banner-main');
    bm.appendChild(mk('div', 'banner-title', t('welcome.noProvider')));
    bm.appendChild(mk('div', 'banner-sub', t('welcome.noProviderSub')));
    banner.appendChild(bm);
    var bbtn = mk('button', 'btn btn-primary btn-sm', t('welcome.addProvider'));
    bbtn.addEventListener('click', addProvider);
    banner.appendChild(bbtn);
    inner.appendChild(banner);

    var grid = mk('div', 'sugg');
    [1, 2, 3, 4].forEach(function (i) {
      var item = mk('button', 'sugg-item');
      item.appendChild(mk('div', 'sugg-t', t('welcome.sugg' + i)));
      item.appendChild(mk('div', 'sugg-s', t('welcome.sugg' + i + 'Sub')));
      item.addEventListener('click', function () {
        var inp = $('input');
        if (inp) { inp.value = t('welcome.sugg' + i); inp.focus(); autoGrow(inp); }
      });
      grid.appendChild(item);
    });
    inner.appendChild(grid);

    wrap.appendChild(inner);
    return wrap;
  }

  function renderMessage(c, n) {
    var wrap = mk('div', 'msg ' + (n.role === 'user' ? 'msg-user' : 'msg-ai'));
    wrap.dataset.id = n.id;

    if (n.role === 'user') {
      var col = mk('div', 'user-col');
      var atts = n.attachments || [];
      if (atts.length) {
        var ab = mk('div', 'atts');
        atts.forEach(function (a) {
          if (a.kind === 'image') {
            var im = mk('img'); im.src = a.dataUrl; im.alt = a.name || 'image';
            ab.appendChild(im);
          } else {
            var f = mk('div', 'att-file');
            var fi = mk('span'); svgInto(fi, 'file', 14);
            f.appendChild(fi);
            f.appendChild(mk('span', null, a.name || 'file'));
            ab.appendChild(f);
          }
        });
        col.appendChild(ab);
      }
      col.appendChild(mk('div', 'bubble-user', n.content));

      var sibs = siblingsOf(c, n);
      if (sibs.length > 1 || n.content) {
        var actions = mk('div', 'actions right');
        if (sibs.length > 1) actions.appendChild(verControl(c, n, sibs));
        var copy = actBtn('copy', t('chat.copy'));
        copy.addEventListener('click', function () { copyText(n.content); });
        actions.appendChild(copy);
        var edit = actBtn('edit', t('chat.edit'));
        edit.addEventListener('click', function () { editMessage(c, n); });
        actions.appendChild(edit);
        col.appendChild(actions);
      }
      wrap.appendChild(col);
      return wrap;
    }

    var mark = mk('div', 'ai-mark');
    svgInto(mark, 'sparkle', 18);
    wrap.appendChild(mark);

    var body = mk('div', 'body');
    var prose = mk('div', 'prose');
    prose.innerHTML = n.content ? MD.render(n.content) : typingHtml();
    body.appendChild(prose);

    var sibsA = siblingsOf(c, n);
    if (sibsA.length > 1) {
      body.appendChild(verControl(c, n, sibsA));
      var note = mk('div', 'branch-note');
      var ni = mk('span'); svgInto(ni, 'branch', 13);
      note.appendChild(ni);
      note.appendChild(mk('span', null, t('chat.versionsKept').replace('{n}', sibsA.length)));
      body.appendChild(note);
    }

    var acts = mk('div', 'actions');
    var model = n.model || c.model || '';
    if (model) {
      var tag = mk('span', 'tag', model);
      tag.title = model;
      acts.appendChild(tag);
    }
    var cp = actBtn('copy', t('chat.copy'));
    cp.addEventListener('click', function () { copyText(n.content); });
    acts.appendChild(cp);
    var rg = actBtn('refresh', t('chat.regenerate'));
    rg.addEventListener('click', function () { regenerate(c, n); });
    acts.appendChild(rg);
    body.appendChild(acts);

    wrap.appendChild(body);
    return wrap;
  }

  function typingHtml() { return '<span class="typing"><i></i><i></i><i></i></span>'; }

  function actBtn(name, label) {
    var b = mk('button', 'act');
    var s = mk('span'); svgInto(s, name, 14);
    b.appendChild(s);
    b.appendChild(mk('span', null, label));
    return b;
  }

  function verControl(c, n, sibs) {
    var idx = sibs.indexOf(n);
    var ver = mk('div', 'ver');
    var prev = mk('button');
    svgInto(prev, 'chevL', 13);
    prev.disabled = idx === 0;
    prev.setAttribute('aria-label', t('chat.prevVersion'));
    prev.addEventListener('click', function () { switchVersion(c, n, -1); });
    var next = mk('button');
    svgInto(next, 'chevR', 13);
    next.disabled = idx === sibs.length - 1;
    next.setAttribute('aria-label', t('chat.nextVersion'));
    next.addEventListener('click', function () { switchVersion(c, n, 1); });
    ver.appendChild(prev);
    ver.appendChild(mk('span', null, (idx + 1) + ' / ' + sibs.length));
    ver.appendChild(next);
    return ver;
  }

  function switchVersion(c, n, dir) {
    var leaf = T.switchTo(c, n, dir);
    if (!leaf) return;
    c.leafId = leaf;
    c.updatedAt = Date.now();
    saveConvs();
    render();
  }

  function scrollBottom() {
    var th = $('thread');
    if (th) th.scrollTop = th.scrollHeight;
  }

  function renderThreadOnly() {
    var view = $('view');
    if (!view) return;
    var c = currentConv();
    var path = c ? activePath(c) : [];
    var fresh = path.length ? buildThread(c, path) : emptyState();
    var old = view.querySelector('.thread') || view.querySelector('.thread-empty') || view.querySelector('.welcome');
    if (old) view.replaceChild(fresh, old);
    else view.insertBefore(fresh, view.firstChild);
    scrollBottom();
  }

  /* ---------- composer ---------- */
  function buildComposer() {
    var wrap = mk('div', 'composer');
    var inner = mk('div', 'composer-inner');

    var bar = mk('div', 'attach-bar');
    bar.id = 'attachBar';
    inner.appendChild(bar);

    var hint = mk('div', 'attach-hint hidden');
    hint.id = 'attachHint';
    inner.appendChild(hint);

    var box = mk('div', 'composer-box');
    var attach = btn('attach', 'clip', 18, t('chat.attach'));
    attach.addEventListener('click', function () { $('fileInput').click(); });
    box.appendChild(attach);

    var input = mk('textarea', 'composer-input');
    input.id = 'input';
    input.rows = 1;
    input.placeholder = providerList().length ? t('chat.placeholder') : t('chat.placeholderNoProvider');
    input.addEventListener('input', function () { autoGrow(input); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        var v = input.value;
        input.value = '';
        autoGrow(input);
        sendMessage(v);
      }
    });
    box.appendChild(input);

    var send = btn('send', 'send', 16, t('chat.send'));
    send.id = 'sendBtn';
    send.addEventListener('click', function () {
      var v = input.value;
      input.value = '';
      autoGrow(input);
      sendMessage(v);
    });
    box.appendChild(send);

    var stop = btn('send stop hidden', 'stop', 15, t('chat.stop'));
    stop.id = 'stopBtn';
    stop.addEventListener('click', stopStreaming);
    box.appendChild(stop);

    inner.appendChild(box);
    inner.appendChild(mk('div', 'composer-hint', t('chat.composerHint')));
    wrap.appendChild(inner);

    renderAttachBar();
    setComposerState(state.streaming);
    return wrap;
  }

  function autoGrow(ta) {
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 120) + 'px';
  }
  function setComposerState(streaming) {
    var s = $('sendBtn'), p = $('stopBtn');
    if (s) s.classList.toggle('hidden', streaming);
    if (p) p.classList.toggle('hidden', !streaming);
  }

  /* ---------- conversation list page (compact) ---------- */
  function convListPage() {
    var page = mk('div', 'page');
    var wrap = mk('div', 'wrap');

    var head = mk('div', 'page-head');
    head.appendChild(mk('h1', 'page-title', t('nav.chats')));
    head.appendChild(mk('p', 'page-sub', t('chat.listHint')));
    wrap.appendChild(head);

    var search = mk('div', 'search');
    search.style.marginBottom = '14px';
    var si = mk('span'); svgInto(si, 'search', 15);
    search.appendChild(si);
    var inp = mk('input');
    inp.type = 'search';
    inp.placeholder = t('chat.search');
    inp.value = state.search;
    inp.addEventListener('input', function () {
      state.search = inp.value;
      var body = $('convListBody');
      if (body) fillChatsBody(body);
    });
    search.appendChild(inp);
    wrap.appendChild(search);

    var body = mk('div');
    body.id = 'convListBody';
    wrap.appendChild(body);
    fillChatsBody(body);

    var foot = mk('div');
    foot.style.padding = '18px 0 0';
    var nb = mk('button', 'btn btn-primary btn-block');
    var nbi = mk('span'); svgInto(nbi, 'plus', 15);
    nb.appendChild(nbi);
    nb.appendChild(mk('span', null, t('nav.newChat')));
    nb.addEventListener('click', startNewChat);
    foot.appendChild(nb);
    wrap.appendChild(foot);

    page.appendChild(wrap);
    return page;
  }

  /* ---------- providers ---------- */
  function providersListPage() {
    var page = mk('div', 'page');
    var wrap = mk('div', 'wrap');
    var head = mk('div', 'page-head');
    head.appendChild(mk('h1', 'page-title', t('settings.providers')));
    head.appendChild(mk('p', 'page-sub', t('providers.pageHint')));
    wrap.appendChild(head);

    var list = providerList();
    if (!list.length) {
      wrap.appendChild(mk('p', 'sect-note', t('providers.none')));
    } else {
      list.forEach(function (p) {
        var hasKey = p.type === 'ollama' || !!p.apiKey;
        var row = mk('button', 'row click');
        row.appendChild(mk('span', 'dot' + (hasKey ? '' : ' off')));
        var main = mk('div', 'row-main');
        main.appendChild(mk('div', 'row-title', p.name));
        main.appendChild(mk('div', 'row-sub', hasKey ? t('providers.connected') : t('providers.needsKey')));
        row.appendChild(main);
        row.appendChild(mk('span', 'row-val', (p.models || []).length + ' ' + t('providers.models')));
        row.addEventListener('click', function () { openProvider(p.id); });
        wrap.appendChild(row);
      });
    }

    var addWrap = mk('div');
    addWrap.style.paddingTop = '20px';
    var add = mk('button', 'btn btn-primary btn-block');
    var ai = mk('span'); svgInto(ai, 'plus', 15);
    add.appendChild(ai);
    add.appendChild(mk('span', null, t('providers.add')));
    add.addEventListener('click', addProvider);
    addWrap.appendChild(add);
    wrap.appendChild(addWrap);

    page.appendChild(wrap);
    return page;
  }

  function providerPage(p) {
    if (!p) return providersListPage();
    var page = mk('div', 'page');
    var wrap = mk('div', 'wrap');

    var head = mk('div', 'page-head');
    head.appendChild(mk('h1', 'page-title', t('providers.connection')));
    head.appendChild(mk('p', 'page-sub', t('providers.connectionSub')));
    wrap.appendChild(head);

    /* connection */
    var s1 = mk('div', 'sect');
    s1.style.paddingTop = '0';

    var fieldRow = mk('div', 'field-row');
    var typeField = mk('div', 'field');
    typeField.appendChild(mk('label', 'label', t('providers.type')));
    var sel = mk('select', 'input');
    P.TYPES.forEach(function (ty) {
      var o = mk('option', null, ty.name);
      o.value = ty.id;
      if (ty.id === p.type) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener('change', function () {
      var ty = P.typeById(sel.value);
      p.type = sel.value;
      p.protocol = ty.protocol;
      p.name = ty.name;
      if (ty.baseUrl) p.baseUrl = ty.baseUrl;
      p.models = (ty.models || []).slice();
      saveSettings();
      render();
    });
    typeField.appendChild(sel);
    fieldRow.appendChild(typeField);

    fieldRow.appendChild(textField(t('providers.name'), p.name, function (v) {
      p.name = v || P.typeById(p.type).name;
      saveSettings(); renderPanel(); renderTopbar();
    }, false));
    s1.appendChild(fieldRow);
    s1.appendChild(textField(t('providers.baseUrl'), p.baseUrl, function (v) {
      p.baseUrl = v; saveSettings();
    }, true));
    s1.appendChild(secretField(p));
    wrap.appendChild(s1);

    /* models */
    var s2 = mk('div', 'sect');
    var h2 = mk('div', 'sect-head');
    var h2l = mk('div');
    h2l.appendChild(mk('h2', 'sect-title', t('providers.modelsTitle')));
    h2l.appendChild(mk('p', 'sect-note', t('providers.modelsSub')));
    h2.appendChild(h2l);
    var fetchBtn = mk('button', 'btn btn-sm');
    var fi = mk('span', 'btn-ico'); svgInto(fi, 'refresh', 13);
    fetchBtn.appendChild(fi);
    var flabel = mk('span', null, t('providers.fetchModels'));
    fetchBtn.appendChild(flabel);
    fetchBtn.addEventListener('click', function () { fetchModels(p, fetchBtn, flabel); });
    h2.appendChild(fetchBtn);
    s2.appendChild(h2);

    var models = p.models || [];
    if (!models.length) {
      s2.appendChild(mk('p', 'sect-note', t('providers.noModels')));
    } else {
      models.forEach(function (m) {
        var active = state.settings.activeProviderId === p.id && state.settings.activeModel === m;
        var row = mk('button', 'row click');
        var chk = mk('span', 'check' + (active ? ' on' : ''));
        if (active) svgInto(chk, 'check', 11);
        row.appendChild(chk);
        var main = mk('div', 'row-main');
        main.appendChild(mk('div', 'row-title', m));
        if (active) main.appendChild(mk('div', 'row-sub', t('providers.default')));
        row.appendChild(main);
        if (P.isVisionModel(m)) row.appendChild(mk('span', 'row-val', t('providers.vision')));
        row.addEventListener('click', function () {
          state.settings.activeProviderId = p.id;
          state.settings.activeModel = m;
          var c = currentConv();
          if (c) { c.providerId = p.id; c.model = m; saveConvs(); }
          saveSettings();
          render();
          toast(t('toast.modelSet') + ' ' + m);
        });
        s2.appendChild(row);
      });
    }
    wrap.appendChild(s2);

    /* protocol */
    var s3 = mk('div', 'sect only-wide');
    var h3 = mk('div', 'sect-head');
    var h3l = mk('div');
    h3l.appendChild(mk('h2', 'sect-title', t('providers.protocol')));
    h3l.appendChild(mk('p', 'sect-note', t('providers.protocolSub')));
    h3.appendChild(h3l);
    s3.appendChild(h3);
    var seg = mk('div', 'seg');
    [['openai', t('providers.protoOpenai')], ['anthropic', t('providers.protoAnthropic')], ['google', t('providers.protoGoogle')]]
      .forEach(function (pair) {
        var b = mk('button', (p.protocol || 'openai') === pair[0] ? 'on' : '', pair[1]);
        b.addEventListener('click', function () {
          p.protocol = pair[0];
          saveSettings();
          render();
        });
        seg.appendChild(b);
      });
    s3.appendChild(seg);
    wrap.appendChild(s3);

    var note = mk('div', 'made');
    note.appendChild(document.createTextNode(t('providers.autosave')));
    wrap.appendChild(note);

    page.appendChild(wrap);
    return page;
  }

  function textField(label, value, onChange, mono) {
    var f = mk('div', 'field');
    f.appendChild(mk('label', 'label', label));
    var inp = mk('input', 'input' + (mono ? ' mono' : ''));
    inp.value = value || '';
    inp.addEventListener('change', function () { onChange(inp.value.trim()); });
    f.appendChild(inp);
    return f;
  }

  function secretField(p) {
    var f = mk('div', 'field');
    f.appendChild(mk('label', 'label', t('providers.apiKey')));
    var row = mk('div', 'input-row');
    var inp = mk('input', 'input mono');
    inp.type = 'password';
    inp.value = p.apiKey || '';
    inp.placeholder = t('providers.apiKeyPlaceholder');
    inp.autocomplete = 'off';
    inp.spellcheck = false;
    inp.addEventListener('change', function () {
      p.apiKey = inp.value.trim();
      saveSettings();
      renderPanel();
      renderTopbar();
    });
    row.appendChild(inp);
    var show = mk('button', 'btn btn-ghost', t('providers.reveal'));
    show.addEventListener('click', function () {
      var hidden = inp.type === 'password';
      inp.type = hidden ? 'text' : 'password';
      show.textContent = hidden ? t('providers.hide') : t('providers.reveal');
    });
    row.appendChild(show);
    f.appendChild(row);
    f.appendChild(mk('p', 'help', p.apiKey ? t('providers.keyStored') : t('providers.keyMissing')));
    return f;
  }

  function fetchModels(p, button, label) {
    var base = (p.baseUrl || '').trim();
    if (!base) { toast(t('providers.baseUrl')); return; }
    button.classList.add('loading');
    label.textContent = t('providers.fetching');
    var req = P.buildModels(p);
    httpResult('GET', req.url, req.headers, '', function (status, body) {
      button.classList.remove('loading');
      label.textContent = t('providers.fetchModels');
      if (status >= 200 && status < 300) {
        var models = P.parseModels(p, body);
        if (models.length) {
          p.models = models;
          saveSettings();
          render();
          toast(models.length + ' ' + t('providers.modelsFound'));
        } else toast(t('providers.noModels'));
      } else {
        toast(P.parseError(status, body));
      }
    });
  }

  function addProvider() {
    var ty = P.typeById('openai');
    var p = {
      id: uid(), type: 'openai', name: ty.name, baseUrl: ty.baseUrl,
      apiKey: '', protocol: ty.protocol, models: (ty.models || []).slice()
    };
    state.settings.providers.push(p);
    if (!state.settings.activeProviderId) state.settings.activeProviderId = p.id;
    if (!state.settings.activeModel && p.models.length) state.settings.activeModel = p.models[0];
    saveSettings();
    state.providerId = p.id;
    state.section = 'models';
    render();
    toast(t('providers.added'));
  }

  function deleteProvider(p) {
    if (!p) return;
    confirmDialog(t('confirm.deleteProvider'), function () {
      state.settings.providers = providerList().filter(function (x) { return x.id !== p.id; });
      if (state.settings.activeProviderId === p.id) {
        state.settings.activeProviderId = state.settings.providers.length ? state.settings.providers[0].id : null;
      }
      state.providerId = null;
      saveSettings();
      render();
    });
  }

  /* ---------- settings pages ---------- */
  function settingsListPage() {
    var page = mk('div', 'page');
    var wrap = mk('div', 'wrap');
    var head = mk('div', 'page-head');
    head.appendChild(mk('h1', 'page-title', t('nav.settings')));
    wrap.appendChild(head);

    [['preferences', 'palette', t('appearance.title'), t('settings.appearanceSub')],
     ['export', 'download', t('export.title'), t('export.hintShort')],
     ['data', 'trash', t('prefs.data'), t('data.hint')]].forEach(function (it) {
      var row = mk('button', 'row click');
      var ic = mk('span', 'r-ico');
      ic.style.width = '28px'; ic.style.display = 'grid'; ic.style.color = 'var(--ink-3)';
      svgInto(ic, it[1], 18);
      row.appendChild(ic);
      var main = mk('div', 'row-main');
      main.appendChild(mk('div', 'row-title', it[2]));
      main.appendChild(mk('div', 'row-sub', it[3]));
      row.appendChild(main);
      var ch = mk('span'); svgInto(ch, 'chevR', 16); ch.style.color = 'var(--ink-3)';
      row.appendChild(ch);
      row.addEventListener('click', function () { openSettingsPage(it[0]); });
      wrap.appendChild(row);
    });

    var note = mk('div', 'made');
    note.appendChild(document.createTextNode(t('about.madeByPrefix') + ' '));
    note.appendChild(mk('b', null, 'Suryanarayan Panda'));
    wrap.appendChild(note);

    page.appendChild(wrap);
    return page;
  }

  function preferencesPage() {
    var page = mk('div', 'page');
    var wrap = mk('div', 'wrap');

    var head = mk('div', 'page-head');
    head.appendChild(mk('h1', 'page-title', t('appearance.title')));
    head.appendChild(mk('p', 'page-sub', t('appearance.sub')));
    wrap.appendChild(head);

    /* theme */
    var s1 = mk('div', 'sect');
    s1.style.paddingTop = '0';
    var h1 = mk('div', 'sect-head');
    h1.appendChild(mk('h2', 'sect-title', t('appearance.theme')));
    s1.appendChild(h1);
    var seg = mk('div', 'seg');
    [['system', t('appearance.themeSystem')], ['light', t('appearance.themeLight')], ['dark', t('appearance.themeDark')]]
      .forEach(function (pair) {
        var b = mk('button', state.settings.theme === pair[0] ? 'on' : '', pair[1]);
        b.addEventListener('click', function () {
          state.settings.theme = pair[0];
          saveSettings(); applyTheme(); render();
        });
        seg.appendChild(b);
      });
    s1.appendChild(seg);
    wrap.appendChild(s1);

    /* accent */
    var s2 = mk('div', 'sect');
    var h2 = mk('div', 'sect-head');
    h2.appendChild(mk('h2', 'sect-title', t('appearance.accent')));
    s2.appendChild(h2);
    var sw = mk('div', 'swatches');
    ACCENTS.forEach(function (col) {
      var b = mk('button', 'swatch' + (state.settings.accent === col ? ' on' : ''));
      b.style.background = col;
      b.setAttribute('aria-label', col);
      b.addEventListener('click', function () {
        state.settings.accent = col;
        saveSettings(); applyTheme(); render();
      });
      sw.appendChild(b);
    });
    s2.appendChild(sw);
    wrap.appendChild(s2);

    /* text size */
    var s3 = mk('div', 'sect');
    var h3 = mk('div', 'sect-head');
    h3.appendChild(mk('h2', 'sect-title', t('appearance.fontSize')));
    s3.appendChild(h3);
    var rr = mk('div', 'range-row');
    var a1 = mk('span', null, 'A'); a1.style.fontSize = '12px'; a1.style.color = 'var(--ink-3)';
    rr.appendChild(a1);
    var range = mk('input', 'range');
    range.type = 'range'; range.min = '13'; range.max = '21'; range.step = '1';
    range.value = String(state.settings.fontSize);
    var val = mk('span', 'range-val', state.settings.fontSize + ' px');
    range.addEventListener('input', function () {
      state.settings.fontSize = parseInt(range.value, 10);
      val.textContent = range.value + ' px';
      applyTheme();
    });
    range.addEventListener('change', function () { saveSettings(); });
    rr.appendChild(range);
    var a2 = mk('span', null, 'A'); a2.style.fontSize = '17px'; a2.style.color = 'var(--ink-3)';
    rr.appendChild(a2);
    rr.appendChild(val);
    s3.appendChild(rr);
    wrap.appendChild(s3);

    /* language */
    var s4 = mk('div', 'sect');
    var h4 = mk('div', 'sect-head');
    var h4l = mk('div');
    h4l.appendChild(mk('h2', 'sect-title', t('settings.language')));
    h4l.appendChild(mk('p', 'sect-note', t('language.hint')));
    h4.appendChild(h4l);
    var follow = mk('div');
    follow.style.cssText = 'display:flex;align-items:center;gap:9px;white-space:nowrap;flex:none';
    follow.appendChild(mk('span', null, t('language.followSystem')));
    follow.lastChild.style.fontSize = '12.5px';
    follow.lastChild.style.color = 'var(--ink-2)';
    var tg = mk('button', 'toggle' + ((state.settings.language || 'system') === 'system' ? ' on' : ''));
    tg.setAttribute('aria-label', t('language.followSystem'));
    tg.addEventListener('click', function () {
      state.settings.language = (state.settings.language === 'system') ? 'en' : 'system';
      saveSettings(); applyLang(); render();
    });
    follow.appendChild(tg);
    h4.appendChild(follow);
    s4.appendChild(h4);

    var lr = mk('div', 'lang-row');
    LANGS.forEach(function (l) {
      var on = (state.settings.language || 'system') === l.code;
      var b = mk('button', 'lang' + (on ? ' on' : ''), l.name);
      b.addEventListener('click', function () {
        state.settings.language = l.code;
        saveSettings(); applyLang(); render();
      });
      lr.appendChild(b);
    });
    s4.appendChild(lr);
    wrap.appendChild(s4);

    /* system prompt */
    var s5 = mk('div', 'sect');
    var h5 = mk('div', 'sect-head');
    var h5l = mk('div');
    h5l.appendChild(mk('h2', 'sect-title', t('settings.systemPrompt')));
    h5l.appendChild(mk('p', 'sect-note', t('prompt.hint')));
    h5.appendChild(h5l);
    s5.appendChild(h5);
    var ta = mk('textarea', 'input');
    ta.style.height = 'auto';
    ta.style.minHeight = '84px';
    ta.style.padding = '10px 12px';
    ta.style.lineHeight = '1.55';
    ta.style.resize = 'vertical';
    ta.value = state.settings.systemPrompt || '';
    ta.placeholder = t('prompt.placeholder');
    ta.addEventListener('change', function () {
      state.settings.systemPrompt = ta.value;
      saveSettings();
      toast(t('toast.saved'));
    });
    s5.appendChild(ta);
    wrap.appendChild(s5);

    page.appendChild(wrap);
    return page;
  }

  function exportPage() {
    var page = mk('div', 'page');
    page.style.paddingBottom = '8px';
    var wrap = mk('div', 'wrap');

    var head = mk('div', 'page-head');
    head.appendChild(mk('h1', 'page-title', t('export.title')));
    head.appendChild(mk('p', 'page-sub', t('export.hint')));
    wrap.appendChild(head);

    var all = sortedConvs();
    var selectedCount = Object.keys(state.exportSel).filter(function (k) { return state.exportSel[k]; }).length;

    var toolbar = mk('div');
    toolbar.style.cssText = 'display:flex;align-items:center;gap:11px;padding-bottom:4px';
    var allOn = all.length > 0 && selectedCount === all.length;
    var allBox = mk('button', 'check' + (allOn ? ' on' : ''));
    if (allOn) svgInto(allBox, 'check', 11);
    allBox.addEventListener('click', function () {
      var on = !(selectedCount === all.length && all.length > 0);
      state.exportSel = {};
      if (on) all.forEach(function (c) { state.exportSel[c.id] = true; });
      render();
    });
    toolbar.appendChild(allBox);
    var tl = mk('span');
    tl.style.cssText = 'font-size:13px;color:var(--ink-2);flex:1';
    tl.appendChild(document.createTextNode(t('export.selectAll') + ' '));
    var cnt = mk('span', null, '· ' + all.length + ' ' + t('export.chats'));
    cnt.style.color = 'var(--ink-3)';
    tl.appendChild(cnt);
    toolbar.appendChild(tl);
    var newest = mk('span', null, t('export.newest'));
    newest.style.cssText = 'font-size:12px;color:var(--ink-3)';
    toolbar.appendChild(newest);
    wrap.appendChild(toolbar);

    if (!all.length) {
      wrap.appendChild(mk('p', 'sect-note', t('chat.noChats')));
    } else {
      all.slice(0, state.exportLimit).forEach(function (c) {
        var row = mk('button', 'row click');
        var on = !!state.exportSel[c.id];
        var box = mk('span', 'check' + (on ? ' on' : ''));
        if (on) svgInto(box, 'check', 11);
        row.appendChild(box);
        var main = mk('div', 'row-main');
        main.appendChild(mk('div', 'row-title', c.title || t('nav.newChat')));
        main.appendChild(mk('div', 'row-sub', fmtDate(c.updatedAt) + ' · ' + c.nodes.length + ' ' + t('chat.messages')));
        row.appendChild(main);
        row.addEventListener('click', function () {
          if (state.exportSel[c.id]) delete state.exportSel[c.id];
          else state.exportSel[c.id] = true;
          render();
        });
        wrap.appendChild(row);
      });
      if (all.length > state.exportLimit) {
        var more = mk('button', 'load-more');
        var mi = mk('span'); svgInto(mi, 'chevD', 14);
        more.appendChild(mi);
        more.appendChild(mk('span', null, t('nav.loadMore')));
        more.addEventListener('click', function () { state.exportLimit += 10; render(); });
        wrap.appendChild(more);
      }
    }

    page.appendChild(wrap);

    var selbar = mk('div', 'selbar');
    var sc = mk('div', 'selbar-count');
    sc.appendChild(mk('b', null, selectedCount + ' ' + t('export.selected')));
    var selMsgs = state.convs.filter(function (c) { return state.exportSel[c.id]; })
      .reduce(function (a, c) { return a + c.nodes.length; }, 0);
    var span = mk('span', 'only-wide', ' · ' + selMsgs + ' ' + t('chat.messages'));
    sc.appendChild(span);
    selbar.appendChild(sc);

    var cancel = mk('button', 'btn btn-ghost', t('common.cancel'));
    cancel.addEventListener('click', function () { state.exportSel = {}; go('chat'); });
    selbar.appendChild(cancel);

    var go2 = mk('button', 'btn btn-primary');
    var di = mk('span'); svgInto(di, 'download', 14);
    go2.appendChild(di);
    go2.appendChild(mk('span', null, t('export.action')));
    go2.disabled = selectedCount === 0;
    if (selectedCount === 0) go2.style.opacity = '.5';
    go2.addEventListener('click', doExport);
    selbar.appendChild(go2);

    var box = mk('div');
    box.style.cssText = 'display:flex;flex-direction:column;flex:1;min-height:0';
    box.appendChild(page);
    box.appendChild(selbar);
    return box;
  }

  function exportPayload(chats) {
    return {
      app: 'Saathi',
      schema: 1,
      exportedAt: new Date().toISOString(),
      chatCount: chats.length,
      chats: chats.map(function (c) {
        var path = activePath(c).filter(function (n) { return n.role !== 'system'; });
        return {
          id: c.id,
          title: c.title || '',
          createdAt: c.createdAt || null,
          updatedAt: c.updatedAt || null,
          providerId: c.providerId || null,
          model: c.model || null,
          systemPrompt: c.systemPrompt || '',
          messages: path.map(function (n) {
            var m = { role: n.role, content: n.content || '', ts: n.ts || null };
            if (n.model) m.model = n.model;
            if (n.attachments && n.attachments.length) {
              m.attachments = n.attachments.map(function (a) {
                var o = { kind: a.kind, name: a.name || '', mime: a.mime || '' };
                if (a.size != null) o.size = a.size;
                if (a.kind === 'text' && typeof a.text === 'string') o.text = a.text;
                return o;
              });
            }
            return m;
          })
        };
      })
    };
  }

  function doExport() {
    var ids = Object.keys(state.exportSel).filter(function (k) { return state.exportSel[k]; });
    if (!ids.length) { toast(t('export.empty')); return; }
    var picked = state.convs.filter(function (c) { return state.exportSel[c.id]; });
    picked.sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    var json = JSON.stringify(exportPayload(picked), null, 2);
    if (window.Android && window.Android.shareText) window.Android.shareText(json);
    toast(t('export.done'));
    state.exportSel = {};
    go('chat');
  }

  function dataPage() {
    var page = mk('div', 'page');
    var wrap = mk('div', 'wrap');
    var head = mk('div', 'page-head');
    head.appendChild(mk('h1', 'page-title', t('prefs.data')));
    head.appendChild(mk('p', 'page-sub', t('data.hint')));
    wrap.appendChild(head);

    var s1 = mk('div', 'sect');
    var h1 = mk('div', 'sect-head');
    h1.appendChild(mk('h2', 'sect-title', t('data.storage')));
    s1.appendChild(h1);

    var nodes = state.convs.reduce(function (a, c) { return a + c.nodes.length; }, 0);
    [['data.chatsStored', String(state.convs.length)],
     ['data.messagesStored', String(nodes)],
     ['data.providersStored', String(providerList().length)]].forEach(function (pair) {
      var row = mk('div', 'row');
      row.appendChild(mk('div', 'row-main', ''));
      row.firstChild.appendChild(mk('div', 'row-title', t(pair[0])));
      row.appendChild(mk('span', 'row-val', pair[1]));
      s1.appendChild(row);
    });
    s1.appendChild(mk('p', 'help', t('data.localNote')));
    wrap.appendChild(s1);

    var stamp = mk('div', 'made');
    stamp.appendChild(document.createTextNode('Saathi · ' + BUILD));
    wrap.appendChild(stamp);

    var s2 = mk('div', 'sect');
    var h2 = mk('div', 'sect-head');
    h2.appendChild(mk('h2', 'sect-title', t('data.dangerZone')));
    s2.appendChild(h2);
    var clear = mk('button', 'btn btn-danger', t('settings.clearChats'));
    clear.addEventListener('click', function () {
      confirmDialog(t('confirm.clearChats'), function () {
        state.convs = [];
        state.currentId = null;
        state.exportSel = {};
        saveConvs();
        state.section = 'chat';
        render();
        toast(t('toast.saved'));
      });
    });
    s2.appendChild(clear);
    wrap.appendChild(s2);

    page.appendChild(wrap);
    return page;
  }

  /* ================= sending / streaming ================= */
  function contextMessages(c) {
    var path = activePath(c);
    var out = [];
    var budget = 24000;
    for (var i = path.length - 1; i >= 0; i--) {
      var n = path[i];
      if (n.role === 'system') continue;
      var hasAtt = n.attachments && n.attachments.length;
      if (!n.content && !hasAtt) continue;
      budget -= (n.content || '').length;
      if (budget < 0 && out.length) break;
      var m = { role: n.role, content: n.content || '' };
      if (hasAtt) m.attachments = n.attachments;
      out.unshift(m);
    }
    return out;
  }
  function systemPromptFor(c) { return (c && c.systemPrompt) || state.settings.systemPrompt || ''; }

  function sendMessage(text) {
    text = (text || '').trim();
    if (state.streaming) return;
    var atts = state.attachments.slice();
    if (!text && !atts.length) return;
    var c = currentConv() || newConv();
    var node = addNode(c, c.leafId, 'user', text);
    if (atts.length) node.attachments = atts;
    state.attachments = [];
    if (!c.title) {
      var seed = text || (atts.length ? (atts[0].name || '') : '');
      c.title = seed.length > 42 ? seed.slice(0, 42) + '…' : seed;
    }
    saveConvs();
    renderThreadOnly();
    renderAttachBar();
    renderPanel();
    renderTopbar();
    runAssistant(c);
  }

  function runAssistant(c) {
    var provider = effectiveProvider(c);
    var model = effectiveModel(c);
    if (!provider) { toast(t('error.noProvider')); return; }
    if (!model) { toast(t('error.noModel')); return; }
    if (provider.type !== 'ollama' && !provider.apiKey) { toast(t('error.noKey')); return; }

    var node = addNode(c, c.leafId, 'assistant', '');
    node.model = model;
    c.providerId = provider.id;
    c.model = model;
    renderThreadOnly();

    var msgs = contextMessages(c);
    var req = P.buildChat(provider, model, msgs, systemPromptFor(c), true);
    var parser = P.createStreamParser(provider);
    var callId = 'c' + uid();
    state.streaming = true;
    state.activeCall = callId;
    setComposerState(true);

    window.__saathiStream = { node: node, c: c, callId: callId, parser: parser };

    if (window.Android && window.Android.httpStart) {
      window.Android.httpStart(callId, 'POST', req.url, JSON.stringify(req.headers), req.body, true);
    } else {
      toast(t('error.title'));
      finishStreaming();
    }
  }

  function appendToStreaming(text) {
    var s = window.__saathiStream;
    if (!s) return;
    if (text) s.node.content += text;
    var target = document.querySelector('.msg[data-id="' + s.node.id + '"] .prose');
    if (target) {
      target.innerHTML = MD.render(s.node.content) || typingHtml();
      scrollBottom();
    }
  }

  function finishStreaming() {
    var s = window.__saathiStream;
    if (s) { s.c.updatedAt = Date.now(); saveConvs(); }
    state.streaming = false;
    state.activeCall = null;
    window.__saathiStream = null;
    setComposerState(false);
    renderThreadOnly();
    renderPanel();
  }

  function stopStreaming() {
    if (state.activeCall && window.Android) window.Android.httpCancel(state.activeCall);
    var s = window.__saathiStream;
    if (s) { s.c.updatedAt = Date.now(); saveConvs(); }
    state.streaming = false;
    state.activeCall = null;
    window.__saathiStream = null;
    setComposerState(false);
    renderThreadOnly();
    renderPanel();
  }

  function regenerate(c, node) {
    if (state.streaming) return;
    var parentId = node.parentId;
    if (!nodeById(c, parentId)) return;
    c.leafId = parentId;
    runAssistant(c);
  }

  function editMessage(c, node) {
    promptDialog(t('edit.title'), t('msg.you'), node.content, function (val) {
      val = (val || '').trim();
      if (!val) return;
      addNode(c, node.parentId, 'user', val);
      saveConvs();
      render();
      runAssistant(c);
    }, true);
  }

  /* ---------- bridge callbacks ---------- */
  window.__saathiHttpStatus = function () { };
  window.__saathiHttpChunk = function (callId, chunk) {
    var s = window.__saathiStream;
    if (!s || s.callId !== callId) return;
    var events = s.parser.push(chunk);
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (ev.error) { toast(ev.error); continue; }
      if (ev.text) appendToStreaming(ev.text);
    }
  };
  window.__saathiHttpDone = function (callId) {
    var s = window.__saathiStream;
    if (!s || s.callId !== callId) return;
    finishStreaming();
  };
  window.__saathiHttpError = function (callId, msg) {
    var s = window.__saathiStream;
    if (!s || s.callId !== callId) return;
    toast(t('error.title') + ': ' + msg);
    finishStreaming();
  };
  window.__saathiHttpResult = function (callId, status, body) {
    if (window.__saathiPending && window.__saathiPending[callId]) {
      window.__saathiPending[callId](status, body);
      delete window.__saathiPending[callId];
    }
  };
  function httpResult(method, url, headers, body, cb) {
    var callId = 'r' + uid();
    window.__saathiPending = window.__saathiPending || {};
    window.__saathiPending[callId] = cb;
    if (window.Android && window.Android.httpStart) {
      window.Android.httpStart(callId, method, url, JSON.stringify(headers || {}), body || '', false);
    } else {
      delete window.__saathiPending[callId];
      cb(0, '');
    }
  }

  /* ================= attachments ================= */
  var MAX_IMAGE_BYTES = 6 * 1024 * 1024;
  var MAX_TEXT_CHARS = 200000;

  function isTextFile(file) {
    if (file.type && file.type.indexOf('text/') === 0) return true;
    var n = (file.name || '').toLowerCase();
    return /\.(txt|md|markdown|json|csv|log|js|jsx|ts|tsx|py|java|kt|kts|xml|html|htm|css|scss|yml|yaml|sh|bash|sql|ini|toml|c|cpp|cc|h|hpp|rb|go|rs|php|env|conf|cfg|properties)$/.test(n);
  }
  function readAsDataUrl(file) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(r.result); };
      r.onerror = rej;
      r.readAsDataURL(file);
    });
  }
  function readAsText(file) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(r.result); };
      r.onerror = rej;
      r.readAsText(file);
    });
  }
  function addFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    var jobs = [];
    var rejected = false;
    files.forEach(function (f) {
      if (f.type && f.type.indexOf('image/') === 0) {
        if (f.size > MAX_IMAGE_BYTES) { rejected = true; return; }
        jobs.push(readAsDataUrl(f).then(function (url) {
          state.attachments.push({ kind: 'image', name: f.name || 'image', mime: f.type || 'image/png', dataUrl: url, size: f.size });
        }));
      } else if (isTextFile(f)) {
        jobs.push(readAsText(f).then(function (txt) {
          if (txt.length > MAX_TEXT_CHARS) txt = txt.slice(0, MAX_TEXT_CHARS) + '\n…(truncated)';
          state.attachments.push({ kind: 'text', name: f.name || 'file', mime: f.type || 'text/plain', text: txt, size: f.size });
        }));
      } else {
        rejected = true;
      }
    });
    Promise.all(jobs).then(function () {
      renderAttachBar();
      if (rejected) toast(t('chat.attachUnsupported'));
    });
  }

  function renderAttachBar() {
    var bar = $('attachBar');
    if (!bar) return;
    bar.innerHTML = '';
    if (!state.attachments.length) { updateAttachHint(); return; }
    state.attachments.forEach(function (a, i) {
      var chip = mk('div', 'attach-chip');
      if (a.kind === 'image') {
        var im = mk('img'); im.src = a.dataUrl; im.alt = a.name;
        chip.appendChild(im);
      } else {
        var fi = mk('span'); svgInto(fi, 'file', 18);
        chip.appendChild(fi);
      }
      chip.appendChild(mk('span', 'ac-name', a.name));
      var rm = mk('button', 'ac-rm');
      svgInto(rm, 'x', 13);
      rm.setAttribute('aria-label', t('common.remove'));
      rm.addEventListener('click', function () {
        state.attachments.splice(i, 1);
        renderAttachBar();
      });
      chip.appendChild(rm);
      bar.appendChild(chip);
    });
    updateAttachHint();
  }

  function updateAttachHint() {
    var hint = $('attachHint');
    if (!hint) return;
    var hasImg = state.attachments.some(function (a) { return a.kind === 'image'; });
    if (!state.attachments.length) { hint.classList.add('hidden'); hint.textContent = ''; return; }
    var model = effectiveModel(currentConv()) || '';
    if (hasImg && !P.isVisionModel(model)) {
      hint.textContent = t('chat.visionHint');
      hint.classList.add('warn');
      hint.classList.remove('hidden');
    } else {
      hint.classList.add('hidden');
      hint.textContent = '';
    }
  }

  /* ================= dialogs ================= */
  function closeModal() {
    var m = $('modalScrim');
    if (m) m.remove();
  }
  function openModal(build) {
    closeModal();
    var scrim = mk('div', 'modal-scrim');
    scrim.id = 'modalScrim';
    scrim.addEventListener('click', function (e) { if (e.target === scrim) closeModal(); });
    var card = mk('div', 'modal');
    build(card);
    scrim.appendChild(card);
    document.body.appendChild(scrim);
    raf(function () { scrim.classList.add('show'); });
    return card;
  }
  function confirmDialog(msg, onYes) {
    openModal(function (card) {
      var head = mk('div', 'modal-head');
      head.appendChild(mk('div', 'modal-title', t('common.confirm')));
      card.appendChild(head);
      var body = mk('div', 'modal-body');
      body.appendChild(mk('p', 'modal-text', msg));
      card.appendChild(body);
      var foot = mk('div', 'modal-foot');
      var cancel = mk('button', 'btn btn-ghost', t('common.cancel'));
      cancel.addEventListener('click', closeModal);
      foot.appendChild(cancel);
      var yes = mk('button', 'btn btn-primary', t('common.confirm'));
      yes.addEventListener('click', function () { closeModal(); onYes(); });
      foot.appendChild(yes);
      card.appendChild(foot);
    });
  }
  function promptDialog(title, label, value, onSave, multiline) {
    openModal(function (card) {
      var head = mk('div', 'modal-head');
      head.appendChild(mk('div', 'modal-title', title));
      card.appendChild(head);
      var body = mk('div', 'modal-body');
      body.appendChild(mk('label', 'label', label));
      var inp;
      if (multiline) {
        inp = mk('textarea', 'input');
        inp.style.minHeight = '96px';
        inp.style.height = 'auto';
        inp.style.padding = '10px 12px';
        inp.style.resize = 'vertical';
      } else {
        inp = mk('input', 'input');
        inp.type = 'text';
      }
      inp.value = value || '';
      body.appendChild(inp);
      card.appendChild(body);
      var foot = mk('div', 'modal-foot');
      var cancel = mk('button', 'btn btn-ghost', t('common.cancel'));
      cancel.addEventListener('click', closeModal);
      foot.appendChild(cancel);
      var save = mk('button', 'btn btn-primary', t('common.save'));
      save.addEventListener('click', function () { closeModal(); onSave(inp.value); });
      foot.appendChild(save);
      card.appendChild(foot);
      setTimeout(function () { inp.focus(); }, 30);
    });
  }
  function menuDialog(title, items) {
    openModal(function (card) {
      var head = mk('div', 'modal-head');
      head.appendChild(mk('div', 'modal-title', title));
      card.appendChild(head);
      var body = mk('div', 'modal-body');
      body.style.padding = '6px';
      items.forEach(function (it) {
        var b = mk('button', 'menu-item' + (it.danger ? ' danger' : ''));
        var ic = mk('span'); svgInto(ic, it.icon, 17);
        b.appendChild(ic);
        b.appendChild(mk('span', null, it.label));
        b.addEventListener('click', function () { closeModal(); it.action(); });
        body.appendChild(b);
      });
      card.appendChild(body);
    });
  }

  function convMenu(c) {
    menuDialog(c.title || t('nav.newChat'), [
      { icon: 'edit', label: t('nav.rename'), action: function () { renameConv(c); } },
      { icon: 'share', label: t('nav.share'), action: function () { shareConv(c); } },
      { icon: 'trash', label: t('nav.delete'), danger: true, action: function () { deleteConv(c); } }
    ]);
  }
  function providerMenu(p) {
    if (!p) return;
    menuDialog(p.name, [
      { icon: 'trash', label: t('providers.deleteProvider'), danger: true, action: function () { deleteProvider(p); } }
    ]);
  }
  function renameConv(c) {
    promptDialog(t('nav.rename'), t('nav.rename'), c.title, function (v) {
      v = (v || '').trim();
      if (!v) return;
      c.title = v;
      c.updatedAt = Date.now();
      saveConvs();
      render();
    });
  }
  function shareConv(c) {
    var path = activePath(c);
    var txt = path.map(function (n) {
      return (n.role === 'user' ? t('msg.you') : t('msg.assistant')) + ':\n' + n.content;
    }).join('\n\n');
    if (window.Android && window.Android.shareText) window.Android.shareText(txt);
  }
  function deleteConv(c) {
    confirmDialog(t('confirm.deleteChat'), function () {
      state.convs = state.convs.filter(function (x) { return x.id !== c.id; });
      if (state.currentId === c.id) state.currentId = state.convs.length ? sortedConvs()[0].id : null;
      saveConvs();
      render();
    });
  }
  function startNewChat() {
    newConv();
    saveConvs();
    state.attachments = [];
    state.section = 'chat';
    render();
    var inp = $('input');
    if (inp) inp.focus();
  }
  function copyText(text) {
    if (window.Android && window.Android.copyText) window.Android.copyText(text);
    toast(t('toast.copied'));
  }

  /* ================= render ================= */
  function render() {
    document.title = (function () {
      var c = currentConv();
      return (state.section === 'chat' && c && c.title) ? c.title + ' · Saathi' : 'Saathi';
    })();
    renderRail();
    renderTabs();
    renderPanel();
    renderTopbar();
    renderView();
  }

  /* ================= wiring ================= */
  function wire() {
    $('fileInput').addEventListener('change', function (e) {
      addFiles(e.target.files);
      e.target.value = '';
    });

    document.addEventListener('click', function (e) {
      var cp = e.target.closest && e.target.closest('.code-copy');
      if (cp) {
        var code = decodeURIComponent(cp.getAttribute('data-code'));
        copyText(code);
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if ($('modalScrim')) { closeModal(); return; }
      }
    });

    if (window.matchMedia) {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      var fn = function () { if (state.settings.theme === 'system') { applyTheme(); renderRail(); } };
      if (mq.addEventListener) mq.addEventListener('change', fn);
      else if (mq.addListener) mq.addListener(fn);
    }

    var lastCompact = isCompact();
    var resizeTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        var now = isCompact();
        if (now !== lastCompact) { lastCompact = now; render(); }
      }, 120);
    });
  }

  /* back handling for the browser / Android WebView */
  window.Saathi = {
    onBack: function () {
      if ($('modalScrim')) { closeModal(); return true; }
      return goBack();
    }
  };

  /* ================= boot ================= */
  var booted = false;
  function boot() {
    if (booted) return;
    booted = true;
    var stored = readStore('settings', {});
    state.settings = Object.assign(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), stored || {});
    if (!Array.isArray(state.settings.providers)) state.settings.providers = [];
    state.convs = readStore('conversations', []) || [];
    if (!Array.isArray(state.convs)) state.convs = [];

    try {
      state.sysLocale = window.Android ? window.Android.systemLocale() : (navigator.language || 'en');
    } catch (e) { state.sysLocale = navigator.language || 'en'; }

    applyTheme();
    applyLang();

    if (!state.convs.length) newConv();
    else state.currentId = sortedConvs()[0].id;

    wire();
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
