/** @jest-environment node */
import { handleMcpRequest } from './protocol'
import { MCP_READ_WRITE_SCOPE } from './scopes'
import { writeTools } from './write-tools'

jest.mock('@/libs/prisma', () => ({
  __esModule: true,
  default: {
    item: { findFirst: jest.fn() },
    collection: { findMany: jest.fn() },
  },
}))
jest.mock('@kidoku/reading-store', () => ({}))
jest.mock('@/libs/graphql/backend-client', () => {
  process.env.NEXTAUTH_SECRET = 'test-secret'
  return {
    ...jest.requireActual('@/libs/graphql/backend-client'),
    graphqlClient: { execute: jest.fn() },
  }
})
const prisma = jest.requireMock('@/libs/prisma').default
const { graphqlClient, GraphQLRequestError } = jest.requireMock(
  '@/libs/graphql/backend-client'
)
const revalidate = jest.fn()
const call = (
  name: string,
  args: Record<string, unknown>,
  scope = MCP_READ_WRITE_SCOPE
) =>
  handleMcpRequest(
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    },
    'owner',
    scope,
    revalidate
  )
const failure = (text: string) => ({
  result: { isError: true, content: [{ text: expect.stringContaining(text) }] },
})
const stored = {
  id: 7,
  itemTypeId: 'book',
  title: '海辺のカフカ',
  category: '小説',
  rating: '◎',
  memo: '最初の感想',
  isPublicMemo: false,
  imageUrl: 'https://example.com/a.jpg',
  attributes: { authors: ['村上春樹'], isbn: '978' },
  collections: [{ collectionId: 3 }],
  logs: [
    {
      id: 11,
      kind: 'read',
      occurredAt: new Date('2026-12-01T00:00:00.000Z'),
      memo: '再読',
      rating: '◯',
    },
  ],
}

beforeEach(() => {
  jest.clearAllMocks()
  revalidate.mockResolvedValue(undefined)
  prisma.item.findFirst.mockResolvedValue(stored)
  prisma.collection.findMany.mockResolvedValue([])
  graphqlClient.execute.mockResolvedValue({
    saveItem: { id: 7, title: '海辺のカフカ', collectionIds: [3] },
    saveItemLog: { id: 11 },
    saveCollection: { id: 4, name: '2027' },
  })
})

test.each(['books:read', 'items:read'])(
  '%s connections neither see nor run write tools',
  async (scope) => {
    const list = JSON.stringify(
      await handleMcpRequest(
        { jsonrpc: '2.0', id: 1, method: 'tools/list' },
        'owner',
        scope
      )
    )
    for (const { name } of writeTools) {
      expect(list).not.toContain(`"${name}"`)
      await expect(call(name, { id: 7 }, scope)).resolves.toMatchObject({
        error: { message: 'items:write scope required' },
      })
    }
    expect(graphqlClient.execute).not.toHaveBeenCalled()
  }
)

test('read-write connections see both kinds of tools, and deletions are marked destructive', async () => {
  const response = (await handleMcpRequest(
    { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    'owner',
    MCP_READ_WRITE_SCOPE
  )) as unknown as {
    result: { tools: { name: string; annotations: object }[] }
  }
  const tools = new Map(
    response.result.tools.map((tool) => [tool.name, tool.annotations])
  )
  expect(tools.get('list_items')).toMatchObject({ readOnlyHint: true })
  for (const name of ['delete_item', 'delete_item_log', 'update_item'])
    expect(tools.get(name)).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
    })
})

test('create_item registers a book for the connected user with a finished date', async () => {
  await call('create_item', {
    title: '新しい本',
    collectionIds: [3],
    attributes: { authors: ['著者'] },
    memo: '感想',
    log: { kind: 'read', date: '2027-01-01' },
  })
  expect(graphqlClient.execute).toHaveBeenCalledWith(
    'owner',
    expect.stringContaining('saveItem'),
    {
      input: {
        itemTypeId: 'book',
        title: '新しい本',
        collectionIds: [3],
        attributes: { authors: ['著者'] },
        memo: '感想',
        initialLog: { kind: 'read', occurredAt: '2027-01-01T00:00:00.000Z' },
      },
    }
  )
  expect(revalidate).toHaveBeenCalledWith('/books/7')
})

test('update_item keeps every field that was not specified', async () => {
  await call('update_item', {
    id: 7,
    rating: '△',
    attributes: { isbn: null },
  })
  expect(prisma.item.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({ where: { userId: 'owner', id: 7 } })
  )
  expect(graphqlClient.execute.mock.calls[0][2]).toEqual({
    input: {
      id: 7,
      itemTypeId: 'book',
      title: '海辺のカフカ',
      category: '小説',
      rating: '△',
      memo: '最初の感想',
      isPublicMemo: false,
      imageUrl: 'https://example.com/a.jpg',
      attributes: { authors: ['村上春樹'] },
      collectionIds: [3],
    },
  })
})

