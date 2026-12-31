// Shares a view as a picture (for Instagram stories, WhatsApp status…), falling back to plain text when
// the phone can't share files or the capture fails. The web version has its own way: shareImage.web.ts.
import * as Sharing from 'expo-sharing'
import type { RefObject } from 'react'
import { Share, type View } from 'react-native'
import { captureRef } from 'react-native-view-shot'

/** 'closed': the share sheet was closed. 'again': the picture is ready, but the browser wants one more tap. (Both web only.) */
export type Shared = 'image' | 'text' | 'closed' | 'again'

export async function shareViewAsImage(ref: RefObject<View | null>, { text, title }: { text: string; title: string; about?: string }): Promise<Shared> {
  try {
    if (!ref.current) throw new Error('nothing to capture')
    // A tall, crisp picture: 1080 px wide whatever the screen.
    const uri = await captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile', width: 1080 })
    if (!(await Sharing.isAvailableAsync())) throw new Error('file sharing unavailable')
    await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: title, UTI: 'public.png' })
    return 'image'
  } catch {
    await Share.share({ message: text }).catch(() => null)
    return 'text'
  }
}
