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
