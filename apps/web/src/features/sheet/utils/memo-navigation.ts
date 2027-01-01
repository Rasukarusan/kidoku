import { Book } from '@/types/book'

export interface MemoNavigation {
  prev: Book | null
  next: Book | null
  /** 感想がある本の中での位置（1始まり）。表示中の本に感想がなければnull */
  position: number | null
  total: number
}

const hasMemo = (book: Book): boolean => !!book.memo?.trim()

/**
 * 表示中の本から見て、感想がある前後の本を返す。
 *
 * 順番は渡された配列（画面の並び順・絞り込み）に従い、感想が空の本は飛ばす。
 */
export const getMemoNavigation = (
  books: Book[],
  currentId: Book['id'] | undefined
): MemoNavigation => {
  const withMemo = books.filter(hasMemo)
  const currentIndex = books.findIndex((book) => book.id === currentId)
  if (currentIndex === -1) {
    return { prev: null, next: null, position: null, total: withMemo.length }
  }

  const position = withMemo.findIndex((book) => book.id === currentId)
  return {
    prev: books.slice(0, currentIndex).filter(hasMemo).pop() ?? null,
    next: books.slice(currentIndex + 1).find(hasMemo) ?? null,
    position: position === -1 ? null : position + 1,
    total: withMemo.length,
  }
}
