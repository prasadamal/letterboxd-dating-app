import type { ImagePickerAsset } from 'expo-image-picker'
import type { PhotoToSend } from './profilePhoto'
import { middleSquare } from './middleSquare'

// Sharp across the whole width of a phone; about 200 KB.
const LONGEST_SIDE = 1080

/**
 * The chosen photo as the server takes it. A browser hands it over as the phone took it: several megabytes, more than
 * the server accepts, with the place it was taken written inside. Drawn again as a small square, only the picture is
 * left (upright too: the browser turns it while drawing).
 */
export async function photoToSend(asset: ImagePickerAsset): Promise<PhotoToSend> {
  const image = new Image()
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve()
    image.onerror = () => reject(new Error('This photo can’t be opened here. Choose a JPEG or PNG photo.'))
    image.src = asset.uri
  }).finally(() => URL.revokeObjectURL(asset.uri))
  const { x, y, side, size } = middleSquare(image.naturalWidth, image.naturalHeight, LONGEST_SIDE)
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const draw = canvas.getContext('2d')
  if (!draw) throw new Error('This photo can’t be opened here. Choose another one.')
  // White behind see-through pictures, which would turn black in a JPEG.
  draw.fillStyle = '#fff'
  draw.fillRect(0, 0, size, size)
  draw.imageSmoothingQuality = 'high'
  draw.drawImage(image, x, y, side, side, 0, 0, size, size)
  const imageBase64 = canvas.toDataURL('image/jpeg', 0.82).split(',')[1]
  // iPhones keep a canvas in memory until it is empty.
  canvas.width = 0
  canvas.height = 0
  if (!imageBase64) throw new Error('This photo can’t be opened here. Choose another one.')
  return { imageBase64, contentType: 'image/jpeg' }
}
