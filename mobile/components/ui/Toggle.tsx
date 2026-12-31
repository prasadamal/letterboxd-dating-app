import { Platform, Switch } from 'react-native'
import { colors } from '../../lib/theme'

// react-native-web colours a switch's knob with thumbColor only while it is off; on, it was teal beside our coral.
// It is also as large as a phone's: the browser's own is 40 x 20, too small for a thumb.
const webKnob = Platform.OS === 'web' ? { activeThumbColor: '#fff', style: { height: 28 } } : {}

/** An on/off switch in the app's colours, on phones and on the web. */
export function Toggle({ value, onValueChange, disabled, accessibilityLabel }: { value: boolean; onValueChange: (on: boolean) => void; disabled?: boolean; accessibilityLabel: string }) {
  return (
    <Switch
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
      trackColor={{ true: colors.lime, false: colors.cardHigh }}
      thumbColor="#fff"
      {...webKnob}
    />
  )
}
