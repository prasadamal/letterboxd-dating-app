import { Platform } from 'react-native'

// Says whether a photo or file chooser always answers. A phone's does, also when it is closed without a choice, so the
// button behind it can wait. A browser's may not: Safari before iOS 16.4 says nothing then. There the button stays
// usable while the chooser is open, and is busy only once something was chosen; or it never worked again.
export const chooserAlwaysAnswers = Platform.OS !== 'web'
