import {
  getPersonalItem,
  listPersonalCollections,
} from '@/libs/collections/personal-items'
import {
  GraphQLRequestError,
  graphqlClient,
} from '@/libs/graphql/backend-client'

type Schema = {
  type: 'string' | 'integer' | 'boolean' | 'array' | 'object'
  description?: string
  enum?: string[]
  pattern?: string
  minLength?: number
  maxLength?: number
  minimum?: number
  maximum?: number
  minItems?: number
  maxItems?: number
  items?: Schema
  properties?: Record<string, Schema>
  required?: string[]
  additionalProperties?: boolean
}

const MAX_MEMO_LENGTH = 100000
// GraphQL の Int は符号付き32bit
const idSchema = (description: string): Schema => ({
  type: 'integer',
  minimum: 1,
  maximum: 2147483647,
  description,
})
const memoSchema = (description: string): Schema => ({
  type: 'string',
  maxLength: MAX_MEMO_LENGTH,
  description,
})
const ratingSchema: Schema = {
  type: 'string',
  enum: ['-', '◎', '◯', '△', '✗'],
  description: '評価。「-」は未評価です。',
}
const dateSchema: Schema = {
  type: 'string',
  pattern: '^\\d{4}-\\d{2}-\\d{2}$',
  description: '日付（YYYY-MM-DD）',
}
const kindSchema: Schema = {
  type: 'string',
  minLength: 1,
  maxLength: 40,
  description:
    '履歴の種類。本は read（読了）・purchased（購入）、映画は watched（鑑賞）・purchased（購入）です。',
}
const itemFields: Record<string, Schema> = {
  title: { type: 'string', minLength: 1, maxLength: 100 },
  attributes: {
    type: 'object',
    description:
      '種類ごとの属性。本は authors（著者名の配列）と isbn（文字列）、映画は directors（監督名の配列）・releaseYear（整数）・runtimeMinutes（整数）です。',
  },
  category: { type: 'string', maxLength: 120 },
  rating: ratingSchema,
  isPublicMemo: {
    type: 'boolean',
    description:
      'true にするとメモが他の人にも公開されます。ユーザーが公開を求めたときだけ true にしてください。',
  },
  imageUrl: {
    type: 'string',
    pattern: '^https?://',
    maxLength: 255,
    description: '表紙などの画像URL',
  },
  collectionIds: {
    type: 'array',
    items: idSchema('コレクションのID'),
    minItems: 1,
    maxItems: 100,
    description:
      '所属するコレクション（シート）のID。list_sheets や list_collections で確認できます。',
  },
}
const writeAnnotations = (destructive: boolean, idempotent: boolean) => ({
  readOnlyHint: false,
  destructiveHint: destructive,
  idempotentHint: idempotent,
  openWorldHint: false,
})
const inputSchema = (
  properties: Record<string, Schema>,
  required: string[]
): Schema => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})

