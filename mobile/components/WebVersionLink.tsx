import { Linking } from 'react-native'
import { WEB_URL } from '../lib/profileOptions'
import { Button } from './ui'

// Shown under GOOGLE_SETUP_MESSAGE: the web version signs in through Google's own page, so it works while
// the phone app's Google set-up is being fixed.
export function WebVersionLink() {
  return <Button title="Open the web version" icon="globe-outline" variant="secondary" onPress={() => Linking.openURL(`${WEB_URL}/login`).catch(() => null)} />
}
