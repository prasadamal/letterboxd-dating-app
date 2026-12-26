// Runs before the app's code, from index.html (a file of its own, so the page needs no inline script).
// 1. Keeps Chrome's install prompt for the app's "Add to Home Screen" button (lib/installApp.web.ts): the
//    browser offers it as soon as the page loads, often before the app's code has arrived.
// 2. Registers the offline helper (sw.js): the app opens at once from the Home Screen, even offline.
// 3. Updates: a new version downloads in the background and is used the next time the app opens. If the
//    app stays open (iPhone keeps Home Screen apps running for days), it reloads by itself when someone
//    comes back to it after half an hour away. It never shows a reload button: one that popped up in the
//    middle of rating films looked like something had gone wrong.
// 4. If the app's code doesn't arrive, opens the page again, once, and then says so on the launch screen.
(function () {
  var shared = (window.twotickets = window.twotickets || {});
  window.addEventListener('beforeinstallprompt', function (event) {
    shared.installPrompt = event;
    window.dispatchEvent(new Event('twotickets-installprompt'));
  });
  window.addEventListener('appinstalled', function () {
    shared.installPrompt = null;
    shared.installed = true;
    window.dispatchEvent(new Event('twotickets-installprompt'));
  });

  // The code didn't arrive: the connection broke, or an update replaced the file at this very moment.
  // Without this the launch screen would say "Still opening…" forever.
  var REOPENED = 'twotickets_reopened';
  var codeMissing = false;
  window.addEventListener(
    'error',
    function (event) {
      var script = event.target;
      if (script && script.tagName === 'SCRIPT' && script.src.indexOf('/_expo/') >= 0) codeDidNotArrive();
    },
    true
  );
  window.addEventListener('load', function () {
    // Firefox reports a missing file at once, which can be before the line above listens. By now the app's code has
    // run (then __r is there; scripts/build-web.mjs checks that it still sets it), or it never will.
    if (!codeMissing && !window.__r) codeDidNotArrive();
    try {
      if (!codeMissing) sessionStorage.removeItem(REOPENED);
    } catch (error) {}
  });

  function codeDidNotArrive() {
    codeMissing = true;
    var firstTime = false;
    try {
      firstTime = !sessionStorage.getItem(REOPENED);
      sessionStorage.setItem(REOPENED, '1');
    } catch (error) {}
    if (firstTime) setTimeout(reload, 1000);
    else sayItDidNotOpen();
  }

  function reload() {
    location.reload();
  }

  function sayItDidNotOpen() {
    var splash = document.getElementById('tt-splash');
    var line = splash && splash.querySelector('.tt-slow');
    if (!line) return;
    splash.removeAttribute('aria-hidden');
    splash.querySelector('.tt-bar').style.display = 'none';
    line.setAttribute('role', 'alert');
    line.setAttribute('style', 'animation:none;opacity:1');
    line.textContent = 'TwoTickets couldn’t open. Check your internet connection.';
    var again = document.createElement('button');
    again.type = 'button';
    again.textContent = 'Try again';
    again.setAttribute(
      'style',
      'padding:12px 24px;border:0;border-radius:999px;background:#ff715b;color:#17151d;cursor:pointer;' +
        'font:600 16px/1.2 -apple-system,system-ui,"Segoe UI",Roboto,sans-serif'
    );
    again.addEventListener('click', reload);
    line.parentNode.appendChild(again);
  }

  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;

  var base = '__BASE__';
  var registration = null;
  var hadHelper = Boolean(navigator.serviceWorker.controller);
  var updated = false;
  var hiddenAt = 0;
  var lastCheck = Date.now();

  function register() {
    navigator.serviceWorker
      .register(base + '/sw.js', { scope: base + '/', updateViaCache: 'none' })
      .then(function (reg) {
        registration = reg;
      })
      .catch(function () {});
  }
  // After the page has loaded, so the first visit downloads the app before its offline copy.
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register);

  // A new version took over while this page was open (the first install doesn't count).
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (!hadHelper) {
      hadHelper = true;
      return;
    }
    updated = true;
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    if (updated && hiddenAt && Date.now() - hiddenAt > 30 * 60 * 1000) {
      reload();
      return;
    }
    // Back in the app: look for a new version, at most every ten minutes.
    if (registration && Date.now() - lastCheck > 10 * 60 * 1000) {
      lastCheck = Date.now();
      registration.update().catch(function () {});
    }
  });
})();
