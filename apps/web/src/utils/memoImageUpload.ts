import {
  IMAGE_SIZE_ERROR,
  MAX_IMAGE_BYTES,
  MEMO_IMAGE_FORMAT_ERROR,
  MEMO_IMAGE_TYPES,
} from './imageUpload'

const SHRINK_MAX_EDGE = 2000
const UPLOAD_ERROR = '画像のアップロードに失敗しました。'

const readAsDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error(UPLOAD_ERROR))
    reader.readAsDataURL(blob)
  })

/**
 * スマホの写真は3MBを超えることが多いため、上限を超える画像は送信前に縮小する。
 * GIFは縮小するとアニメーションが失われるので対象外。
 */
const shrinkIfNeeded = async (file: File): Promise<Blob> => {
  if (file.size <= MAX_IMAGE_BYTES) return file
  if (file.type === 'image/gif') throw new Error(IMAGE_SIZE_ERROR)

  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(MEMO_IMAGE_FORMAT_ERROR)
  })
  const scale = Math.min(
    1,
    SHRINK_MAX_EDGE / Math.max(bitmap.width, bitmap.height)
  )
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext('2d')
  // JPEGは透過を持てないため、透過部分が黒くならないよう白で塗る
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.85)
  )
  if (!blob || blob.size > MAX_IMAGE_BYTES) throw new Error(IMAGE_SIZE_ERROR)
  return blob
}

/** 感想に差し込む画像をアップロードし、公開URLを返す */
export const uploadMemoImage = async (file: File): Promise<string> => {
  if (!MEMO_IMAGE_TYPES.includes(file.type)) {
    throw new Error(MEMO_IMAGE_FORMAT_ERROR)
  }
  const image = await readAsDataUrl(await shrinkIfNeeded(file))
  const response = await fetch('/api/memo-images', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image }),
  }).catch(() => null)
  const result = await response?.json().catch(() => null)
  if (!result?.url) throw new Error(result?.message ?? UPLOAD_ERROR)
  return result.url
}
