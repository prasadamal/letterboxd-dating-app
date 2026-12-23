import type { ImagePickerAsset } from 'expo-image-picker'

export type PhotoToSend = { imageBase64: string; contentType: 'image/jpeg' | 'image/png' }

/** The chosen photo as the server takes it. A phone's chooser has already cut it square and made it small. */
export async function photoToSend(asset: ImagePickerAsset): Promise<PhotoToSend> {
  if (!asset.base64) throw new Error('This photo can’t be opened. Choose another one.')
  return { imageBase64: asset.base64, contentType: asset.mimeType === 'image/png' ? 'image/png' : 'image/jpeg' }
}