export const writeTools = [
  {
    name: 'create_item',
    description:
      '本や映画などのアイテムを登録します。同じものが登録済みでないか、先に list_items で確認してください。読了日などは log で同時に記録できます。',
    inputSchema: inputSchema(
      {
        itemTypeId: {
          type: 'string',
          minLength: 1,
          maxLength: 40,
          description: '種類。book（本、既定）または movie（映画）です。',
        },
        ...itemFields,
        memo: memoSchema('メモ・感想（Markdown）。指定がなければ非公開です。'),
        log: {
          ...inputSchema({ kind: kindSchema, date: dateSchema }, [
            'kind',
            'date',
          ]),
          description: '登録と同時に記録する履歴（読了日など）',
        },
      },
      ['title', 'collectionIds']
    ),
    annotations: writeAnnotations(false, false),
  },
  {
    name: 'update_item',
    description:
      '登録済みのアイテムを変更します。指定した項目だけが変わります。同じアイテムへの変更は1回の呼び出しにまとめてください。',
    inputSchema: inputSchema(
      {
        id: idSchema('アイテムのID。本は list_books のIDも使えます。'),
        ...itemFields,
        attributes: {
          ...itemFields.attributes,
          description: `${itemFields.attributes.description} 指定した属性だけが変わり、null を渡すと消えます。`,
        },
        collectionIds: {
          ...itemFields.collectionIds,
          description: `${itemFields.collectionIds.description} 今の所属をすべて置き換えます。`,
        },
        memo: memoSchema(
          'メモ・感想の全文を置き換えます。書き足すだけなら appendMemo を使ってください。'
        ),
        appendMemo: {
          ...memoSchema('今のメモを残したまま、末尾に書き足す文章'),
          minLength: 1,
        },
      },
      ['id']
    ),
    annotations: writeAnnotations(true, false),
  },
  {
    name: 'delete_item',
    description:
      'アイテムを、メモ・履歴・コメントなどと一緒に削除します。元に戻せません。ユーザーが削除を求めたときだけ使ってください。',
    inputSchema: inputSchema(
      {
        id: idSchema('アイテムのID'),
        title: {
          type: 'string',
          description:
            '削除するアイテムの今のタイトル。取り違えを防ぐため、登録内容と一致しないと削除しません。',
        },
      },
      ['id', 'title']
    ),
    annotations: writeAnnotations(true, true),
  },
  {
    name: 'save_item_log',
    description:
      '読了・鑑賞・購入などの履歴を記録します。logId を指定すると既存の履歴を変更し、指定した項目だけが変わります。',
    inputSchema: inputSchema(
      {
        itemId: idSchema('アイテムのID'),
        logId: idSchema('変更する履歴のID。get_item の logs にあります。'),
        kind: kindSchema,
        date: dateSchema,
        memo: memoSchema('この履歴に付けるメモ'),
        rating: ratingSchema,
      },
      ['itemId']
    ),
    annotations: writeAnnotations(true, false),
  },
  {
    name: 'delete_item_log',
    description:
      '履歴を1件削除します。元に戻せません。ユーザーが削除を求めたときだけ使ってください。',
    inputSchema: inputSchema(
      {
        itemId: idSchema('アイテムのID'),
        logId: idSchema('削除する履歴のID。get_item の logs にあります。'),
      },
      ['itemId', 'logId']
    ),
    annotations: writeAnnotations(true, true),
  },
  {
    name: 'create_collection',
    description:
      'コレクション（シート）を作成します。今あるものは list_collections で確認してください。',
    inputSchema: inputSchema(
      {
        name: { type: 'string', minLength: 1, maxLength: 120 },
        description: { type: 'string', maxLength: 10000 },
      },
      ['name']
    ),
    annotations: writeAnnotations(false, false),
  },
]

/** 利用者がそのまま読める失敗理由。モデルが引数を直して再試行できるように返す。 */
export class ToolInputError extends Error {}

function validate(schema: Schema, value: unknown, path: string): void {
  const fail = (reason: string) => {
    throw new ToolInputError(`${path} ${reason}`)
  }
  if (schema.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return fail('はオブジェクトで指定してください')
    const properties = schema.properties ?? {}
    for (const key of schema.required ?? [])
      if ((value as Record<string, unknown>)[key] === undefined)
        throw new ToolInputError(`${key} は必須です`)
    for (const [key, child] of Object.entries(value)) {
      if (Object.hasOwn(properties, key)) validate(properties[key], child, key)
      else if (schema.additionalProperties === false)
        throw new ToolInputError(`${key} は指定できません`)
    }
  } else if (schema.type === 'array') {
    if (!Array.isArray(value)) return fail('は配列で指定してください')
    if (
      value.length < (schema.minItems ?? 0) ||
      value.length > (schema.maxItems ?? Infinity)
    )
      fail(`は${schema.minItems}〜${schema.maxItems}件で指定してください`)
    for (const child of value)
      if (schema.items) validate(schema.items, child, path)
  } else if (schema.type === 'integer') {
    if (
      !Number.isInteger(value) ||
      (value as number) < (schema.minimum ?? -Infinity) ||
      (value as number) > (schema.maximum ?? Infinity)
    )
      fail('の値が不正です')
  } else if (schema.type === 'boolean') {
    if (typeof value !== 'boolean') fail('は true か false で指定してください')
  } else {
    if (typeof value !== 'string') return fail('は文字列で指定してください')
    if (value.trim().length < (schema.minLength ?? 0)) fail('は空にできません')
    if (value.length > (schema.maxLength ?? Infinity))
      fail(`は${schema.maxLength}文字以下で指定してください`)
    if (schema.enum && !schema.enum.includes(value))
      fail(`は ${schema.enum.join(' / ')} のいずれかで指定してください`)
    if (schema.pattern && !new RegExp(schema.pattern).test(value))
      fail('の形式が不正です')
  }
}

