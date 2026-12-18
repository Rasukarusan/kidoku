import NextAuth from 'next-auth'
import GoogleProvider from 'next-auth/providers/google'
import { PrismaAdapter } from '@next-auth/prisma-adapter'
import type { NextAuthOptions } from 'next-auth'
import type { Adapter } from 'next-auth/adapters'
import { isAllowedEmail, canSignIn } from '@/libs/auth/googleAccess'
import { initUser } from '@/libs/auth/init'
import { randomStr } from '@/utils/string'

const isEdge =
  process.env.NEXT_RUNTIME === 'edge' ||
  process.env.NEXT_PUBLIC_USE_EDGE === 'true'

const prisma = isEdge
  ? require('@/libs/prisma/edge').default
  : require('@/libs/prisma').default

const restricted = process.env.NEXT_PUBLIC_ENABLE_BACKDOOR_LOGIN === 'true'
const adapter = PrismaAdapter(prisma) as Adapter

export const authOptions: NextAuthOptions = {
  adapter: {
    ...adapter,
    async getSessionAndUser(sessionToken) {
      const result = await adapter.getSessionAndUser(sessionToken)
      // 設定変更後は許可対象から外れたセッションも拒否する
      if (
        restricted &&
        !isAllowedEmail(result?.user.email, process.env.BACKDOOR_USER_EMAIL)
      ) {
        return null
      }
      return result
    },
  },
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      authorization: {
        params: {
          prompt: 'select_account',
        },
      },
      profile: async (profile) => {
        // ユーザー名が重複している場合、ランダムな文字列を付与する
        const user = await prisma.user.findUnique({
          where: { name: profile.name },
        })
        return {
          id: profile.sub,
          name: user ? profile.name + '_' + randomStr(4) : profile.name,
          email: profile.email,
          image: profile.picture,
          admin: false,
        }
      },
    }),
  ],
  callbacks: {
    async signIn({ account, profile, user }) {
      if (!restricted) return true
      return canSignIn(
        account?.provider,
        profile,
        user.email,
        process.env.BACKDOOR_USER_EMAIL
      )
    },
    async session({ session, user }) {
      session.user.id = user.id
      session.user.admin = user.admin
      return session
    },
  },
  events: {
    createUser: async (user) => {
      await initUser(user.user)
    },
  },
}
export default NextAuth(authOptions)
