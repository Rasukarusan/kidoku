import { test as base, expect, type Page } from '@playwright/test'
import { installTestSession } from './testSession'

async function loginForTest(page: Page) {
  await installTestSession(page, process.env.BASE_URL)
}

/** 認証済みページを提供するフィクスチャ */
export const test = base.extend<{ authedPage: Page }>({
  authedPage: async ({ page }, use) => {
    await loginForTest(page)
    await use(page)
  },
})

export { expect, loginForTest, type Page }
