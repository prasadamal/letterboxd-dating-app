// Opens links to a screen (ariyoo.app/twotickets/chat/<id>, /compare/<id>…) without a rule on the host.
//
// ariyoo.app is a static site: an address with no file behind it gets the site's not-found page
// (ariyoo.app/404.html). That page loads this file with data-not-found, and for an address inside the app
// it goes to the app's own page with the address in ?go= (ariyoo.app/twotickets/?go=/chat/<id>).
// The app's page loads this file first too, before the app's code: it puts the address back in the
// address bar, so the app opens that screen. After one visit the offline helper (sw.js) opens every
// address of the app itself, and this file has nothing to do.
(function () {
  var base = '__BASE__';
  var script = document.currentScript;
  var loc = window.location;
  // Screen addresses only: letters, digits, - _ and /. Never a file (a dot) or another site (//).
  var SCREEN = /^\/[A-Za-z0-9_\-/]*$/;

  if (script && script.hasAttribute('data-not-found')) {
    // The site's not-found page. TwoTickets was at /kando for a day, so those links count too.
    var prefixes = [base + '/', '/kando/'];
    for (var i = 0; i < prefixes.length; i++) {
      if (loc.pathname.indexOf(prefixes[i]) !== 0) continue;
      var rest = loc.pathname.slice(prefixes[i].length - 1);
      if (rest === '/' || !SCREEN.test(rest) || rest.indexOf('//') !== -1) return;
      document.documentElement.style.visibility = 'hidden';
      loc.replace(base + '/?go=' + encodeURIComponent(rest + loc.search) + loc.hash);
      return;
    }
    return;
  }

  // The app's page: ?go= from the not-found page puts the screen's address back.
  var match = /[?&]go=([^&#]*)/.exec(loc.search);
  if (!match) return;
  var go = '';
  try {
    go = decodeURIComponent(match[1].replace(/\+/g, ' '));
  } catch (e) {
    go = '';
  }
  var cut = go.indexOf('?');
  var path = cut === -1 ? go : go.slice(0, cut);
  var query = cut === -1 ? '' : go.slice(cut);
  if (!SCREEN.test(path) || path.indexOf('//') !== -1) path = '/';
  try {
    window.history.replaceState(window.history.state, '', base + path + query + loc.hash);
  } catch (e) {
    // Leave the address as it is: the app opens its first screen.
  }
})();
