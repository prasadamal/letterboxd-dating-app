import { forwardRef, type ComponentProps, type ReactNode } from 'react'
import { View, type Pressable as PhonePressable } from 'react-native'
// @ts-expect-error The browser's own one has no types. metro.config.js puts this file in its place everywhere else.
import BrowserPressable from 'react-native-web/dist/exports/Pressable'
import { reachOf } from './reach'

type Props = ComponentProps<typeof PhonePressable>

/**
 * A button that can be hit a little beside it, too. Phones do that by themselves (`hitSlop`), the browser's version leaves
 * it out: an × of 18 points was an × of 18 points under a thumb. An empty child that reaches out takes the touch for it.
 */
const Pressable = forwardRef<unknown, Props>(function Pressable({ hitSlop, children, ...props }, ref) {
  const reach = reachOf(hitSlop)
  if (!reach || props.disabled) return <BrowserPressable ref={ref} {...props}>{children}</BrowserPressable>
  const around = <View key="reach" aria-hidden style={{ position: 'absolute', ...reach }} />
  const inside: Props['children'] = typeof children === 'function' ? (state) => [around, <Kept key="own">{children(state)}</Kept>] : [around, <Kept key="own">{children}</Kept>]
  return <BrowserPressable ref={ref} {...props}>{inside}</BrowserPressable>
})

/** What the button shows, untouched. */
const Kept = ({ children }: { children?: ReactNode }) => children

export default Pressable
