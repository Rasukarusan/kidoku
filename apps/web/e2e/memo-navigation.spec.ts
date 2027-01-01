import { test, expect, type Page } from './fixtures'

const SHEET = '/testuser/sheets/本棚'

async function openFirstBook(page: Page) {
  // 本人向けの一覧を読み込み終えるまで待つ（途中で並びが替わるのを避ける）
  const booksLoaded = page.waitForResponse(
    (response) =>
      response.url().includes('/api/graphql') &&
      !!response.request().postData()?.includes('GetBooks')
  )
  await page.goto(SHEET)
  await booksLoaded
  await page.locator('img.drop-shadow-lg').first().dispatchEvent('click')
  const nav = page.getByRole('navigation', { name: '前後の感想' })
  await expect(nav).toBeVisible()
  return {
    nav,
    title: page.getByRole('heading', { level: 1 }),
    prev: nav.getByRole('button', { name: '前へ' }),
    next: nav.getByRole('button', { name: '次へ' }),
  }
}

test.describe('感想を一冊ずつ見返す', () => {
  test('矢印キーで前後の本へ移り、端で止まる', async ({ authedPage: page }) => {
    const { nav, title, prev, next } = await openFirstBook(page)
    await expect(nav).toContainText(/1 \/ \d+/)
    await expect(prev).toBeDisabled()
    const first = await title.innerText()

    await page.keyboard.press('ArrowRight')
    await expect(nav).toContainText(/2 \/ \d+/)
    await expect(title).not.toHaveText(first)

    await page.keyboard.press('ArrowLeft')
    await expect(title).toHaveText(first)
    await page.keyboard.press('ArrowLeft')
    await expect(title).toHaveText(first)

    // ボタンで末尾まで進んでボタンが無効になっても、キーで戻れる
    const total = Number((await nav.innerText()).match(/\/ (\d+)/)![1])
    for (let i = 2; i <= total; i++) {
      await next.click()
      await expect(nav).toContainText(`${i} / ${total}`)
    }
    await expect(next).toBeDisabled()
    await page.keyboard.press('ArrowLeft')
    await expect(nav).toContainText(`${total - 1} / ${total}`)
  })

  test('編集中は矢印キーで本が替わらない', async ({ authedPage: page }) => {
    const { nav, title } = await openFirstBook(page)
    const first = await title.innerText()
    await page.getByRole('button', { name: '本を編集' }).click()
    await expect(page.getByText('本の編集')).toBeVisible()
    await expect(nav).toBeHidden()

    await page.keyboard.press('ArrowRight')
    await expect(page.getByText('本の編集')).toBeVisible()
    page.on('dialog', (dialog) => dialog.accept())
    await page
      .locator('h2', { hasText: '本の編集' })
      .locator('..')
      .getByRole('button')
      .last()
      .click()
    await expect(title).toHaveText(first)
  })

  test.describe('スマホ幅', () => {
    test.use({ viewport: { width: 360, height: 740 }, hasTouch: true })

    test('下のボタンで移り、先頭から表示される', async ({
      authedPage: page,
    }) => {
      const { nav, next, prev } = await openFirstBook(page)
      await expect(next).toBeInViewport({ ratio: 1 })
      await expect(prev).toBeInViewport({ ratio: 1 })

      const scroller = nav.locator('xpath=preceding-sibling::div[1]')
      await scroller.evaluate((element) => {
        // 短い感想でもスクロールできる高さにする
        ;(element.firstElementChild as HTMLElement).style.minHeight = '2000px'
        element.scrollTop = 500
      })
      await next.tap()
      await expect(nav).toContainText(/2 \/ \d+/)
      expect(await scroller.evaluate((element) => element.scrollTop)).toBe(0)
    })
  })
})
