import { test, expect, backdoorLogin, type Page } from './fixtures'

// 幅の狭いAndroid端末を想定する
test.use({ viewport: { width: 360, height: 740 }, hasTouch: true })

async function expectUsableOnMobile(page: Page, path: string) {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))

  const response = await page.goto(path)
  expect(response?.status()).toBe(200)
  await page.waitForLoadState('networkidle')

  // Layoutがはみ出しを隠すため、ページ全体だけでなくその要素も調べる
  const overflow = await page.evaluate(() =>
    Math.max(
      ...[
        document.documentElement,
        ...document.querySelectorAll('.overflow-x-hidden'),
      ].map((element) => element.scrollWidth - element.clientWidth)
    )
  )
  expect(overflow, '画面の幅からはみ出した長さ(px)').toBeLessThanOrEqual(0)
  expect(errors, '画面で発生したエラー').toEqual([])
}

test.describe('スマホ幅の表示（未ログイン）', () => {
  for (const path of [
    '/',
    '/about',
    '/discover',
    '/comments',
    '/search',
    '/terms',
    '/privacy',
    '/law',
    '/testuser/sheets/本棚',
    '/testuser/sheets/total',
  ]) {
    test(path, async ({ page }) => {
      await expectUsableOnMobile(page, path)
    })
  }
})

test.describe('スマホ幅の表示（ログイン済み）', () => {
  test.beforeEach(async ({ page }) => {
    await backdoorLogin(page)
  })

  for (const path of [
    '/',
    '/testuser/sheets/本棚',
    '/notifications',
    '/report',
    '/settings/profile',
    '/settings/api-tokens',
    '/settings/codex',
    '/settings/mcp',
    '/settings/memo-templates',
  ]) {
    test(path, async ({ page }) => {
      await expectUsableOnMobile(page, path)
      expect(new URL(page.url()).pathname).toBe(encodeURI(path))
    })
  }

  test('本の詳細', async ({ page }) => {
    const res = await page.request.post('/api/graphql', {
      data: { query: '{ books { id } }' },
    })
    const { data } = await res.json()
    await expectUsableOnMobile(page, `/books/${data.books[0].id}`)
  })
})
