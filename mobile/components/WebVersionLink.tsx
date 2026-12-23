import { Linking } from 'react-native'
import { WEB_URL } from '../lib/profileOptions'
import { Button } from './ui'

// Shown when Google's window on the phone didn't get someone in (webVersionHelps in lib/googleAuth): the web version
// signs in through Google's own page, so it works where the phone's window doesn't.
export function WebVersionLink({ page }: { page: 'login' | 'signup' }) {
  return <Button title="Open the web version" icon="globe-outline" variant="secondary" onPress={() => Linking.openURL(`${WEB_URL}/${page}`).catch(() => null)} />
}
