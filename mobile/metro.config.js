// Metro (the bundler) settings. Only for the web version (npm run build:web); phone builds get Expo's own, unchanged.
const path = require('node:path')
const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)

const pressable = path.join('react-native-web', 'dist', 'exports', 'Pressable', 'index.js')
const ours = path.join('lib', 'web', 'pressable.tsx')

config.resolver.resolveRequest = (context, name, platform) => {
  const found = context.resolveRequest(context, name, platform)
  // Every button in the browser: with the touch area it has on a phone (lib/web/pressable.tsx).
  const button = platform === 'web' && found.type === 'sourceFile' && found.filePath.endsWith(pressable)
  return button && !context.originModulePath.endsWith(ours) ? { type: 'sourceFile', filePath: path.join(__dirname, ours) } : found
}

module.exports = config
