import { canSignIn, isAllowedEmail } from './googleAccess'

describe('Googleログイン制限', () => {
  const email = 'user@example.com'
  const profile = { email, email_verified: true }
  const allowed = 'another@example.com, USER@example.com '

  test('許可リスト内の確認済みアドレスでログインできる', () => {
    expect(canSignIn('google', profile, email, allowed)).toBe(true)
  })

  test('未設定、空欄、部分一致では許可しない', () => {
    expect(isAllowedEmail(email)).toBe(false)
    expect(isAllowedEmail(email, ' , ')).toBe(false)
    expect(isAllowedEmail(email, 'otheruser@example.com')).toBe(false)
    expect(isAllowedEmail(undefined, allowed)).toBe(false)
  })

  test('未確認、別プロバイダー、別ユーザーを拒否する', () => {
    const unverified = { email, email_verified: false }
    expect(canSignIn('google', unverified, email, allowed)).toBe(false)
    expect(canSignIn('google', { email }, email, allowed)).toBe(false)
    expect(canSignIn('backdoor', profile, email, allowed)).toBe(false)
    expect(canSignIn('google', profile, 'another@example.com', allowed)).toBe(
      false
    )
    expect(canSignIn('google', profile, email, 'other@example.com')).toBe(false)
  })
})
