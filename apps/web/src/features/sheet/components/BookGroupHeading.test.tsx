import { render, screen } from '@testing-library/react'
import { Book } from '@/types/book'
import { Books } from './Books'
import { BookRows } from './BookRows'

jest.mock('@apollo/client', () => ({
  ...jest.requireActual('@apollo/client'),
  useApolloClient: () => ({}),
}))
jest.mock('next-auth/react', () => ({ useSession: () => ({ data: null }) }))
jest.mock('next/router', () => ({ useRouter: () => ({}) }))
jest.mock('./BookDetailSidebar', () => ({ BookDetailSidebar: () => null }))
jest.mock('./HoverBook', () => ({ HoverBook: () => null }))
jest.mock('./MemoPreview', () => ({ MemoPreview: () => null }))

const books = ['◎', '◎', '△'].map(
  (impression, i) =>
    ({ id: i, title: `本${i}`, image: '', memo: '', impression }) as Book
)
const label = (book: Book) => book.impression
const headings = () =>
  screen.queryAllByText(/^\d+冊$/).map((el) => el.parentElement?.textContent)

it('書影表示で区切りの見出しを出す', () => {
  render(<Books bookId="" books={books} getGroupLabel={label} />)
  expect(headings()).toEqual(['◎2冊', '△1冊'])
})

it('書影表示は見出しの指定が無ければ区切らない', () => {
  render(<Books bookId="" books={books} />)
  expect(headings()).toEqual([])
})

it('一覧表示で区切りの見出しを出す', () => {
  render(<BookRows books={books} getGroupLabel={label} />)
  expect(headings()).toEqual(['◎2冊', '△1冊'])
})

it.each([
  [
    '書影',
    <Books
      key="grid"
      bookId=""
      books={books}
      getGroupLabel={label}
      subtleGroups
    />,
  ],
  [
    '一覧',
    <BookRows
      key="list"
      books={books}
      getGroupLabel={() => 'まとまり'}
      subtleGroups
    />,
  ],
])('控えめな区切りでは見出しの行も冊数も出さない（%s）', (name, view) => {
  render(view)
  expect(headings()).toEqual([])
  expect(screen.getAllByText(name === '書影' ? '◎' : 'まとまり')).toHaveLength(
    1
  )
})
