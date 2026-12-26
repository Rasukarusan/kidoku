import { TiptapImage } from 'novel/extensions'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import type { EditorState, Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { EditorView } from '@tiptap/pm/view'
import {
  formatImageSrc,
  parseImageSrc,
  serializeImageAsBlock,
} from '@/utils/markdown'
import { createImageNodeView } from './memo-image-view'

type PlaceholderMeta = { add?: { id: object; pos: number }; remove?: object }

const placeholderKey = new PluginKey<DecorationSet>('memo-image-upload')

/** アップロード中の差し込み位置に仮表示を出し、編集に追従させるプラグイン */
const placeholderPlugin = () =>
  new Plugin<DecorationSet>({
    key: placeholderKey,
    state: {
      init: () => DecorationSet.empty,
      apply(tr, decorations) {
        const set = decorations.map(tr.mapping, tr.doc)
        const meta = tr.getMeta(placeholderKey) as PlaceholderMeta | undefined
        if (meta?.add) {
          const element = document.createElement('span')
          element.className = 'memo-image-uploading'
          element.textContent = '画像をアップロード中...'
          return set.add(tr.doc, [
            Decoration.widget(meta.add.pos, element, { id: meta.add.id }),
          ])
        }
        if (meta?.remove) {
          return set.remove(
            set.find(undefined, undefined, (spec) => spec.id === meta.remove)
          )
        }
        return set
      },
    },
    props: {
      decorations: (state) => placeholderKey.getState(state),
    },
  })

/** 感想の段落の間に置く画像ノード。`![](url)` として保存される */
export const MemoImage = TiptapImage.extend({
  addStorage() {
    return {
      markdown: { serialize: serializeImageAsBlock, parse: {} },
    }
  },
  addAttributes() {
    const parseSrc = (element: HTMLElement) =>
      parseImageSrc(element.getAttribute('src') ?? '')
    return {
      ...this.parent?.(),
      src: {
        default: null,
        parseHTML: (element: HTMLElement) => parseSrc(element).src,
        // エディタ内のコピー&ペーストでも幅が残るよう、保存時と同じ形で出力する
        renderHTML: ({ src, width }) => ({ src: formatImageSrc(src, width) }),
      },
      width: {
        default: null,
        parseHTML: (element: HTMLElement) => parseSrc(element).width,
        rendered: false,
      },
    }
  },
  addNodeView() {
    return ({ node, editor, getPos }) =>
      createImageNodeView(node, editor.view, getPos)
  },
  addProseMirrorPlugins() {
    return [placeholderPlugin()]
  },
})

/**
 * 指定位置に画像を差し込むトランザクションを作る。
 * 空の段落は画像で置き換え、文の途中なら段落を分割してその間に入れる。
 */
export const insertImages = (
  state: EditorState,
  pos: number,
  urls: string[]
): Transaction => {
  const { schema, doc, tr } = state
  const nodes = urls.map((src) => schema.nodes.image.create({ src }))
  const size = nodes.reduce((sum, node) => sum + node.nodeSize, 0)
  const $pos = doc.resolve(pos)
  const { parent } = $pos
  let start = pos

  if (parent.isTextblock) {
    const container = $pos.node(-1)
    const index = $pos.index(-1)
    const isEmptyParagraph =
      parent.type.name === 'paragraph' && parent.content.size === 0
    if (
      isEmptyParagraph &&
      container.canReplaceWith(index, index + 1, schema.nodes.image)
    ) {
      start = $pos.before()
      tr.delete(start, $pos.after())
    } else if (
      parent.type.spec.code ||
      $pos.parentOffset === parent.content.size
    ) {
      start = $pos.after()
    } else if (
      $pos.parentOffset === 0 &&
      container.canReplaceWith(index, index, schema.nodes.image)
    ) {
      start = $pos.before()
    } else {
      tr.split(pos)
      start = pos + 1
    }
  }

  tr.insert(start, nodes)
  const end = start + size
  // 画像で終わると続きを書く場所がなくなるため、空の段落を足す
  if (end === tr.doc.content.size) {
    tr.insert(end, schema.nodes.paragraph.create())
  }
  // カーソルが差し込み位置にあったときだけ、画像の直後へ移す
  if (state.selection.empty && state.selection.from === pos) {
    tr.setSelection(TextSelection.near(tr.doc.resolve(end)))
  }
  return tr
}

/**
 * 画像をアップロードし、完了後に差し込む。
 * 複数の画像は選んだ順に並べ、失敗した画像があれば最初のエラーを投げる。
 */
export const uploadImagesAt = async (
  view: EditorView,
  files: File[],
  pos: number,
  upload: (file: File) => Promise<string>
): Promise<void> => {
  const id = {}
  view.dispatch(view.state.tr.setMeta(placeholderKey, { add: { id, pos } }))

  const results = await Promise.allSettled(files.map(upload))
  if (view.isDestroyed) return

  const urls = results.flatMap((result) =>
    result.status === 'fulfilled' ? [result.value] : []
  )
  const placeholder = placeholderKey
    .getState(view.state)
    ?.find(undefined, undefined, (spec) => spec.id === id)[0]
  // アップロード中に差し込み位置ごと消された場合は末尾に入れる
  const target = placeholder?.from ?? view.state.doc.content.size
  const tr = urls.length
    ? insertImages(view.state, target, urls)
    : view.state.tr
  view.dispatch(tr.setMeta(placeholderKey, { remove: id }))

  const failed = results.find((result) => result.status === 'rejected')
  if (failed) throw (failed as PromiseRejectedResult).reason
}
