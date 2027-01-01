import crypto from 'crypto'

type GraphQLErrorItem = {
  message?: string
  extensions?: { originalError?: { statusCode?: number } }
}

/** バックエンドが返したGraphQLエラー */
export class GraphQLRequestError extends Error {
  constructor(private readonly errors: GraphQLErrorItem[]) {
    super(`GraphQL errors: ${JSON.stringify(errors)}`)
  }

  /**
   * 入力の誤りや対象なしなど、利用者に見せてよいと分類されたメッセージ。
   * NestJSは404のcodeもINTERNAL_SERVER_ERRORにするため、元のステータスで判定する。
   */
  get userMessage(): string | undefined {
    return this.errors.find(({ extensions }) =>
      [400, 404].includes(extensions?.originalError?.statusCode ?? 0)
    )?.message
  }
}

/**
 * NestJS GraphQLバックエンドへのクライアント
 * HMAC-SHA256署名を使用した認証を自動的に行う
 */
export class GraphQLBackendClient {
  private readonly endpoint: string
  private readonly secretKey: string

  constructor(endpoint?: string, secretKey?: string) {
    this.endpoint =
      endpoint ||
      process.env.NESTJS_GRAPHQL_ENDPOINT ||
      'http://localhost:4000/graphql'
    this.secretKey = secretKey || process.env.NEXTAUTH_SECRET || ''

    if (!this.secretKey) {
      throw new Error('NEXTAUTH_SECRET is not configured')
    }
  }

  /**
   * HMAC-SHA256署名を生成
   */
  private generateSignature(
    userId: string,
    isAdmin: boolean,
    timestamp: string
  ): string {
    const signaturePayload = `${userId}:${isAdmin}:${timestamp}`
    return crypto
      .createHmac('sha256', this.secretKey)
      .update(signaturePayload)
      .digest('hex')
  }

  /**
   * GraphQLリクエストを実行（認証付き）
   */
  async execute<T = unknown>(
    userId: string,
    query: string,
    variables?: Record<string, unknown>,
    isAdmin = false
  ): Promise<T> {
    const timestamp = Date.now().toString()
    const signature = this.generateSignature(userId, isAdmin, timestamp)

    const response = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': userId,
        'X-User-Admin': String(isAdmin),
        'X-Timestamp': timestamp,
        'X-Signature': signature,
      },
      body: JSON.stringify({
        query,
        variables,
      }),
    })

    if (!response.ok) {
      const errorText = await response.text()
      console.error('GraphQL request failed:', {
        status: response.status,
        statusText: response.statusText,
        error: errorText,
      })
      throw new Error(`GraphQL request failed: ${response.statusText}`)
    }

    const result = await response.json()

    // GraphQLエラーチェック
    if (result.errors) {
      console.error('GraphQL errors:', result.errors)
      throw new GraphQLRequestError(result.errors)
    }

    return result.data
  }

  /**
   * GraphQLリクエストを実行（認証なし・公開API用）
   */
  async executePublic<T = unknown>(
    query: string,
    variables?: Record<string, unknown>
  ): Promise<T> {
    const response = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query,
        variables,
      }),
    })

    if (!response.ok) {
      const errorText = await response.text()
      console.error('GraphQL request failed:', {
        status: response.status,
        statusText: response.statusText,
        error: errorText,
      })
      throw new Error(`GraphQL request failed: ${response.statusText}`)
    }

    const result = await response.json()

    if (result.errors) {
      console.error('GraphQL errors:', result.errors)
      throw new Error(`GraphQL errors: ${JSON.stringify(result.errors)}`)
    }

    return result.data
  }

  /**
   * バックエンドのRESTエンドポイントへ認証付きPOSTリクエストを実行し、
   * レスポンスをそのまま返す（ストリーミング用途）
   */
  async fetchRest(
    userId: string,
    path: string,
    body: Record<string, unknown>,
    isAdmin = false
  ): Promise<Response> {
    const timestamp = Date.now().toString()
    const signature = this.generateSignature(userId, isAdmin, timestamp)
    const baseUrl = this.endpoint.replace(/\/graphql$/, '')

    return await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': userId,
        'X-User-Admin': String(isAdmin),
        'X-Timestamp': timestamp,
        'X-Signature': signature,
      },
      body: JSON.stringify(body),
    })
  }
}

/**
 * デフォルトクライアントインスタンス
 */
export const graphqlClient = new GraphQLBackendClient()
