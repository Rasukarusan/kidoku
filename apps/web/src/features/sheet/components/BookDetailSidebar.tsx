import { useDeleteBook } from '@/features/books/hooks/useDeleteBook'
import { Book } from '@/types/book'
import { useEffect, useState } from 'react'
import { BookDetailReadModal } from './BookDetailReadModal'
import { BookDetailEditModal } from './BookDetailEditModal'
import { useReward } from 'react-rewards'
import { IoMdClose, IoMdExpand } from 'react-icons/io'
import { MdChevronLeft, MdChevronRight } from 'react-icons/md'
import { useHotkeys } from 'react-hotkeys-hook'
import { motion, AnimatePresence } from 'framer-motion'
import { useApolloClient, useLazyQuery } from '@apollo/client'
import { getBookQuery } from '@/features/books/api'
import { getMemoNavigation } from '../utils/memo-navigation'

interface Props {
  book?: Book
  open: boolean
  onClose: () => void
  onExpandToFullPage: () => void
  /** 前後の本へ移るときの並び（画面に表示している順） */
  books?: Book[]
  onChangeBook?: (book: Book) => void
}

export const BookDetailSidebar: React.FC<Props> = ({
  book,
  open,
  onClose,
  onExpandToFullPage,
  books = [],
  onChangeBook,
}) => {
  const apolloClient = useApolloClient()
  const [edit, setEdit] = useState(false)
  const [currentBook, setCurrentBook] = useState<Book>(book)
  const [newBook, setNewBook] = useState<Book>(book)
  const [loading, setLoading] = useState(false)
  // 編集用データの取得中。この間に本が替わると別の本が編集画面に出てしまう
  const [preparingEdit, setPreparingEdit] = useState(false)
  const { deleteBook, deleting } = useDeleteBook()
  const [fetchBook] = useLazyQuery(getBookQuery, {
    fetchPolicy: 'network-only',
  })
  const { reward } = useReward('sidebarRewardId', 'balloons', {
    lifetime: 200,
    spread: 100,
  })

  // スワイプ検出用のstate
  const [touchStart, setTouchStart] = useState<number | null>(null)
  const [touchEnd, setTouchEnd] = useState<number | null>(null)
  const [dragOffset, setDragOffset] = useState(0)
  const [isDragging, setIsDragging] = useState(false)

  // スワイプの最小距離（ピクセル）
  const minSwipeDistance = 100

  useEffect(() => {
    setNewBook(book)
    setCurrentBook(book)
  }, [book])

  // サイドバーが開いた時にdragOffsetをリセット
  useEffect(() => {
    if (open) {
      setDragOffset(0)
      setTouchStart(null)
      setTouchEnd(null)
    }
  }, [open])

  // サイドバーが開いている時に背景のスクロールを防ぐ
  useEffect(() => {
    if (open) {
      // 現在のスクロール位置を保存
      const scrollY = window.scrollY
      // bodyのスタイルを設定してスクロールを防ぐ
      document.body.style.position = 'fixed'
      document.body.style.top = `-${scrollY}px`
      document.body.style.width = '100%'

      return () => {
        // コンポーネントが閉じられたらスタイルをリセット
        const scrollY = document.body.style.top
        document.body.style.position = ''
        document.body.style.top = ''
        document.body.style.width = ''
        // 元のスクロール位置に戻す
        window.scrollTo(0, parseInt(scrollY || '0') * -1)
      }
    }
  }, [open])

  const onClickEdit = async () => {
    const isDiff = Object.keys(book).some((key) => book[key] !== newBook[key])
    if (isDiff) {
      setEdit(true)
      return
    }
    setPreparingEdit(true)
    const { data } = await fetchBook({
      variables: { input: { id: String(book?.id) } },
    }).finally(() => setPreparingEdit(false))
    if (data?.book) {
      const fetched = {
        ...book,
        ...data.book,
        isPublicMemo: data.book.isPublicMemo,
        isPurchasable: data.book.isPurchasable,
        sheetId: data.book.sheetId,
      }
      setCurrentBook(fetched)
      setNewBook(fetched)
    }
    setEdit(true)
  }

  const onClickSave = async () => {
    setLoading(true)
    // sheetIdなど新しく追加されたキーも比較対象にする
    const allKeys = new Set([...Object.keys(book), ...Object.keys(newBook)])
    const isDiff = [...allKeys].some((key) => book[key] !== newBook[key])
    if (!isDiff) {
      setLoading(false)
      setEdit(false)
      return
    }
    const res = await fetch(`/api/books`, {
      method: 'PUT',
      body: JSON.stringify(newBook),
      headers: {
        Accept: 'application/json',
      },
    }).then((res) => res.json())
    setCurrentBook({ ...newBook, image: res.image || newBook.image })
    reward()
    setLoading(false)
    setEdit(false)
    apolloClient.refetchQueries({ include: ['GetBooks'] })
  }

  const onDelete = () => deleteBook(currentBook, onClose)

  const handleClose = () => {
    if (!edit) {
      onClose()
      return
    }
    const allKeys = new Set([...Object.keys(book), ...Object.keys(newBook)])
    const isDiff = [...allKeys].some((key) => book[key] !== newBook[key])
    if (!isDiff) {
      setEdit(false)
      return
    }
    if (confirm('変更内容が保存されていません。破棄してもよろしいですか？')) {
      setEdit(false)
    }
  }

  const { prev, next, position, total } = getMemoNavigation(books, book?.id)
  const canNavigate = open && !edit && !preparingEdit && !!onChangeBook
  const showNavigation = !edit && !!onChangeBook && !!(prev || next)

  const moveTo = (target: Book | null) => {
    if (canNavigate && target) onChangeBook(target)
  }

  // 入力欄にフォーカスがあるときはuseHotkeysが無視する
  useHotkeys('left', () => moveTo(prev), { enabled: canNavigate })
  useHotkeys('right', () => moveTo(next), { enabled: canNavigate })

  // タッチイベントハンドラー
  const onTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null)
    setTouchStart(e.targetTouches[0].clientX)
    setIsDragging(true)
  }

  const onTouchMove = (e: React.TouchEvent) => {
    if (!touchStart) return

    const currentTouch = e.targetTouches[0].clientX
    setTouchEnd(currentTouch)

    const distance = currentTouch - touchStart

    // 右方向（正の値）のスワイプのみ追従
    if (distance > 0) {
      setDragOffset(distance)
    }
  }

  const onTouchEnd = () => {
    setIsDragging(false)

    if (!touchStart || !touchEnd) {
      setDragOffset(0)
      return
    }

    const distance = touchEnd - touchStart
    const isRightSwipe = distance > minSwipeDistance

    // 左から右へのスワイプ（正の値）で閉じる
    if (isRightSwipe) {
      handleClose()
    } else {
      // 距離が不十分な場合は元の位置に戻す
      setDragOffset(0)
    }
  }

  if (!newBook) return null

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* オーバーレイ */}
          <motion.div
            className="fixed inset-0 z-[999] bg-black bg-opacity-20"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleClose}
          />

          {/* サイドバー */}
          <motion.div
            className="fixed right-0 top-0 z-[1000] flex h-full w-full bg-white shadow-2xl md:w-[480px] lg:w-[540px]"
            initial={{ x: '100%' }}
            animate={{ x: dragOffset }}
            exit={{ x: '100%' }}
            transition={
              isDragging
                ? { type: 'tween', duration: 0 }
                : {
                    type: 'spring' as const,
                    damping: 25,
                    stiffness: 200,
                  }
            }
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
          >
            <div className="flex h-full w-full flex-col">
              {/* ヘッダー */}
              <div className="flex items-center justify-between border-b border-gray-200 p-4">
                <h2 className="text-base font-semibold text-gray-800 sm:text-lg">
                  {edit ? '本の編集' : '本の詳細'}
                </h2>
                <div className="flex items-center space-x-1 sm:space-x-2">
                  <button
                    onClick={onExpandToFullPage}
                    className="rounded-md p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-700 sm:block"
                    title="フルページで開く"
                  >
                    <IoMdExpand size={18} className="sm:h-5 sm:w-5" />
                  </button>
                  <button
                    onClick={handleClose}
                    className="rounded-md p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-700"
                  >
                    <IoMdClose size={18} className="sm:h-5 sm:w-5" />
                  </button>
                </div>
              </div>

              {/* コンテンツ */}
              {/* 本が替わったら先頭から読めるよう、keyで作り直してスクロール位置を戻す */}
              <div
                key={currentBook?.id}
                className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4"
              >
                {edit ? (
                  <BookDetailEditModal
                    currentBook={currentBook}
                    book={newBook}
                    onClick={onClickSave}
                    setBook={(editBook: Book) => {
                      setNewBook({ ...editBook })
                    }}
                    loading={loading || deleting}
                    onDelete={onDelete}
                  />
                ) : (
                  <BookDetailReadModal
                    book={currentBook}
                    onClose={handleClose}
                    onEdit={onClickEdit}
                  />
                )}
                <span id="sidebarRewardId" className="text-center"></span>
              </div>

              {/* 前後の本への移動 */}
              {showNavigation && (
                <nav
                  aria-label="前後の感想"
                  className="flex items-center justify-between border-t border-gray-200 px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2"
                >
                  <button
                    type="button"
                    onClick={() => moveTo(prev)}
                    disabled={!prev || preparingEdit}
                    title="前の本（←キー）"
                    className="flex min-h-[44px] min-w-[96px] items-center justify-center rounded-md text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-30"
                  >
                    <MdChevronLeft size={24} aria-hidden="true" />
                    前へ
                  </button>
                  <span
                    className="text-sm tabular-nums text-gray-500"
                    aria-live="polite"
                  >
                    {position ?? '-'} / {total}
                  </span>
                  <button
                    type="button"
                    onClick={() => moveTo(next)}
                    disabled={!next || preparingEdit}
                    title="次の本（→キー）"
                    className="flex min-h-[44px] min-w-[96px] items-center justify-center rounded-md text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-30"
                  >
                    次へ
                    <MdChevronRight size={24} aria-hidden="true" />
                  </button>
                </nav>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
