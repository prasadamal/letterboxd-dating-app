const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const exports_ = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/inAppBrowser.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText, { exports: exports_ })
const { inAppBrowserOf, keepsPeopleInside, ownBrowserLink } = exports_
const plain = (value) => (value === null ? null : { ...value })

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 8'

test('links opened inside another app are recognised, by its name where it gives one', () => {
  const inside = {
    [`${IPHONE} Mobile/22F76 Instagram 380.0.0.28.85 (iPhone15,2; iOS 18_5; en_IN; en; scale=3.00; 1179x2556; 736000000)`]: { app: 'Instagram', phone: 'iphone' },
    [`${ANDROID} Build/AP4A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/137.0.0.0 Mobile Safari/537.36 Instagram 380.0.0.45.109 Android (35/15; 420dpi; 1080x2400; Google/google; Pixel 8)`]: { app: 'Instagram', phone: 'android' },
    [`${IPHONE} Mobile/22F76 [FBAN/FBIOS;FBAV/510.0.0.45.90;FBBV/700000000;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.5]`]: { app: 'Facebook', phone: 'iphone' },
    [`${ANDROID} Build/AP4A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/137.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/510.0.0.40.109;]`]: { app: 'Facebook', phone: 'android' },
    [`${IPHONE} Mobile/22F76 [FBAN/MessengerForiOS;FBAV/500.0.0.38.108;FBDV/iPhone15,2]`]: { app: 'Messenger', phone: 'iphone' },
    [`${ANDROID} Build/AP4A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/137.0.0.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/500.0.0.40.109;]`]: { app: 'Messenger', phone: 'android' },
    [`${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1 Snapchat/13.40.0.38 (like Safari/8620.2.4, panda)`]: { app: 'Snapchat', phone: 'iphone' },
    [`${IPHONE} Mobile/15E148 [LinkedInApp]/9.31.1`]: { app: 'LinkedIn', phone: 'iphone' },
    // An app that doesn't say which one it is.
    [`${ANDROID} Build/AP4A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/137.0.0.0 Mobile Safari/537.36`]: { app: null, phone: 'android' },
    [`${IPHONE} Mobile/15E148`]: { app: null, phone: 'iphone' }
  }
  for (const [userAgent, where] of Object.entries(inside)) assert.deepEqual(plain(inAppBrowserOf(userAgent, { touchPoints: 5 })), where, userAgent)
  // An iPad says it is a Mac.
  const ipad = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)'
  assert.deepEqual(plain(inAppBrowserOf(ipad, { touchPoints: 5 })), { app: null, phone: 'iphone' })
})

test('real browsers, computers and the Home Screen keep Google’s button', () => {
  const real = [
    `${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1`,
    `${IPHONE} CriOS/137.0.7151.79 Mobile/15E148 Safari/604.1`,
    `${IPHONE} FxiOS/139.0 Mobile/15E148 Safari/605.1.15`,
    `${IPHONE} Version/18.0 EdgiOS/137.0.3296.52 Mobile/15E148 Safari/604.1`,
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Android 15; Mobile; rv:139.0) Gecko/139.0 Firefox/139.0',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36'
  ]
  for (const userAgent of real) assert.equal(inAppBrowserOf(userAgent, { touchPoints: 5 }), null, userAgent)
  // On the Home Screen an iPhone leaves "Safari" out too; Google works there (lib/googleAuth.web.ts goes to its page).
  assert.equal(inAppBrowserOf(`${IPHONE} Mobile/15E148`, { touchPoints: 5, onHomeScreen: true }), null)
})

test('the way out asks the phone for the same page', () => {
  assert.equal(ownBrowserLink('https://ariyoo.app/twotickets/signup', 'iphone'), 'x-safari-https://ariyoo.app/twotickets/signup')
  assert.equal(
    ownBrowserLink('https://ariyoo.app/twotickets/chat/abc?x=1', 'android'),
    'intent://ariyoo.app/twotickets/chat/abc?x=1#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end'
  )
})

test('on an iPhone, Instagram, Facebook and Threads let no button lead out; their own menu does', () => {
  for (const app of ['Instagram', 'Facebook', 'Threads']) {
    assert.equal(keepsPeopleInside({ app, phone: 'iphone' }), true, app)
    assert.equal(keepsPeopleInside({ app, phone: 'android' }), false, app)
  }
  for (const app of ['Messenger', 'Telegram', 'WhatsApp', null]) assert.equal(keepsPeopleInside({ app, phone: 'iphone' }), false, String(app))
})
