// Shares a view as a picture (for Instagram stories, WhatsApp status…), falling back to plain text when
// the phone can't share files or the capture fails.
import * as Sharing from 'expo-sharing'
import type { RefObject } from 'react'
import { Share, type View } from 'react-native'
import { captureRef } from 'react-native-view-shot'

export async function shareViewAsImage(ref: RefObject<View | null>, { text, title }: { text: string; title: string }) {
  try {
    if (!ref.current) throw new Error('nothing to capture')
    // A tall, crisp picture: 1080 px wide whatever the screen.
    const uri = await captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile', width: 1080 })
    if (!(await Sharing.isAvailableAsync())) throw new Error('file sharing unavailable')
    await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: title, UTI: 'public.png' })
    return 'image' as const
  } catch {
    await Share.share({ message: text }).catch(() => null)
    return 'text' as const
  }
}
