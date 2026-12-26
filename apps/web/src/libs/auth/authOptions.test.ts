/**
 * @jest-environment node
 */
const getSessionAndUser = jest.fn()

jest.mock('@/libs/prisma', () => ({ __esModule: true, default: {} }))
jest.mock('@next-auth/prisma-adapter', () => ({
  PrismaAdapter: () => ({ getSessionAndUser }),
}))

const email = 'user@example.com'
const found = { session: { sessionToken: 'token' }, user: { id: '1', email } }
const google = {
  account: { provider: 'google' },
  profile: { email, email_verified: true },
  user: { id: '1', email },
}

function loadAuthOptions(enabled: string, allowed: string) {
  process.env.NEXT_PUBLIC_ENABLE_BACKDOOR_LOGIN = enabled
  process.env.BACKDOOR_USER_EMAIL = allowed
  let options
  jest.isolateModules(() => {
    options = require('@/pages/api/auth/[...nextauth]').authOptions
  })
  return options
}

describe('authOptions', () => {
  const original = { ...process.env }

  beforeEach(() => getSessionAndUser.mockResolvedValue(found))
  afterAll(() => {
    process.env = original
  })

  test.each(['true', 'false'])(
    '制限の設定が %s でもログイン方法はGoogleのみ',
    (enabled) => {
      const { providers } = loadAuthOptions(enabled, email)
      expect(providers.map(({ id }) => id)).toEqual(['google'])
    }
  )

  test('制限中は許可リスト内のユーザーだけがログインとセッション利用をできる', async () => {
    const allowed = loadAuthOptions('true', email)
    expect(await allowed.callbacks.signIn(google)).toBe(true)
    expect(await allowed.adapter.getSessionAndUser('token')).toBe(found)

    const denied = loadAuthOptions('true', 'other@example.com')
    expect(await denied.callbacks.signIn(google)).toBe(false)
    expect(await denied.adapter.getSessionAndUser('token')).toBeNull()
  })

  test('制限中に許可リストが空なら全員拒否する', async () => {
    const options = loadAuthOptions('true', '')
    expect(await options.callbacks.signIn(google)).toBe(false)
    expect(await options.adapter.getSessionAndUser('token')).toBeNull()
  })

  test('制限しない環境では許可リストを参照しない', async () => {
    const options = loadAuthOptions('false', '')
    expect(await options.callbacks.signIn(google)).toBe(true)
    expect(await options.adapter.getSessionAndUser('token')).toBe(found)
  })
})
