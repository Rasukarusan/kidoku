/** @jest-environment node */
import sharp from 'sharp'
import handler from './memo-images'
import {
  IMAGE_SIZE_ERROR,
  MAX_IMAGE_BYTES,
  MEMO_IMAGE_FORMAT_ERROR,
} from '@/utils/imageUpload'

jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }))
jest.mock('@/pages/api/auth/[...nextauth]', () => ({ authOptions: {} }))
jest.mock('@vercel/blob', () => ({ put: jest.fn() }))

const { getServerSession } = jest.requireMock('next-auth/next')
const { put } = jest.requireMock('@vercel/blob')

const post = async (image: unknown, method = 'POST') => {
  const res = { status: jest.fn(), json: jest.fn(), setHeader: jest.fn() }
  res.status.mockReturnValue(res)
  await handler({ method, body: { image } } as never, res as never)
  return res
}
const dataUrl = (buffer: Buffer, type: string) =>
  `data:${type};base64,${buffer.toString('base64')}`
const jpeg = (width: number, height: number) =>
  sharp({
    create: { width, height, channels: 3, background: '#4488cc' },
  }).jpeg()

beforeEach(() => {
  jest.clearAllMocks()
  getServerSession.mockResolvedValue({ user: { id: 'user-1' } })
  put.mockResolvedValue({ url: 'https://blob.example.com/memos/a.webp' })
})

describe('POST /api/memo-images', () => {
  it('撮影時の向きを反映し、横幅を抑えたメタデータなしのwebpを保存する', async () => {
    const photo = await jpeg(3000, 2000)
      .withMetadata({ orientation: 6 })
      .toBuffer()
    const res = await post(dataUrl(photo, 'image/jpeg'))

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({
      result: true,
      url: 'https://blob.example.com/memos/a.webp',
    })
    const [path, body] = put.mock.calls[0]
    expect(path).toMatch(/^memos\/[\w-]+\.webp$/)
    const saved = await sharp(Buffer.from(body)).metadata()
    expect(saved).toMatchObject({ format: 'webp', width: 1600, height: 2400 })
    expect(saved.exif).toBeUndefined()
  })

  it('小さい画像は拡大しない', async () => {
    await post(dataUrl(await jpeg(300, 200).toBuffer(), 'image/jpeg'))
    const saved = await sharp(Buffer.from(put.mock.calls[0][1])).metadata()
    expect(saved).toMatchObject({ width: 300, height: 200 })
  })

  it('GIFのアニメーションを保つ', async () => {
    const frame = (background: string) =>
      sharp({ create: { width: 20, height: 20, channels: 3, background } })
        .png()
        .toBuffer()
    const gif = await sharp([await frame('#f00'), await frame('#00f')], {
      join: { animated: true },
    })
      .gif()
      .toBuffer()
    await post(dataUrl(gif, 'image/gif'))
    const saved = await sharp(Buffer.from(put.mock.calls[0][1])).metadata()
    expect(saved.pages).toBe(2)
  })

  it('未ログインなら保存しない', async () => {
    getServerSession.mockResolvedValue(null)
    const res = await post(dataUrl(await jpeg(10, 10).toBuffer(), 'image/jpeg'))
    expect(res.status).toHaveBeenCalledWith(401)
    expect(put).not.toHaveBeenCalled()
  })

  it('3MBを超える画像は保存しない', async () => {
    const res = await post(
      dataUrl(Buffer.alloc(MAX_IMAGE_BYTES + 1), 'image/png')
    )
    expect(res.status).toHaveBeenCalledWith(413)
    expect(res.json).toHaveBeenCalledWith({
      result: false,
      message: IMAGE_SIZE_ERROR,
    })
    expect(put).not.toHaveBeenCalled()
  })

  it.each([
    ['画像ではない文字列', 'https://example.com/a.png'],
    ['未指定', undefined],
    ['壊れた画像', dataUrl(Buffer.from('broken'), 'image/png')],
    [
      '画像を名乗るSVG',
      dataUrl(
        Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'
        ),
        'image/png'
      ),
    ],
  ])('%sは保存しない', async (_label, image) => {
    const res = await post(image)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      result: false,
      message: MEMO_IMAGE_FORMAT_ERROR,
    })
    expect(put).not.toHaveBeenCalled()
  })

  it('POST以外は受け付けない', async () => {
    expect((await post(undefined, 'GET')).status).toHaveBeenCalledWith(405)
  })
})
