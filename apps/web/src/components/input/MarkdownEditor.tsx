'use client'

import { useCallback, useEffect, useState, useMemo, useRef } from 'react'
import {
  EditorRoot,
  EditorContent,
  EditorCommand,
  EditorCommandItem,
  EditorCommandList,
  EditorCommandEmpty,
  EditorBubble,
  EditorBubbleItem,
} from 'novel'
import {
  StarterKit,
  TiptapLink,
  Placeholder,
  TaskList,
  TaskItem,
  HorizontalRule,
  handleCommandNavigation,
  Command,
  createSuggestionItems,
  renderItems,
  MarkdownExtension,
} from 'novel/extensions'
import Paragraph from '@tiptap/extension-paragraph'
import { serializeParagraphPreservingBlank } from '@/utils/markdown'
import {
  Bold,
  Italic,
  Strikethrough,
  Code,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Minus,
  CheckSquare,
  Text,
  EyeOff,
  ImagePlus,
} from 'lucide-react'
import type { EditorView } from '@tiptap/pm/view'
import { cn } from '@/utils/cn'
import { MEMO_IMAGE_TYPES } from '@/utils/imageUpload'
import { uploadMemoImage } from '@/utils/memoImageUpload'
import { MemoImage, uploadImagesAt } from './memo-image'

// スラッシュコマンドの定義
const createItems = (onPickImage: () => void) =>
  createSuggestionItems([
    {
      title: '画像',
      description: '画像をアップロードして差し込む',
      searchTerms: ['image', 'photo', 'picture', 'img', 'gazou'],
      icon: <ImagePlus className="h-4 w-4" />,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).run()
        onPickImage()
      },
    },
    {
      title: 'テキスト',
      description: '通常のテキストを入力',
      searchTerms: ['p', 'paragraph', 'text'],
      icon: <Text className="h-4 w-4" />,
      command: ({ editor, range }) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .toggleNode('paragraph', 'paragraph')
          .run()
      },
    },
    {
      title: '見出し1',
      description: '大きな見出し',
      searchTerms: ['title', 'big', 'large', 'h1'],
      icon: <Heading1 className="h-4 w-4" />,
      command: ({ editor, range }) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setNode('heading', { level: 1 })
          .run()
      },
    },
    {
      title: '見出し2',
      description: '中くらいの見出し',
      searchTerms: ['subtitle', 'medium', 'h2'],
      icon: <Heading2 className="h-4 w-4" />,
      command: ({ editor, range }) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setNode('heading', { level: 2 })
          .run()
      },
    },
    {
      title: '見出し3',
      description: '小さな見出し',
      searchTerms: ['small', 'h3'],
      icon: <Heading3 className="h-4 w-4" />,
      command: ({ editor, range }) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setNode('heading', { level: 3 })
          .run()
      },
    },
    {
      title: '箇条書き',
      description: '箇条書きリストを作成',
      searchTerms: ['bullet', 'list', 'unordered'],
      icon: <List className="h-4 w-4" />,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).toggleBulletList().run()
      },
    },
    {
      title: '番号付きリスト',
      description: '番号付きリストを作成',
      searchTerms: ['numbered', 'ordered', 'list'],
      icon: <ListOrdered className="h-4 w-4" />,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).toggleOrderedList().run()
      },
    },
    {
      title: 'チェックリスト',
      description: 'タスクリストを作成',
      searchTerms: ['todo', 'task', 'checkbox'],
      icon: <CheckSquare className="h-4 w-4" />,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).toggleTaskList().run()
      },
    },
    {
      title: '引用',
      description: '引用ブロックを作成',
      searchTerms: ['quote', 'blockquote'],
      icon: <Quote className="h-4 w-4" />,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).toggleBlockquote().run()
      },
    },
    {
      title: 'コード',
      description: 'コードブロックを作成',
      searchTerms: ['code', 'codeblock'],
      icon: <Code className="h-4 w-4" />,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).toggleCodeBlock().run()
      },
    },
    {
      title: '区切り線',
      description: '水平線を挿入',
      searchTerms: ['hr', 'divider', 'separator'],
      icon: <Minus className="h-4 w-4" />,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).setHorizontalRule().run()
      },
    },
  ])

