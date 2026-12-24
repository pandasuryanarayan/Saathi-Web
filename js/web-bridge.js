/* Saathi — web bridge.
 *
 * Provides the browser implementation of window.Android using standard web APIs:
 *   storage   -> localStorage (namespaced "saathi:", with quota error reporting)
 *   locale    -> navigator.language
 *   clipboard -> navigator.clipboard (with legacy fallback and result callback)
 *   share     -> Web Share API, else downloaded .txt / .json / .md
 *   HTTP      -> fetch() with streaming line reader, TTFB timeout, structured errors
 *   history   -> Escape + Back button mapped to active modals/popovers/views
 *
 * Load BEFORE js/app.js.
 */
(function () {
  'use strict';

  var PREFIX = 'saathi:';
  var inflight = {};          // callId -> { ctrl, timer, timedOut }
  var DEFAULT_TIMEOUT_MS = 45000;
  var FETCH_TIMEOUT_MS = 25000;

  /* ---------------- storage ---------------- */
  function readStore(key) {
    try { return window.localStorage.getItem(PREFIX + key) || ''; }
    catch (e) { return ''; }
  }

  function writeStore(key, value) {
    try {
      window.localStorage.setItem(PREFIX + key, String(value));
      return { ok: true };
    } catch (e) {
      var name = (e && e.name) || '';
      var code = e && e.code;
      var quota = name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        code === 22 || code === 1014 || /quota/i.test((e && e.message) || '');
      return {
        ok: false,
        quota: quota,
        error: quota
          ? 'Browser storage is full. Export older chats or remove large image attachments.'
          : 'Could not save to browser storage (private mode or storage blocked).'
      };
    }
  }

  function deleteStore(key) {
    try {
      window.localStorage.removeItem(PREFIX + key);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: (e && e.message) || 'Delete failed' };
    }
  }

  function storageStats() {
    var totalBytes = 0;
    var keys = {};
    try {
      for (var i = 0; i < window.localStorage.length; i++) {
        var k = window.localStorage.key(i);
        if (!k || k.indexOf(PREFIX) !== 0) continue;
        var v = window.localStorage.getItem(k) || '';
        var bytes = (k.length + v.length) * 2; // UTF-16 code units approximation
        keys[k.slice(PREFIX.length)] = bytes;
        totalBytes += bytes;
      }
    } catch (e) {
      return { ok: false, totalBytes: 0, limitBytes: 5 * 1024 * 1024, keys: {} };
    }
    return {
      ok: true,
      totalBytes: totalBytes,
      limitBytes: 5 * 1024 * 1024,
      keys: keys
    };
  }

  /* ---------------- clipboard ---------------- */
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  function copyText(text) {
    text = text == null ? '' : String(text);
    if (window.isSecureContext && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(function () { legacyCopy(text); });
    } else {
      legacyCopy(text);
    }
  }

  /* ---------------- share / export ---------------- */
  function downloadFile(text, filename, mime) {
    try {
      var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename || 'saathi-export.txt';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      return true;
    } catch (e) {
      return false;
    }
  }

  function isExportPayload(text) {
    if (!text || text.charAt(0) !== '{') return false;
    try {
      var o = JSON.parse(text);
      return !!(o && o.app === 'Saathi' && o.schema &&
        Object.prototype.toString.call(o.chats) === '[object Array]');
    } catch (e) {
      return false;
    }
  }

  function shareText(text) {
    text = text == null ? '' : String(text);

    if (isExportPayload(text)) {
      var stamp = new Date().toISOString().slice(0, 10);
      if (downloadFile(text, 'saathi-chats-' + stamp + '.json', 'application/json;charset=utf-8')) return;
    }

    if (navigator.share) {
      navigator.share({ title: 'Saathi', text: text }).catch(function () { });
      return;
    }
    downloadFile(text, 'saathi-chat.txt', 'text/plain;charset=utf-8');
  }

  /* ---------------- toast fallback ---------------- */
  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = String(msg == null ? '' : msg);
    el.classList.add('show');
    clearTimeout(el._bridgeT);
    el._bridgeT = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  /* ---------------- HTTP + streaming ---------------- */
  function hasHeader(headers, name) {
    var lower = name.toLowerCase();
    for (var k in headers) {
      if (Object.prototype.hasOwnProperty.call(headers, k) && k.toLowerCase() === lower) return true;
    }
    return false;
  }

  function stripHtml(raw) {
    return String(raw || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function httpLabel(status) {
    var map = {
      400: 'Bad Request',
      401: 'Unauthorized',
      403: 'Forbidden',
      404: 'Not Found',
      408: 'Request Timeout',
      413: 'Payload Too Large',
      422: 'Unprocessable Entity',
      429: 'Too Many Requests',
      500: 'Internal Server Error',
      502: 'Bad Gateway',
      503: 'Service Unavailable',
      504: 'Gateway Timeout'
    };
    return map[status] ? ('HTTP ' + status + ' ' + map[status]) : ('HTTP ' + status);
  }

  function errorMessage(status, text) {
    var msg = '';
    var raw = String(text || '');
    try {
      var j = JSON.parse(raw);
      if (Array.isArray(j) && j[0] && j[0].error) {
        msg = j[0].error.message || j[0].error.status || '';
      } else if (typeof j.error === 'string') {
        msg = j.error;
      } else if (j.error && typeof j.error === 'object') {
        msg = j.error.message || j.error.status || j.error.type || '';
      } else if (j.message) {
        msg = j.message;
      } else if (j.detail) {
        msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail);
      }
    } catch (e) {
      if (/<[a-z][\s\S]*>/i.test(raw)) {
        msg = stripHtml(raw).slice(0, 220);
      } else {
        msg = raw.trim().slice(0, 300);
      }
    }
    if (!msg) msg = httpLabel(status);
    return msg;
  }

  function clearEntry(callId) {
    var entry = inflight[callId];
    if (entry && entry.timer) clearTimeout(entry.timer);
    delete inflight[callId];
    return entry;
  }

  function httpStart(callId, method, url, headersJson, body, stream) {
    method = (method || 'GET').toUpperCase();
    var headers = {};
    if (headersJson) {
      try { headers = JSON.parse(headersJson) || {}; } catch (e) { headers = {}; }
    }

    if (!url || !/^https?:\/\//i.test(url)) {
      if (window.__saathiHttpError) {
        window.__saathiHttpError(callId, 'Invalid endpoint URL. It must start with http:// or https://.', 0);
      } else if (window.__saathiHttpResult) {
        window.__saathiHttpResult(callId, 0, 'Invalid endpoint URL. It must start with http:// or https://.');
      }
      return;
    }

    // Anthropic requires this header for direct browser calls.
    if (/^https?:\/\/api\.anthropic\.com/i.test(url) &&
        !hasHeader(headers, 'anthropic-dangerous-direct-browser-access')) {
      headers['anthropic-dangerous-direct-browser-access'] = 'true';
    }

    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    var entry = { ctrl: ctrl, timer: null, timedOut: false, aborted: false };
    var timeoutMs = stream ? DEFAULT_TIMEOUT_MS : FETCH_TIMEOUT_MS;
    if (ctrl) {
      entry.timer = setTimeout(function () {
        entry.timedOut = true;
        try { ctrl.abort(); } catch (e) { }
      }, timeoutMs);
    }
    inflight[callId] = entry;

    var opts = { method: method, headers: headers, cache: 'no-store' };
    if (ctrl) opts.signal = ctrl.signal;
    if (body && method !== 'GET' && method !== 'HEAD') opts.body = body;

    fetch(url, opts).then(function (res) {
      if (entry.timer) { clearTimeout(entry.timer); entry.timer = null; }

      if (stream && res.ok && res.body && res.body.getReader) {
        if (window.__saathiHttpStatus) window.__saathiHttpStatus(callId, res.status);
        var reader = res.body.getReader();
        var dec = new TextDecoder('utf-8');
        var buf = '';

        var pump = function () {
          return reader.read().then(function (r) {
            if (entry.aborted) return;
            if (r.done) {
              buf += dec.decode();
              if (buf.length && window.__saathiHttpChunk) window.__saathiHttpChunk(callId, buf);
              buf = '';
              clearEntry(callId);
              if (window.__saathiHttpDone) window.__saathiHttpDone(callId);
              return;
            }
            buf += dec.decode(r.value, { stream: true });
            var idx;
            while ((idx = buf.indexOf('\n')) >= 0) {
              var line = buf.slice(0, idx);
              buf = buf.slice(idx + 1);
              if (window.__saathiHttpChunk) window.__saathiHttpChunk(callId, line + '\n');
            }
            return pump();
          });
        };
        return pump();
      }

      return res.text().then(function (text) {
        clearEntry(callId);
        if (entry.aborted) return;
        if (stream && !res.ok) {
          if (window.__saathiHttpError) window.__saathiHttpError(callId, errorMessage(res.status, text), res.status);
          return;
        }
        if (stream && res.ok) {
          // Non-streaming fallback body from an endpoint that ignored stream:true
          if (window.__saathiHttpStatus) window.__saathiHttpStatus(callId, res.status);
          if (text && window.__saathiHttpChunk) window.__saathiHttpChunk(callId, text + '\n');
          if (window.__saathiHttpDone) window.__saathiHttpDone(callId);
          return;
        }
        if (window.__saathiHttpResult) window.__saathiHttpResult(callId, res.status, text);
      });
    }).catch(function (err) {
      var prev = clearEntry(callId);
      if (prev && prev.aborted && !prev.timedOut) return; // User clicked Stop

      var msg = (err && err.message) || String(err);
      var status = 0;

      if (prev && prev.timedOut) {
        status = 408;
        msg = 'Request timed out after ' + Math.round(timeoutMs / 1000) + 's. The endpoint took too long to respond.';
      } else if (err && err.name === 'AbortError') {
        return;
      } else if (/Failed to fetch|NetworkError|Load failed|Network request failed/i.test(msg)) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          msg = 'You appear to be offline. Check your internet connection and try again.';
        } else if (window.location && window.location.protocol === 'https:' && /^http:\/\//i.test(url)) {
          msg = 'Blocked as mixed content: this HTTPS page cannot call an HTTP endpoint (' + url + ').';
        } else {
          msg = 'Could not reach this endpoint from the browser. It may be offline, blocked by CORS, or the URL / API key may be wrong.';
        }
      }

      if (stream) {
        if (window.__saathiHttpError) window.__saathiHttpError(callId, msg, status);
      } else if (window.__saathiHttpResult) {
        window.__saathiHttpResult(callId, status, msg);
      } else if (window.__saathiHttpError) {
        window.__saathiHttpError(callId, msg, status);
      }
    });
  }

  function httpCancel(callId) {
    var entry = inflight[callId];
    if (entry) {
      entry.aborted = true;
      if (entry.timer) clearTimeout(entry.timer);
      if (entry.ctrl) {
        try { entry.ctrl.abort(); } catch (e) { }
      }
    }
    delete inflight[callId];
  }

  /* ---------------- the bridge object ---------------- */
  window.Android = {
    systemLocale: function () { return navigator.language || 'en'; },
    readStore: readStore,
    writeStore: writeStore,
    deleteStore: deleteStore,
    storageStats: storageStats,
    copyText: copyText,
    shareText: shareText,
    downloadFile: downloadFile,
    toast: toast,
    httpStart: httpStart,
    httpCancel: httpCancel,
    isOnline: function () { return typeof navigator === 'undefined' || navigator.onLine !== false; }
  };

  /* ---------------- browser chrome: Back button + Esc ---------------- */
  function appBack() {
    if (window.Saathi && typeof window.Saathi.onBack === 'function') return window.Saathi.onBack();
    return false;
  }

  function wire() {
    var depth = 0;
    var suppress = false;

    window.addEventListener('popstate', function () {
      if (depth <= 0) return;
      depth--;
      suppress = true;
      appBack();
      setTimeout(function () { suppress = false; }, 0);
    });

    function hasOpenLayer() {
      return !!(document.getElementById('modalScrim') ||
                document.getElementById('cmdPalette') ||
                document.getElementById('lightbox') ||
                document.getElementById('modelPopover'));
    }

    var wasOpen = hasOpenLayer();
    var scheduled = false;
    function reconcile() {
      scheduled = false;
      var open = hasOpenLayer();
      if (!suppress) {
        if (open && !wasOpen) {
          depth++;
          try { history.pushState({ saathi: depth }, ''); } catch (e) { }
        } else if (!open && wasOpen && depth > 0) {
          depth--;
        }
      }
      wasOpen = open;
    }

    function schedule() {
      if (scheduled) return;
      scheduled = true;
      (window.requestAnimationFrame || function (fn) { setTimeout(fn, 16); })(reconcile);
    }

    if (typeof MutationObserver !== 'undefined') {
      var mo = new MutationObserver(schedule);
      mo.observe(document.body, { childList: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