// 画面からの登録と同じく、日付はUTCの0時として保存する
function toDate(date: string) {
  const parsed = new Date(`${date}T00:00:00.000Z`)
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  )
    throw new ToolInputError('date は実在する日付で指定してください')
  return parsed.toISOString()
}

const SAVE_ITEM = `mutation McpSaveItem($input: SaveItemInput!) {
  saveItem(input: $input) { id title collectionIds }
}`
const DELETE_ITEM = `mutation McpDeleteItem($id: Int!) { deleteItem(id: $id) }`
const SAVE_LOG = `mutation McpSaveItemLog($itemId: Int!, $input: ItemLogInput!, $id: Int) {
  saveItemLog(itemId: $itemId, input: $input, id: $id) { id itemId kind occurredAt }
}`
const DELETE_LOG = `mutation McpDeleteItemLog($itemId: Int!, $id: Int!) {
  deleteItemLog(itemId: $itemId, id: $id)
}`
const SAVE_COLLECTION = `mutation McpSaveCollection($input: SaveCollectionInput!) {
  saveCollection(input: $input) { id name description }
}`

type ItemArgs = {
  title?: string
  attributes?: Record<string, unknown>
  category?: string
  rating?: string
  isPublicMemo?: boolean
  imageUrl?: string
  collectionIds?: number[]
  memo?: string
}
type SavedItem = { id: number; title: string; collectionIds: number[] }
/** 公開ページのキャッシュを更新する。失敗してもISRの更新で反映される。 */
export type Revalidate = (path: string) => Promise<unknown>

async function ownedItem(userId: string, id: number) {
  const item = await getPersonalItem(userId, id)
  if (!item) throw new ToolInputError('アイテムが見つかりません')
  return item
}
async function ownedLog(userId: string, itemId: number, logId: number) {
  const log = (await ownedItem(userId, itemId)).logs.find(
    ({ id }) => id === logId
  )
  if (!log) throw new ToolInputError('履歴が見つかりません')
  return log
}

async function createItem(
  userId: string,
  args: ItemArgs & {
    itemTypeId?: string
    log?: { kind: string; date: string }
  }
) {
  const { log, ...values } = args
  const { saveItem } = await graphqlClient.execute<{ saveItem: SavedItem }>(
    userId,
    SAVE_ITEM,
    {
      input: {
        itemTypeId: 'book',
        attributes: {},
        ...values,
        ...(log && {
          initialLog: { kind: log.kind, occurredAt: toDate(log.date) },
        }),
      },
    }
  )
  return saveItem
}

async function updateItem(
  userId: string,
  {
    id,
    appendMemo,
    attributes,
    ...values
  }: ItemArgs & { id: number; appendMemo?: string }
) {
  if (appendMemo !== undefined && values.memo !== undefined)
    throw new ToolInputError('memo と appendMemo は同時に指定できません')
  if (
    appendMemo === undefined &&
    attributes === undefined &&
    !Object.keys(values).length
  )
    throw new ToolInputError('変更する項目を指定してください')
  const item = await ownedItem(userId, id)
  const memo =
    appendMemo === undefined
      ? item.memo
      : [item.memo.trimEnd(), appendMemo].filter(Boolean).join('\n\n')
  if (memo.length > MAX_MEMO_LENGTH)
    throw new ToolInputError(
      `メモは合計${MAX_MEMO_LENGTH}文字以下にしてください`
    )
  // saveItem は全項目を置き換えるため、今の値に変更分を重ねて送る
  const { saveItem } = await graphqlClient.execute<{ saveItem: SavedItem }>(
    userId,
    SAVE_ITEM,
    {
      input: {
        id,
        itemTypeId: item.itemTypeId,
        title: item.title,
        category: item.category,
        rating: item.rating,
        isPublicMemo: item.isPublicMemo,
        imageUrl: item.imageUrl,
        collectionIds: item.collectionIds,
        memo,
        ...values,
        attributes: Object.fromEntries(
          Object.entries({
            ...(item.attributes as Record<string, unknown>),
            ...attributes,
          }).filter(([, value]) => value !== null)
        ),
      },
    }
  )
  return saveItem
}

