// Google sends the visitor back here after "Continue with Google" (lib/googleAuth.web.ts). Hand Google's
// answer to TwoTickets on this site. The answer only ever goes to a page on this same site (postMessage to
// this origin, or this site's own storage).
// - In a browser tab, Google's page opened in a pop-up: tell the TwoTickets window, then close.
// - In the Home Screen app, the app itself went to Google's page and noted where it was: go back there.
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
