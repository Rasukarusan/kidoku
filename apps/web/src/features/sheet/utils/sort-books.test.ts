import { Book } from '@/types/book'
import {
  getGroupHeadings,
  getGroupLabel,
  sortBooks,
  SortBy,
} from './sort-books'

const book = (id: number, values: Partial<Book>) =>
  ({ id, impression: '-', memo: '', ...values }) as Book

const view = (books: Book[], sortBy: SortBy, isMine = true) => {
  const sorted = sortBooks(books, sortBy)
  const headings = getGroupHeadings(sorted, (b) =>
    getGroupLabel(b, sortBy, isMine)
  )
  return {
    ids: sorted.map((b) => b.id),
    headings: [...headings].map(([i, h]) => `${i}:${h.label}:${h.count}`),
  }
}

it('感想順は評価ごとに区切り、想定外の値は評価なしにまとめる', () => {
  const books = ['-', '△', '◎', '不明', '◎'].map((impression, i) =>
    book(i, { impression })
  )
  expect(view(books, 'impression_desc')).toEqual({
    ids: [2, 4, 1, 0, 3],
    headings: ['0:◎:2', '2:△:1', '3:評価なし:2'],
  })
  expect(view(books, 'impression_asc').headings).toEqual([
    '0:評価なし:2',
    '2:△:1',
    '3:◎:2',
  ])
})

it('感想の長さ順は文字数の範囲で区切り、画像のURLは数えない', () => {
  const image = `![](https://example.com/${'a'.repeat(600)}.png)`
  const books = [
    book(1, { memo: image }),
    book(2, { memo: '' }),
    book(3, { memo: 'あ'.repeat(100) }),
    book(4, { memo: 'あ'.repeat(1000) }),
    book(5, { memo: 'あ'.repeat(99) + image }),
  ]
  expect(view(books, 'memo_desc')).toEqual({
    ids: [4, 3, 5, 1, 2],
    headings: [
      '0:1000字以上:1',
      '1:100〜299字:1',
      '2:100字未満:2',
      '4:感想なし:1',
    ],
  })
  expect(view(books, 'memo_asc').ids).toEqual([2, 1, 5, 3, 4])
  expect(view([book(1, {})], 'memo_asc', false).headings).toEqual([
    '0:感想なし・非公開:1',
  ])
})

it('登録順は日本時間の登録月で区切る', () => {
  const books = [
    book(1, { created: '2026-02-10T00:00:00.000Z' }),
    book(2, { created: '2026-01-31T14:59:59.000Z' }),
    book(3, { created: '2026-01-31T15:00:00.000Z' }),
  ]
  expect(view(books, 'default')).toEqual({
    ids: [2, 3, 1],
    headings: ['0:2026年1月に登録:1', '1:2026年2月に登録:2'],
  })
})

it('登録日が無い本は元の順のまま見出しを付けない', () => {
  expect(view([book(2, {}), book(1, {})], 'default')).toEqual({
    ids: [2, 1],
    headings: [],
  })
})
