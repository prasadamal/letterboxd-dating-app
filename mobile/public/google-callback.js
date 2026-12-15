// Google sends the visitor back here after "Continue with Google" (lib/googleAuth.web.ts opened it in a
// pop-up). Hand Google's answer to the TwoTickets window on this site, then close. The answer only ever
// goes to a page on this same site (postMessage to this origin, or this site's own storage).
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
