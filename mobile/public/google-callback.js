// Google sends the visitor back here after "Continue with Google" (lib/googleAuth.web.ts). Hand Google's
// answer to TwoTickets on this site. The answer only ever goes to a page on this same site (postMessage to
// this origin, or this site's own storage).
// - On a computer, Google's page opened in a pop-up: tell the TwoTickets window, then close.
// - On a phone, the web version itself went to Google's page and noted where it was: go back there.
// - From the Android app (lib/googleBrowser.ts; its state starts with "app."): hand the answer to the app. Whoever
//   reads that link can't use it: our server also wants a secret that never leaves the app.
(function () {
  var hash = new URLSearchParams(location.hash.replace(/^#/, ''));
  // Take the answer out of the address bar and the history straight away.
  history.replaceState(null, '', location.pathname);
  var result = {
    type: 'twotickets-google',
    state: hash.get('state') || '',
    idToken: hash.get('id_token') || '',
    error: hash.get('error') || ''
  };
  if (/^app\.[0-9a-f]+$/.test(result.state)) {
    var link = 'twotickets://google-callback?state=' + encodeURIComponent(result.state) + (result.idToken ? '&id_token=' + encodeURIComponent(result.idToken) : '') + (result.error ? '&error=' + encodeURIComponent(result.error) : '');
    var note = document.getElementById('msg');
    var open = document.createElement('a');
    open.href = link;
    open.id = 'open-app';
    open.textContent = 'Back to TwoTickets';
    note.textContent = 'Almost there.';
    note.parentNode.appendChild(open);
    // Usually opens the app by itself; the button is for browsers that wait for a tap.
    location.replace(link);
    return;
  }
  var trip = null;
  try {
    trip = JSON.parse(localStorage.getItem('twotickets_google_redirect') || 'null');
  } catch (e) {}
  var base = '__BASE__';
  if (trip && trip.state === result.state && typeof trip.returnTo === 'string' && trip.returnTo.indexOf(base + '/') === 0 && trip.returnTo.indexOf('//') === -1 && Date.now() - Number(trip.at) < 15 * 60 * 1000) {
    try {
      // Read once by the app and removed there.
      localStorage.setItem('twotickets_google_result', JSON.stringify(result));
      location.replace(trip.returnTo);
      return;
    } catch (e) {}
  }
  var delivered = false;
  try {
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage(result, location.origin);
      delivered = true;
    }
  } catch (e) {}
  try {
    var channel = new BroadcastChannel('twotickets-google');
    channel.postMessage(result);
    channel.close();
  } catch (e) {}
  try {
    // Read once by the app and removed there.
    localStorage.setItem('twotickets_google_result', JSON.stringify(result));
  } catch (e) {}
  var msg = document.getElementById('msg');
  if (msg) msg.textContent = delivered ? 'Done. Going back to TwoTickets…' : 'Done. You can close this window and go back to TwoTickets.';
  setTimeout(function () { window.close(); }, 300);
})();
