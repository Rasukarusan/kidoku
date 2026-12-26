import { test, expect } from './fixtures'

const IMAGE_URL = '/no-image.png'

test('感想の文中に画像を差し込み、保存後も同じ位置とサイズで表示される', async ({
  authedPage: page,
}) => {
  // 外部ストレージに依存しないよう、アップロードAPIだけ差し替える
  await page.route('**/api/memo-images', (route) =>
    route.fulfill({ json: { result: true, url: IMAGE_URL } })
  )
  const sheetsRes = await page.request.post('/api/graphql', {
    data: { query: '{ sheets { id name } }' },
  })
  const sheet = (await sheetsRes.json()).data.sheets[0]
  const createRes = await page.request.post('/api/books', {
    data: {
      title: 'E2E画像テスト',
      author: '著者',
      category: 'テスト',
      image: IMAGE_URL,
      impression: '◯',
      memo: '前の段落\n\n後の段落',
      isPublicMemo: false,
      finished: '2025-01-01',
      sheet,
    },
  })
  const { bookId } = await createRes.json()

  try {
    await page.goto(`/books/${bookId}`)
    await page.getByLabel('本を編集').click()
    const editor = page.locator('.tiptap')
    await editor.getByText('前の段落').click()
    await editor.press('End')
    await editor.press('Enter')
    await page.keyboard.type('/image')
    const chooser = page.waitForEvent('filechooser')
    await page.getByText('画像をアップロードして差し込む').click()
    await (
      await chooser
    ).setFiles({
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: Buffer.from('image'),
    })
    await expect(editor.locator('img')).toHaveCount(1)
    await editor.locator('img').click()
    await page.getByRole('button', { name: '中', exact: true }).click()
    await page.getByRole('button', { name: '保存する' }).click()

    const memo = page.locator('.memo-content')
    await expect(memo.locator('img')).toHaveAttribute('src', IMAGE_URL)
    await expect(memo.locator('img')).toHaveAttribute('style', /width:\s*50%/)
    const order = await memo
      .locator('p')
      .evaluateAll((elements) =>
        elements.map((element) =>
          element.querySelector('img') ? '画像' : element.textContent
        )
      )
    expect(order).toEqual(['前の段落', '画像', '後の段落'])
  } finally {
    await page.request.delete('/api/books', { data: { id: bookId } })
  }
})

test.describe('スマホ', () => {
  test.use({ hasTouch: true, viewport: { width: 412, height: 480 } })

  test('画面より縦に長い画像でも、サイズのボタンが画面内に出る', async ({
    authedPage: page,
  }) => {
    const tallImage = '/e2e-tall-image.svg'
    await page.route(`**${tallImage}`, (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="1200"><rect width="600" height="1200" fill="teal"/></svg>',
      })
    )
    const sheetsRes = await page.request.post('/api/graphql', {
      data: { query: '{ sheets { id name } }' },
    })
    const sheet = (await sheetsRes.json()).data.sheets[0]
    const createRes = await page.request.post('/api/books', {
      data: {
        title: 'E2E縦長画像テスト',
        author: '著者',
        category: 'テスト',
        image: IMAGE_URL,
        impression: '◯',
        memo: `前の段落\n\n![](${tallImage})\n\n後の段落`,
        isPublicMemo: false,
        finished: '2025-01-01',
        sheet,
      },
    })
    const { bookId } = await createRes.json()

    try {
      await page.goto(`/books/${bookId}`)
      await page.getByLabel('本を編集').tap()
      const image = page.locator('.tiptap img')
      await expect
        .poll(async () => (await image.boundingBox())?.height ?? 0)
        .toBeGreaterThan(480)

      // 画像の上端が画面の外に出る位置までスクロールしてからタップする
      await image.evaluate((element) =>
        window.scrollBy(0, element.getBoundingClientRect().top + 150)
      )
      await page.touchscreen.tap(150, 250)

      const medium = page.getByRole('button', { name: '中', exact: true })
      await expect(medium).toBeInViewport({ ratio: 1 })
      await medium.tap()
      await expect(page.locator('.memo-image-frame')).toHaveAttribute(
        'style',
        /width:\s*50%/
      )
    } finally {
      await page.request.delete('/api/books', { data: { id: bookId } })
    }
  })
})
