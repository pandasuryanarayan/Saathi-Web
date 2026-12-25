/* Saathi — build freshness.
 *
 * The page itself is served with a long browser cache (Slate sends
 * `cache-control: public, max-age=31536000`), so a deploy can sit unseen on a
 * device until that cache expires. The versioned `?v=` URLs on the CSS and JS
 * only help once the HTML carrying them is fresh.
 *
 * This asks the server for the current build id and, when it differs from the
 * one baked into this page, reloads once with a cache-busting query. It runs on
 * load and whenever the page becomes visible again — the moment a returning
 * visitor would otherwise be looking at a stale build.
 */
(function () {
  var meta = document.querySelector('meta[name="build"]');
  var build = meta ? meta.content : '';
  if (!build || !window.fetch) return;

  var TRIED = 'saathi:reload-for-build';

  function check() {
    // never interrupt a reply that is still streaming in
    if (window.__saathiStream) return;

    fetch('version.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (v) {
        if (!v || !v.build || v.build === build) return;

        // Reload at most once per build per session, so a proxy that ignores the
        // query string cannot trap the page in a reload loop.
        var tried = null;
        try { tried = sessionStorage.getItem(TRIED); } catch (e) { }
        if (tried === v.build) return;
        try { sessionStorage.setItem(TRIED, v.build); } catch (e) { }

        location.replace(location.pathname + '?v=' + encodeURIComponent(v.build) + location.hash);
      })
      .catch(function () { /* offline — keep the build we have */ });
  }

  check();

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') check();
  });

  window.addEventListener('pageshow', function (e) {
    if (e.persisted) check();   // restored from the back-forward cache
  });
})();