async function deleteItem(
  userId: string,
  { id, title }: { id: number; title: string }
) {
  const item = await ownedItem(userId, id)
  if (item.title.trim() !== title.trim())
    throw new ToolInputError(
      `タイトルが一致しないため削除しませんでした。ID ${id} は「${item.title}」です`
    )
  await graphqlClient.execute(userId, DELETE_ITEM, { id })
  return { deleted: true, id, title: item.title }
}

async function saveItemLog(
  userId: string,
  args: {
    itemId: number
    logId?: number
    kind?: string
    date?: string
    memo?: string
    rating?: string
  }
) {
  const { itemId, logId, kind, date, memo, rating } = args
  const occurredAt = date === undefined ? undefined : toDate(date)
  const current = logId ? await ownedLog(userId, itemId, logId) : null
  if (!current) {
    if (!kind || !occurredAt)
      throw new ToolInputError('新しい履歴には kind と date が必要です')
    await ownedItem(userId, itemId)
  }
  const { saveItemLog } = await graphqlClient.execute<{ saveItemLog: unknown }>(
    userId,
    SAVE_LOG,
    {
      itemId,
      id: logId,
      input: {
        kind: kind ?? current?.kind,
        occurredAt: occurredAt ?? current?.occurredAt ?? null,
        memo: memo ?? current?.memo ?? '',
        rating: rating ?? current?.rating ?? null,
      },
    }
  )
  return saveItemLog
}

async function deleteItemLog(
  userId: string,
  { itemId, logId }: { itemId: number; logId: number }
) {
  await ownedLog(userId, itemId, logId)
  await graphqlClient.execute(userId, DELETE_LOG, { itemId, id: logId })
  return { deleted: true, itemId, logId }
}

async function createCollection(
  userId: string,
  args: { name: string; description?: string }
) {
  const name = args.name.trim()
  const existing = (await listPersonalCollections(userId)).find(
    (collection) => collection.name === name
  )
  if (existing)
    throw new ToolInputError(`「${name}」は作成済みです（ID ${existing.id}）`)
  const { saveCollection } = await graphqlClient.execute<{
    saveCollection: unknown
  }>(userId, SAVE_COLLECTION, { input: { ...args, name } })
  return saveCollection
}

/** 書き込みツールを実行する。入力や対象の誤りは ToolInputError になる。 */
export async function callWriteTool(
  userId: string,
  name: string,
  args: Record<string, unknown>,
  revalidate?: Revalidate
): Promise<unknown> {
  const tool = writeTools.find((candidate) => candidate.name === name)
  if (!tool) throw new ToolInputError('ツールが見つかりません')
  validate(tool.inputSchema, args, '引数')
  // 型は直前の validate で確認済み
  const checked = args as never
  const refreshPage = async (id: number) => {
    await revalidate?.(`/books/${id}`).catch(() => undefined)
  }
  try {
    if (name === 'create_item' || name === 'update_item') {
      const saved = await (name === 'create_item' ? createItem : updateItem)(
        userId,
        checked
      )
      await refreshPage(saved.id)
      return saved
    }
    if (name === 'delete_item') {
      const deleted = await deleteItem(userId, checked)
      await refreshPage(deleted.id)
      return deleted
    }
    if (name === 'save_item_log') return await saveItemLog(userId, checked)
    if (name === 'delete_item_log') return await deleteItemLog(userId, checked)
    return await createCollection(userId, checked)
  } catch (error) {
    if (!(error instanceof GraphQLRequestError)) throw error
    // DBエラーなどの内部情報は返さず、入力の誤りとして分類されたものだけ伝える
    throw new ToolInputError(
      error.userMessage ??
        '保存できませんでした。種類・属性・履歴の指定が正しいか確認してください'
    )
  }
}