test('appendMemo adds to the memo without losing the existing text', async () => {
  await call('update_item', { id: 7, appendMemo: '追記' })
  expect(graphqlClient.execute.mock.calls[0][2].input.memo).toBe(
    '最初の感想\n\n追記'
  )
})

test('delete_item deletes only when the title matches', async () => {
  await expect(
    call('delete_item', { id: 7, title: '別の本' })
  ).resolves.toMatchObject(failure('海辺のカフカ'))
  expect(graphqlClient.execute).not.toHaveBeenCalled()
  await call('delete_item', { id: 7, title: '海辺のカフカ' })
  expect(graphqlClient.execute).toHaveBeenCalledWith(
    'owner',
    expect.stringContaining('deleteItem'),
    { id: 7 }
  )
  expect(revalidate).toHaveBeenCalledWith('/books/7')
})

test('save_item_log changes only the specified fields of an existing log', async () => {
  await call('save_item_log', { itemId: 7, logId: 11, date: '2026-12-31' })
  expect(graphqlClient.execute.mock.calls[0][2]).toEqual({
    itemId: 7,
    id: 11,
    input: {
      kind: 'read',
      occurredAt: '2026-12-31T00:00:00.000Z',
      memo: '再読',
      rating: '◯',
    },
  })
})

test.each([
  ['update_item', { id: 7, rating: '◎' }],
  ['delete_item', { id: 7, title: '海辺のカフカ' }],
  ['save_item_log', { itemId: 7, kind: 'read', date: '2027-01-01' }],
  ['delete_item_log', { itemId: 7, logId: 11 }],
])('%s does not write to an item the user does not own', async (name, args) => {
  prisma.item.findFirst.mockResolvedValue(null)
  await expect(call(name, args)).resolves.toMatchObject(
    failure('アイテムが見つかりません')
  )
  expect(graphqlClient.execute).not.toHaveBeenCalled()
})

test.each([
  ['create_item', { title: '本' }, 'collectionIds は必須です'],
  ['create_item', { title: ' ', collectionIds: [3] }, 'title は空にできません'],
  ['create_item', { title: '本', collectionIds: [] }, 'collectionIds'],
  ['create_item', { title: '本', collectionIds: ['3'] }, 'collectionIds'],
  ['create_item', { title: '本', collectionIds: [3], rating: '5' }, 'rating'],
  [
    'create_item',
    { title: '本', collectionIds: [3], userId: 'other' },
    'userId は指定できません',
  ],
  [
    'create_item',
    {
      title: '本',
      collectionIds: [3],
      log: { kind: 'read', date: '2027-02-30' },
    },
    '実在する日付',
  ],
  [
    'update_item',
    { id: 7, imageUrl: 'javascript:alert(1)' },
    'imageUrl の形式',
  ],
  ['update_item', { id: 7 }, '変更する項目'],
  ['update_item', { id: 7, memo: 'a', appendMemo: 'b' }, '同時に'],
  ['update_item', { id: 7, memo: 'a'.repeat(100001) }, '100000文字以下'],
  ['update_item', { id: 7, appendMemo: 'a'.repeat(100000) }, '合計'],
  ['save_item_log', { itemId: 7, kind: 'read' }, 'kind と date'],
  ['delete_item_log', { itemId: 7, logId: 99 }, '履歴が見つかりません'],
])('%s rejects %j', async (name, args, message) => {
  await expect(call(name, args)).resolves.toMatchObject(failure(message))
  expect(graphqlClient.execute).not.toHaveBeenCalled()
})

test('create_collection reports an existing name instead of duplicating it', async () => {
  prisma.collection.findMany.mockResolvedValue([
    { id: 3, name: '2026', description: '', _count: { items: 1 } },
  ])
  await expect(
    call('create_collection', { name: ' 2026 ' })
  ).resolves.toMatchObject(failure('ID 3'))
  await call('create_collection', { name: '2027' })
  expect(graphqlClient.execute).toHaveBeenCalledTimes(1)
})

test('backend errors expose input problems but not internal details', async () => {
  const args = { title: '本', collectionIds: [3] }
  graphqlClient.execute.mockRejectedValueOnce(
    new GraphQLRequestError([
      {
        message: 'コレクションが見つかりません',
        extensions: {
          code: 'INTERNAL_SERVER_ERROR',
          originalError: { statusCode: 404 },
        },
      },
    ])
  )
  await expect(call('create_item', args)).resolves.toMatchObject(
    failure('コレクションが見つかりません')
  )
  graphqlClient.execute.mockRejectedValueOnce(
    new GraphQLRequestError([
      {
        message: 'database-secret',
        extensions: { code: 'INTERNAL_SERVER_ERROR' },
      },
    ])
  )
  const result = JSON.stringify(await call('create_item', args))
  expect(result).toContain('保存できませんでした')
  expect(result).not.toContain('database-secret')
})
