import { Fragment, useEffect, useState } from 'react'
import { Book } from '@/types/book'
import { HoverBook } from './HoverBook'
import { BookDetailSidebar } from './BookDetailSidebar'
import { BookGroupHeading } from './BookGroupHeading'
import { getGroupHeadings } from '../utils/sort-books'
import { NO_IMAGE } from '@/libs/constants'
import { AiFillLock } from 'react-icons/ai'
import { useRouter } from 'next/router'
import { useApolloClient } from '@apollo/client'

interface Props {
  bookId: string
  books: Book[]
  /** 一覧を区切る見出し。同じ見出しが続く本を1つのまとまりとして表示する */
  getGroupLabel?: (book: Book) => string | null
  /** 見出しの行で区切らず、まとまりの最初の本に小さく添える */
  subtleGroups?: boolean
}
export const Books: React.FC<Props> = ({
  bookId,
  books,
  getGroupLabel,
  subtleGroups = false,
}) => {
  const initialHovers = Array(books.length).fill(false)
  const router = useRouter()
  const [hovers, setHovers] = useState(initialHovers)
  const apolloClient = useApolloClient()

  // サイドバー用の状態管理
  const [openSidebar, setOpenSidebar] = useState(false)
  const [sidebarBook, setSidebarBook] = useState<Book | null>(null)

  // URLクエリで指定された本を開く
  useEffect(() => {
    if (bookId) {
      const book = books.filter((book) => book.id === Number(bookId))
      if (!book) return
      setSidebarBook(book[0])
      setOpenSidebar(true)
      // 詳細ページをプリフェッチしてレスポンス速度を向上
      router.prefetch(`/books/${bookId}`)
    }
  }, [bookId])

  const onClickImage = (book: Book, event?: React.MouseEvent) => {
    // Ctrl/Cmd + クリックでフルページ表示（新しいタブで開く）
    if (event && (event.ctrlKey || event.metaKey)) {
      router.push(`/books/${book.id}`)
    } else {
      // 通常クリックでサイドバー表示
      setSidebarBook(book)
      setOpenSidebar(true)
      // 詳細ページをプリフェッチしてレスポンス速度を向上
      router.prefetch(`/books/${book.id}`)
    }
    setHovers(initialHovers)
  }

  const onMouseEnter = (i: number) => {
    const newHovers = [...initialHovers]
    newHovers[i] = true
    setHovers(newHovers)
  }

  const onMouseLeave = (i: number) => {
    const newHovers = [...initialHovers]
    newHovers[i] = false
    setHovers(newHovers)
  }

  const headings = getGroupLabel ? getGroupHeadings(books, getGroupLabel) : null

  return (
    <>
      <div className="grid grid-cols-3 gap-x-2 gap-y-6 sm:grid-cols-4 lg:grid-cols-6">
        {books.map((book, i) => {
          const heading = headings?.get(i)
          return (
            <Fragment key={book.title + i}>
              {heading && !subtleGroups && (
                <h3 className="col-span-full border-b border-gray-300 pb-1">
                  <BookGroupHeading {...heading} />
                </h3>
              )}
              <div>
                <div className="bg-white px-2 py-4 sm:px-0 sm:py-2">
                  <div
                    className="relative inline-block"
                    onMouseEnter={() => onMouseEnter(i)}
                    onMouseLeave={() => onMouseLeave(i)}
                  >
                    <img
                      className="drop-shadow-lg hover:cursor-pointer"
                      src={book.image === '-' ? NO_IMAGE : book.image}
                      width={128}
                      height={186}
                      onClick={(e) => onClickImage(book, e)}
                      loading={i > 6 ? 'lazy' : 'eager'}
                    />
                    {heading && subtleGroups && (
                      <span className="absolute bottom-full left-0 whitespace-nowrap text-[10px] leading-4 text-gray-400">
                        {heading.label}
                      </span>
                    )}
                    {!book.isPublicMemo && (
                      <p className="absolute right-[-5px] top-[-3px]">
                        <AiFillLock size={25} />
                      </p>
                    )}
                    {hovers[i] && <HoverBook book={book} />}
                  </div>
                </div>
              </div>
            </Fragment>
          )
        })}
      </div>

      <BookDetailSidebar
        open={openSidebar}
        book={sidebarBook}
        books={books}
        onChangeBook={(book) => {
          setSidebarBook(book)
          router.prefetch(`/books/${book.id}`)
        }}
        onClose={() => {
          apolloClient.refetchQueries({ include: ['GetBooks'] })
          setOpenSidebar(false)
          setSidebarBook(null)
        }}
        onExpandToFullPage={() => {
          if (sidebarBook) {
            router.push(`/books/${sidebarBook.id}`)
            setOpenSidebar(false)
          }
        }}
      />
    </>
  )
}
