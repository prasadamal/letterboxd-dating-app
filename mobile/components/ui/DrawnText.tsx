import { Text, type TextProps } from 'react-native'

// Words on something drawn at a fixed size: a paper ticket, a poster, a picture to share, initials in a circle.
// The paper doesn't grow with the phone's text size, so words that did were cut off, also in the shared picture.
export function DrawnText(props: TextProps) {
  return <Text {...props} allowFontScaling={false} />
}
