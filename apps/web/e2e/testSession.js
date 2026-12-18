const { randomUUID } = require('node:crypto')
const { PrismaClient } = require('@prisma/client')

// OAuthを実行できないE2E用。ローカルのテストDBだけに短時間のセッションを作る。
async function installTestSession(page, baseURL = 'http://localhost:3000') {
  const url = process.env.DATABASE_URL || 'mysql://dev:pass@localhost:13306/kidoku'
  const local = ['localhost', '127.0.0.1']
  if (
    !local.includes(new URL(url).hostname) ||
    !local.includes(new URL(baseURL).hostname)
  ) {
    throw new Error('Test sessions require a local database and web server')
  }

  const prisma = new PrismaClient({ datasources: { db: { url } } })
  try {
    const sessionToken = randomUUID()
    await prisma.session.create({
      data: {
        sessionToken,
        user: { connect: { email: 'test@example.com' } },
        expires: new Date(Date.now() + 30 * 60 * 1000),
      },
    })
    await page.context().addCookies([
      {
        name: 'next-auth.session-token',
        value: sessionToken,
        url: baseURL,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ])
  } finally {
    await prisma.$disconnect()
  }
}

module.exports = { installTestSession }
