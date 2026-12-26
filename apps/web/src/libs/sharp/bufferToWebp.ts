import sharp from 'sharp'

export const bufferToWebp = async (
  imageBuffer: Buffer | ArrayBuffer
): Promise<ArrayBuffer> => {
  const webp = await sharp(imageBuffer)
    .resize(158)
    .webp({ quality: 90 })
    .toBuffer()
  return toArrayBuffer(webp)
}

const MEMO_IMAGE_FORMATS = ['jpeg', 'png', 'webp', 'gif']
const MEMO_IMAGE_MAX_WIDTH = 1600

/**
 * 感想に差し込む画像をwebpへ変換する。
 * 撮影時の向きを反映し、位置情報などのメタデータは保存しない（sharpの既定動作）。
 * 対応していない形式の場合は null を返す。
 */
export const memoImageToWebp = async (
  imageBuffer: Buffer
): Promise<ArrayBuffer | null> => {
  const { format, pages } = await sharp(imageBuffer)
    .metadata()
    .catch(() => ({ format: undefined, pages: undefined }))
  if (!format || !MEMO_IMAGE_FORMATS.includes(format)) return null

  const animated = (pages ?? 1) > 1
  const image = sharp(imageBuffer, { animated })
  const webp = await (animated ? image : image.rotate())
    .resize({ width: MEMO_IMAGE_MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: 85 })
    .toBuffer()
  return toArrayBuffer(webp)
}

const toArrayBuffer = (webp: Buffer): ArrayBuffer => {
  // Node の Buffer をそのまま渡すと @vercel/blob の put() の body 型と不整合になるため
  // ArrayBuffer に変換して返す
  return webp.buffer.slice(
    webp.byteOffset,
    webp.byteOffset + webp.byteLength
  ) as ArrayBuffer
}
