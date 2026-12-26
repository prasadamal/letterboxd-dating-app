import Constants from 'expo-constants'
import * as Updates from 'expo-updates'
import { versionLabel } from './versionLabel'

/** What Settings, feedback and error reports call this copy of the app. */
export const APP_VERSION = versionLabel(String(Constants.expoConfig?.version || ''), Updates)
