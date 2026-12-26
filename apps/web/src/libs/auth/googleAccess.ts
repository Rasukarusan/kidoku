export function isAllowedEmail(email?: string | null, allowed?: string) {
  const address = email?.trim().toLowerCase()
  if (!address || !allowed) return false
  return allowed
    .split(',')
    .some((entry) => entry.trim().toLowerCase() === address)
}

export function canSignIn(
  provider: string | undefined,
  profile: { email?: string; email_verified?: boolean } | undefined,
  userEmail: string | null | undefined,
  allowed?: string
) {
  return (
    provider === 'google' &&
    profile?.email_verified === true &&
    isAllowedEmail(profile.email, allowed) &&
    profile.email?.toLowerCase() === userEmail?.toLowerCase()
  )
}
