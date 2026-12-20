import { Alert } from 'react-native'

// The one question asked wherever a Taste Card is made public (You tab, sharing, Settings).
// Resolves true only when the member taps "Make public".
export function confirmMakePublic(): Promise<boolean> {
  return new Promise((resolve) =>
    Alert.alert(
      'Make your Taste Card public?',
      'Anyone with the link will see your first name, film personality, your four picks, your top genres, how many films you loved and passed on, your best streak and your friend code. Never shown: email, exact location, photo or chats. You can make it private again any time, which turns the link off.',
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Make public', onPress: () => resolve(true) }
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    )
  )
}
