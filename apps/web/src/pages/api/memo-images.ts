import { randomUUID } from 'node:crypto'
import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { put } from '@vercel/blob'
import { authOptions } from '@/pages/api/auth/[...nextauth]'
import { memoImageToWebp } from '@/libs/sharp/bufferToWebp'
import {
  IMAGE_SIZE_ERROR,
  MEMO_IMAGE_FORMAT_ERROR,
  isImageTooLarge,
} from '@/utils/imageUpload'

export const config = {
  api: {
    bodyParser: {
      // 3MiB の画像は Base64 で4MiBになる
      sizeLimit: '5mb',
    },
  },
}

/** 感想の文中に差し込む画像をアップロードし、公開URLを返す */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ result: false })
  }
  const session = await getServerSession(req, res, authOptions)
  if (!session) {
    return res
      .status(401)
      .json({ result: false, message: 'ログインしてください' })
  }

  const image: unknown = req.body?.image
  if (isImageTooLarge(image)) {
    return res.status(413).json({ result: false, message: IMAGE_SIZE_ERROR })
  }
  const base64 =
    typeof image === 'string'
      ? /^data:image\/[\w.+-]+;base64,([A-Za-z0-9+/]+={0,2})$/.exec(image)?.[1]
      : undefined

  try {
    const webp = base64
      ? await memoImageToWebp(Buffer.from(base64, 'base64'))
      : null
    if (!webp) {
      return res
        .status(400)
        .json({ result: false, message: MEMO_IMAGE_FORMAT_ERROR })
    }
    const { url } = await put(`memos/${randomUUID()}.webp`, webp, {
      access: 'public',
      contentType: 'image/webp',
    })
    return res.status(200).json({ result: true, url })
  } catch (error) {
    console.error('memo image upload error:', error)
    return res
      .status(500)
      .json({ result: false, message: '画像のアップロードに失敗しました。' })
  }
}
