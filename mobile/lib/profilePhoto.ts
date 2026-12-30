import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import type { ImagePickerAsset } from 'expo-image-picker'
import { PHOTO_SIDE } from './middleSquare'

export type PhotoToSend = { imageBase64: string; contentType: 'image/jpeg' | 'image/png' }

/**
 * The chosen photo as the server takes it. The chooser cuts it square but leaves it as large as the camera took it: with a
 * 50-megapixel camera more than the server accepts, and megabytes that everyone who sees the small round photo would load.
 * Drawn again at the size a phone shows, it is about 200 KB, and what the camera wrote inside (the place, the time) is gone.
 */
export async function photoToSend(asset: ImagePickerAsset): Promise<PhotoToSend> {
  const context = ImageManipulator.manipulate(asset.uri)
  try {
    // An unknown size counts as large: at worst a small photo is drawn a little larger.
    if (!asset.width || asset.width > PHOTO_SIDE) context.resize({ width: PHOTO_SIDE })
    const image = await context.renderAsync()
    const { base64 } = await image.saveAsync({ base64: true, compress: 0.82, format: SaveFormat.JPEG })
    image.release()
    if (!base64) throw new Error('empty')
    return { imageBase64: base64, contentType: 'image/jpeg' }
  } catch {
    throw new Error('This photo can’t be opened. Choose another one.')
  } finally {
    context.release()
  }
}
