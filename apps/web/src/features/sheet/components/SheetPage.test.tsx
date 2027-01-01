import { act, fireEvent, render, screen } from '@testing-library/react'
import { useQuery } from '@apollo/client'
import { Book } from '@/types/book'
import { SheetPage } from './SheetPage'

jest.mock('@apollo/client', () => ({
  ...jest.requireActual('@apollo/client'),
  useQuery: jest.fn(),
}))
jest.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { id: 'reader' } } }),
}))
jest.mock('next/router', () => ({ useRouter: () => ({ query: {} }) }))
jest.mock('next-seo', () => ({ NextSeo: () => null }))
// next/dynamic で読み込むのはカテゴリの円グラフだけ
jest.mock(
  'next/dynamic',
  () =>
    () =>
    ({ setFilter }: { setFilter: (v: string) => void }) => (
      <button onClick={() => setFilter('小説')}>カテゴリ:小説</button>
    )
)
jest.mock('./BarGraph', () => ({
  BarGraph: ({ setFilter }: { setFilter: (v: string) => void }) => (
    <button onClick={() => setFilter('2月')}>月:2月</button>
  ),
}))
jest.mock('./Books', () => ({
  Books: ({ books }: { books: Book[] }) => (
    <div data-testid="books">{books.map((b) => b.title).join(',')}</div>
  ),
}))
jest.mock('./BookRows', () => ({ BookRows: () => null }))
jest.mock('./BookDetailSidebar', () => ({ BookDetailSidebar: () => null }))
jest.mock('./BookDetailModal', () => ({ BookDetailModal: () => null }))
jest.mock('./YearlyTopBooks', () => ({ YearlyTopBooks: () => null }))
jest.mock('./SheetTabsWithMenu', () => ({ SheetTabsWithMenu: () => null }))
jest.mock('./AiSummaries', () => ({ AiSummaries: () => null }))
jest.mock('@/components/label/CountUpText', () => ({ CoutUpText: () => null }))

const book = (id: number, title: string, category: string, month: number) =>
  ({
    id,
    userId: 'reader',
    title,
    category,
    author: '',
    image: '',
    impression: '-',
    memo: '',
    month: `${month}月`,
    finished: `2026-0${month}-10`,
    isPublicMemo: false,
    isPurchasable: false,
  }) as Book

const initial = [
  book(1, 'A', '小説', 1),
  book(2, 'B', '技術', 2),
  book(3, 'C', '小説', 2),
]

const page = (books: Book[]) => {
  ;(useQuery as jest.Mock).mockReturnValue({ data: { books } })
  return (
    <SheetPage
      data={initial}
      year="2026"
      sheets={[]}
      username="reader"
      userId="reader"
      yearlyTopBooks={[]}
      aiSummaries={[]}
    />
  )
}
const click = (name: string) =>
  act(() => {
    fireEvent.click(screen.getByRole('button', { name }))
  })
const shown = () => screen.getByTestId('books').textContent

it('keeps the category filter when books are refetched after an update', () => {
  const { rerender } = render(page(initial))
  click('カテゴリ:小説')
  expect(shown()).toBe('A,C')

  rerender(page([{ ...initial[0], title: 'A改' }, initial[1], initial[2]]))
  expect(screen.getByText('「小説」の本')).toBeTruthy()
  expect(shown()).toBe('A改,C')

  // カテゴリ自体を変えた本は絞り込みから外れる
  rerender(page([{ ...initial[0], category: '技術' }, initial[1], initial[2]]))
  expect(shown()).toBe('C')

  click('絞り込みを解除')
  expect(shown()).toBe('A,B,C')
})

it('keeps the month filter when books are refetched after an update', () => {
  const { rerender } = render(page(initial))
  click('月:2月')
  expect(shown()).toBe('B,C')

  rerender(page([initial[0], { ...initial[1], title: 'B改' }, initial[2]]))
  expect(shown()).toBe('B改,C')
})