/**
 * 空段落（ユーザーがEnterで空けた行）を保持するParagraph拡張。
 *
 * tiptap-markdownの基盤であるprosemirror-markdownは、空段落をserialize時に
 * 黙って削除してしまう（closeBlockがthis.closedを上書きするだけで、空段落は
 * write()を呼ばないため）。その結果、感想の空行が保存時点で失われていた。
 *
 * ここでParagraphノードのmarkdown serializeを上書きし、空段落をNBSPのみの
 * 段落として出力することで、保存後も空行が保持されるようにする。
 */
const ParagraphWithBlankLine = Paragraph.extend({
  addStorage() {
    return {
      markdown: {
        serialize: serializeParagraphPreservingBlank,
        parse: {},
      },
    }
  },
})

const imageFiles = (data: DataTransfer | null): File[] =>
  Array.from(data?.files ?? []).filter((file) => file.type.startsWith('image/'))

interface MarkdownEditorProps {
  value: string
  onChange: (value: string) => void
  /** 画像のアップロード中かどうかの変化を通知する（保存ボタンの制御用） */
  onUploadingChange?: (uploading: boolean) => void
  className?: string
  minHeight?: string
}

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  value,
  onChange,
  onUploadingChange,
  className,
  minHeight = '300px',
}) => {
  const [mounted, setMounted] = useState(false)

  const viewRef = useRef<EditorView | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [uploadingCount, setUploadingCount] = useState(0)
  const [imageError, setImageError] = useState('')

  const uploadImages = useCallback(
    async (view: EditorView, files: File[], pos: number) => {
      setImageError('')
      setUploadingCount((count) => count + 1)
      try {
        await uploadImagesAt(view, files, pos, uploadMemoImage)
      } catch (error) {
        setImageError((error as Error).message)
      } finally {
        setUploadingCount((count) => count - 1)
      }
    },
    []
  )

  const uploading = uploadingCount > 0
  useEffect(() => {
    onUploadingChange?.(uploading)
  }, [uploading, onUploadingChange])

  const suggestionItems = useMemo(
    () => createItems(() => fileInputRef.current?.click()),
    []
  )

  // Tiptap拡張機能の設定
  const extensions = useMemo(
    () => [
      StarterKit.configure({
        // 空段落を保持するため、StarterKit標準のparagraphを無効化し
        // ParagraphWithBlankLineで置き換える
        paragraph: false,
        bulletList: {
          HTMLAttributes: {
            class: 'list-disc list-outside ml-4',
          },
        },
        orderedList: {
          HTMLAttributes: {
            class: 'list-decimal list-outside ml-4',
          },
        },
        heading: {
          levels: [1, 2, 3],
        },
        blockquote: {
          HTMLAttributes: {
            class: 'border-l-4 border-gray-300 pl-4 italic text-gray-600',
          },
        },
        codeBlock: {
          HTMLAttributes: {
            class: 'bg-gray-100 rounded-md p-4 font-mono text-sm',
          },
        },
        code: {
          HTMLAttributes: {
            class: 'bg-gray-100 rounded px-1 py-0.5 font-mono text-sm',
          },
        },
      }),
      ParagraphWithBlankLine,
      TiptapLink.configure({
        HTMLAttributes: {
          class: 'text-blue-500 underline cursor-pointer',
        },
      }),
      TaskList.configure({
        HTMLAttributes: {
          class: 'not-prose pl-2',
        },
      }),
      TaskItem.configure({
        nested: true,
        HTMLAttributes: {
          class: 'flex items-start gap-2',
        },
      }),
      HorizontalRule,
      Placeholder.configure({
        placeholder: '感想やメモを入力... (「/」でコマンドメニュー)',
      }),
      MemoImage,
      MarkdownExtension,
      Command.configure({
        // render を渡さないと「/」を入力してもメニューが表示されない
        suggestion: { items: () => suggestionItems, render: renderItems },
      }),
    ],
    [suggestionItems]
  )

  // 親の useEffect でセットされる初期値を onCreate 時点で拾うための ref（useMemoだと初回レンダリングの空文字を掴んだままになる）
  const valueRef = useRef(value)
  valueRef.current = value

  useEffect(() => {
    setMounted(true)
  }, [])

  if (!mounted) {
    return (
      <div
        className={cn(
          'flex items-center justify-center rounded-lg border border-gray-200 bg-gray-50',
          className
        )}
        style={{ minHeight }}
      >
        <span className="text-gray-400">読み込み中...</span>
      </div>
    )
  }

  return (
    <div className={cn('novel-editor', className)}>
      <style jsx global>{`
        .novel-editor .tiptap {
          min-height: ${minHeight};
          padding: 1rem;
          outline: none;
        }
        .novel-editor .tiptap p.is-editor-empty:first-child::before {
          color: var(--ui-muted);
          content: attr(data-placeholder);
          float: left;
          height: 0;
          pointer-events: none;
        }
        .novel-editor .tiptap h1 {
          font-size: 1.5rem;
          font-weight: 700;
          margin: 1rem 0 0.5rem;
        }
        .novel-editor .tiptap h2 {
          font-size: 1.25rem;
          font-weight: 600;
          margin: 0.75rem 0 0.5rem;
        }
        .novel-editor .tiptap h3 {
          font-size: 1.125rem;
          font-weight: 600;
          margin: 0.5rem 0 0.25rem;
        }
        .novel-editor .tiptap ul[data-type='taskList'] {
          list-style: none;
          padding: 0;
        }
        .novel-editor .tiptap ul[data-type='taskList'] li {
          display: flex;
          align-items: flex-start;
          gap: 0.5rem;
        }
        .novel-editor .tiptap ul[data-type='taskList'] li input {
          margin-top: 0.25rem;
        }
        .novel-editor .tiptap hr {
          border: none;
          border-top: 2px solid var(--ui-divider);
          margin: 1rem 0;
        }
        .novel-editor .tiptap img {
          display: block;
          max-width: 100%;
          height: auto;
          margin: 0.75rem 0;
          border-radius: 0.5rem;
        }
        .novel-editor .memo-image {
          position: relative;
          margin: 0.75rem 0;
        }
        .novel-editor .memo-image-frame {
          position: relative;
          width: fit-content;
          max-width: 100%;
        }
        .novel-editor .tiptap .memo-image-frame img {
          margin: 0;
        }
        .novel-editor .memo-image-frame[style*='width'] img {
          width: 100%;
        }
        .novel-editor .memo-image.is-open img,
        .novel-editor .memo-image.is-selected img {
          outline: 2px solid var(--ui-link);
          outline-offset: 2px;
        }
        .novel-editor .memo-image-sizes,
        .novel-editor .memo-image-handle {
          display: none;
        }
        .novel-editor .memo-image-bar {
          position: absolute;
          z-index: 10;
          top: 8px;
          left: 8px;
        }
        .novel-editor .memo-image-open,
        .novel-editor .memo-image-sizes {
          border-radius: 0.5rem;
          box-shadow: 0 2px 8px rgb(0 0 0 / 0.25);
          white-space: nowrap;
        }
        .novel-editor .memo-image-open {
          position: absolute;
          top: 8px;
          left: 8px;
          min-height: 36px;
          padding: 0 0.75rem;
          background: rgb(0 0 0 / 0.65);
          color: #fff;
          font-size: 0.8125rem;
        }
        .novel-editor .memo-image-frame.is-small .memo-image-open {
          top: 0;
          left: calc(100% + 8px);
        }
        .novel-editor .memo-image.is-open .memo-image-open {
          display: none;
        }
        .novel-editor .memo-image.is-open .memo-image-sizes {
          display: flex;
          border: 1px solid var(--ui-divider);
          background: var(--ui-surface);
        }
        .novel-editor .memo-image-sizes button {
          min-width: 44px;
          min-height: 40px;
          padding: 0 0.5rem;
          color: var(--ui-text);
          font-size: 0.8125rem;
        }
        .novel-editor .memo-image-sizes button[aria-pressed='true'] {
          color: var(--ui-link);
          font-weight: 700;
        }
        /* 指でもつかめるよう、見た目より広い範囲で反応させる */
        .novel-editor .memo-image.is-open .memo-image-handle {
          display: flex;
          position: absolute;
          right: -16px;
          bottom: -16px;
          width: 44px;
          height: 44px;
          align-items: center;
          justify-content: center;
          cursor: nwse-resize;
          touch-action: none;
        }
        .novel-editor .memo-image-handle::before {
          content: '';
          width: 16px;
          height: 16px;
          border: 2px solid #fff;
          border-radius: 9999px;
          background: var(--ui-link);
          box-shadow: 0 1px 4px rgb(0 0 0 / 0.4);
        }
        .novel-editor .memo-image-uploading {
          color: var(--ui-muted);
          font-size: 0.875rem;
        }
      `}</style>
      <EditorRoot>
        <EditorContent
          extensions={extensions}
          className="rounded-lg border border-gray-200 bg-white shadow-sm"
          onCreate={({ editor }) => {
            viewRef.current = editor.view as EditorView
            // 初期値をマークダウンとしてセット
            const content = valueRef.current
            if (content) {
              editor.commands.setContent(content)
            }
          }}
          onUpdate={({ editor }) => {
            // マークダウン形式で保存
            const markdown =
              editor.storage.markdown?.getMarkdown() || editor.getText()
            onChange(markdown)
          }}
          editorProps={{
            handleDOMEvents: {
              keydown: (_view, event) => {
                // 日本語変換の確定Enterで、メニューの項目が選ばれないようにする
                if (event.isComposing) {
                  event.stopPropagation()
                  return false
                }
                return handleCommandNavigation(event)
              },
            },
            handlePaste: (view, event) => {
              const files = imageFiles(event.clipboardData)
              // 表計算ソフトなどは文字と一緒に画像も渡してくるため、文字を優先する
              if (!files.length || event.clipboardData.getData('text/plain')) {
                return false
              }
              event.preventDefault()
              uploadImages(view, files, view.state.selection.to)
              return true
            },
            handleDrop: (view, event, _slice, moved) => {
              const files = moved ? [] : imageFiles(event.dataTransfer)
              if (!files.length) return false
              event.preventDefault()
              const dropped = view.posAtCoords({
                left: event.clientX,
                top: event.clientY,
              })
              uploadImages(view, files, dropped?.pos ?? view.state.selection.to)
              return true
            },
            attributes: {
              class: 'prose prose-sm max-w-none focus:outline-none',
            },
          }}
        >
          {/* スラッシュコマンドメニュー */}
          <EditorCommand className="z-50 h-auto max-h-[330px] overflow-y-auto rounded-md border border-gray-200 bg-white px-1 py-2 shadow-lg">
            <EditorCommandEmpty className="px-2 py-1 text-sm text-gray-500">
              コマンドが見つかりません
            </EditorCommandEmpty>
            {/* 絞り込み時の並べ替えにListが必要（無いと例外で画面が落ちる） */}
            <EditorCommandList>
              {suggestionItems.map((item) => (
                <EditorCommandItem
                  value={[item.title, ...(item.searchTerms ?? [])].join(' ')}
                  onCommand={(val) => item.command?.(val)}
                  key={item.title}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-gray-100 aria-selected:bg-gray-100"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-gray-200 bg-white">
                    {item.icon}
                  </div>
                  <div className="flex-1">
                    <p className="font-medium">{item.title}</p>
                    <p className="text-xs text-gray-500">{item.description}</p>
                  </div>
                </EditorCommandItem>
              ))}
            </EditorCommandList>
          </EditorCommand>

          {/* テキスト選択時のバブルメニュー */}
          <EditorBubble
            tippyOptions={{
              placement: 'top',
            }}
            className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white p-1 shadow-lg"
          >
            <EditorBubbleItem
              onSelect={(editor) =>
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                (editor as any).chain().focus().toggleBold().run()
              }
            >
              <button
                type="button"
                className="rounded p-1.5 hover:bg-gray-100"
                title="太字"
              >
                <Bold className="h-4 w-4" />
              </button>
            </EditorBubbleItem>
            <EditorBubbleItem
              onSelect={(editor) =>
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                (editor as any).chain().focus().toggleItalic().run()
              }
            >
              <button
                type="button"
                className="rounded p-1.5 hover:bg-gray-100"
                title="斜体"
              >
                <Italic className="h-4 w-4" />
              </button>
            </EditorBubbleItem>
            <EditorBubbleItem
              onSelect={(editor) =>
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                (editor as any).chain().focus().toggleStrike().run()
              }
            >
              <button
                type="button"
                className="rounded p-1.5 hover:bg-gray-100"
                title="取り消し線"
              >
                <Strikethrough className="h-4 w-4" />
              </button>
            </EditorBubbleItem>
            <EditorBubbleItem
              onSelect={(editor) =>
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                (editor as any).chain().focus().toggleCode().run()
              }
            >
              <button
                type="button"
                className="rounded p-1.5 hover:bg-gray-100"
                title="コード"
              >
                <Code className="h-4 w-4" />
              </button>
            </EditorBubbleItem>
            <div className="mx-1 h-4 w-px bg-gray-300" />
            <EditorBubbleItem
              onSelect={(editor) => {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const typedEditor = editor as any
                const { from, to } = typedEditor.state.selection
                let hasImage = false
                typedEditor.state.doc.nodesBetween(from, to, (node) => {
                  if (node.type.name === 'image') hasImage = true
                })
                if (hasImage) {
                  // マスクは文字だけを残すので、そのまま実行すると画像が消える
                  setImageError('画像を含む範囲はマスクできません。')
                  return
                }
                const selectedText = typedEditor.state.doc.textBetween(from, to)
                if (selectedText) {
                  typedEditor
                    .chain()
                    .focus()
                    .insertContent(`[[MASK: ${selectedText}]]`)
                    .run()
                }
              }}
            >
              <button
                type="button"
                className="rounded p-1.5 hover:bg-gray-100"
                title="マスク（ネタバレ防止）"
              >
                <EyeOff className="h-4 w-4" />
              </button>
            </EditorBubbleItem>
          </EditorBubble>
        </EditorContent>
      </EditorRoot>
      <div className="mt-1 flex items-center gap-2 text-xs">
        <button
          type="button"
          className="flex items-center gap-1 rounded px-2 py-1 text-gray-600 hover:bg-gray-100"
          onClick={() => fileInputRef.current?.click()}
        >
          <ImagePlus className="h-4 w-4" />
          画像を追加
        </button>
        {imageError && (
          <span role="alert" className="text-red-600">
            {imageError}
          </span>
        )}
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept={MEMO_IMAGE_TYPES.join(',')}
        multiple
        className="hidden"
        aria-label="感想に差し込む画像"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          // 同じ画像を続けて選べるようにリセットする
          e.target.value = ''
          const view = viewRef.current
          if (view && files.length) {
            uploadImages(view, files, view.state.selection.to)
          }
        }}
      />
    </div>
  )
}
