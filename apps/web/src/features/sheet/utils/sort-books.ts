import { Book } from '@/types/book'
import { stripMarkdownImages } from '@/utils/markdown'

export const sortOptions = [
  { value: 'default', label: '登録順' },
  { value: 'impression_desc', label: '感想順（高評価）' },
  { value: 'impression_asc', label: '感想順（低評価）' },
  { value: 'memo_desc', label: '感想が長い順' },
  { value: 'memo_asc', label: '感想が短い順' },
] as const

export type SortBy = (typeof sortOptions)[number]['value']

const impressionValues: { [key: string]: number } = {
  '◎': 4,
  '◯': 3,
  '△': 2,
  '✗': 1,
  '-': 0,
}

// impressionの値を数値にマッピング（未評価や想定外の値は0）
export const getImpressionValue = (impression: string): number =>
  impressionValues[impression] ?? 0

// 画像のURLは文字数に含めない。画像だけの感想は、感想なしと区別するため1とする
const getMemoLength = (memo: string): number =>
  memo.trim() ? Math.max(1, stripMarkdownImages(memo).trim().length) : 0

const getCreatedTime = (book: Book): number =>
  book.created ? Date.parse(book.created) : 0

export const sortBooks = (books: Book[], sortBy: SortBy): Book[] => {
  const byImpression = (a: Book, b: Book) =>
    getImpressionValue(a.impression) - getImpressionValue(b.impression)
  const byMemo = (a: Book, b: Book) =>
    getMemoLength(a.memo) - getMemoLength(b.memo)

  switch (sortBy) {
    case 'impression_desc':
      return [...books].sort((a, b) => byImpression(b, a))
    case 'impression_asc':
      return [...books].sort(byImpression)
    case 'memo_desc':
      return [...books].sort((a, b) => byMemo(b, a))
    case 'memo_asc':
      return [...books].sort(byMemo)
    default:
      return [...books].sort((a, b) => getCreatedTime(a) - getCreatedTime(b))
  }
}

// サーバーとブラウザで結果が変わらないよう、日本時間に固定して年月を求める
const getCreatedMonth = (book: Book): string | null => {
  if (!book.created) return null
  const jst = new Date(getCreatedTime(book) + 9 * 60 * 60 * 1000)
  return `${jst.getUTCFullYear()}年${jst.getUTCMonth() + 1}月に登録`
}

const getMemoLengthLabel = (book: Book, isMine: boolean): string => {
  const length = getMemoLength(book.memo)
  // 他の人が見るときは、非公開の感想も空で届く
  if (length === 0) return isMine ? '感想なし' : '感想なし・非公開'
  if (length < 100) return '100字未満'
  if (length < 300) return '100〜299字'
  if (length < 500) return '300〜499字'
  if (length < 1000) return '500〜999字'
  return '1000字以上'
}

/** 並び順に応じた区切りの見出し。区切れない本はnull */
export const getGroupLabel = (
  book: Book,
  sortBy: SortBy,
  isMine: boolean
): string | null => {
  switch (sortBy) {
    case 'impression_desc':
    case 'impression_asc':
      return getImpressionValue(book.impression) === 0
        ? '評価なし'
        : book.impression
    case 'memo_desc':
    case 'memo_asc':
      return getMemoLengthLabel(book, isMine)
    default:
      return getCreatedMonth(book)
  }
}

/** 並び替え済みの一覧で、区切りの先頭にあたる本の位置と見出しを返す */
export const getGroupHeadings = (
  books: Book[],
  getLabel: (book: Book) => string | null
): Map<number, { label: string; count: number }> => {
  const headings = new Map<number, { label: string; count: number }>()
  let current: { label: string; count: number } | null = null
  books.forEach((book, i) => {
    const label = getLabel(book)
    if (label === null) {
      current = null
    } else if (current?.label === label) {
      current.count++
    } else {
      current = { label, count: 1 }
      headings.set(i, current)
    }
  })
  return headings
}
