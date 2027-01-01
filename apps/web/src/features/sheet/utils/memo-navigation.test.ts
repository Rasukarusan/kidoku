import { Book } from '@/types/book'
import { getMemoNavigation } from './memo-navigation'

const book = (id: number, memo: string) => ({ id, memo }) as unknown as Book

describe('getMemoNavigation', () => {
  const books = [
    book(5, 'a'),
    book(2, ''),
    book(9, 'b'),
    book(1, ' \n'),
    book(4, 'c'),
  ]

  test('配列の順番どおりに、感想が空の本を飛ばして前後を返す', () => {
    const nav = getMemoNavigation(books, 9)
    expect(nav.prev?.id).toBe(5)
    expect(nav.next?.id).toBe(4)
    expect(nav.position).toBe(2)
    expect(nav.total).toBe(3)
  })

  test('先頭と末尾では端で止まる', () => {
    expect(getMemoNavigation(books, 5).prev).toBeNull()
    expect(getMemoNavigation(books, 4).next).toBeNull()
  })

  test('感想が空の本を開いたときは、その場所から前後へ移れる', () => {
    const nav = getMemoNavigation(books, 2)
    expect(nav.prev?.id).toBe(5)
    expect(nav.next?.id).toBe(9)
    expect(nav.position).toBeNull()
  })

  test('一覧にない本では前後を返さない', () => {
    const nav = getMemoNavigation(books, 100)
    expect(nav.prev).toBeNull()
    expect(nav.next).toBeNull()
  })
})
