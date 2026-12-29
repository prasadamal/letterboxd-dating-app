// What only the iPhone app needs from the app config. app.config.js adds it when TWOTICKETS_IPHONE is "1", which every
// iPhone build in eas.json sets ("ios" → "env") and so does the simulator check. It is not in app.json because Android's
// fingerprint covers all of that file: one iPhone line there, and quick updates would stop reaching the Android versions
// people have (docs/production/QUICK_UPDATES.md). tests/iphoneConfig.test.cjs checks both sides.

// Why the app and its libraries use what Apple wants explained; Apple refuses an upload that uses one without saying so.
const ACCESSED = {
  UserDefaults: ['CA92.1'],
  FileTimestamp: ['C617.1', '0A2A.1', '3B52.1'],
  SystemBootTime: ['35F9.1'],
  DiskSpace: ['E174.1', '85F4.1']
}
// Asked by iOS only if the phone's secure storage ever wants Face ID; Apple wants a reason in the app either way.
const PLUGIN_OPTIONS = {
  'expo-secure-store': { faceIDPermission: 'TwoTickets keeps you logged in with the iPhone’s secure storage, which Face ID can protect.' }
}

// "Save Image" in Apple's share sheet, under a result picture: iOS closes an app at once that saves one without a reason.
const INFO = {
  NSPhotoLibraryAddUsageDescription: 'TwoTickets saves a picture to your photos when you choose Save Image.'
}

/** The config with the iPhone's own settings. */
function iphoneConfig(config) {
  return {
    ...config,
    ios: {
      ...config.ios,
      usesAppleSignIn: true,
      infoPlist: { ...config.ios.infoPlist, ...INFO },
      privacyManifests: {
        ...config.ios.privacyManifests,
        NSPrivacyAccessedAPITypes: Object.entries(ACCESSED).map(([kind, reasons]) => ({
          NSPrivacyAccessedAPIType: `NSPrivacyAccessedAPICategory${kind}`,
          NSPrivacyAccessedAPITypeReasons: reasons
        }))
      }
    },
    plugins: config.plugins.map((plugin) => {
      const [name, options] = Array.isArray(plugin) ? plugin : [plugin]
      return PLUGIN_OPTIONS[name] ? [name, { ...options, ...PLUGIN_OPTIONS[name] }] : plugin
    })
  }
}

module.exports = { iphoneConfig }
