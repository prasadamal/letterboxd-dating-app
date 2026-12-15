// A reload or a link to a screen (for example __BASE__/settings) reaches the site's "not found" page, which
// sends the visitor to __BASE__/?to=<that address>. Put the address back before the app starts, so the app
// opens on that screen.
(function () {
  try {
    var base = '__BASE__';
    var params = new URLSearchParams(location.search);
    var to = params.get('to');
    if (!to) return;
    // Only addresses inside the app, never another site.
    if (to.indexOf(base + '/') !== 0 || to.indexOf('//') !== -1) to = base + '/';
    history.replaceState(null, '', to);
  } catch (e) {
    // Leave the address as it is.
  }
})();
