import type { Node } from '@tiptap/pm/model'
import { NodeSelection } from '@tiptap/pm/state'
import type { EditorView, NodeView } from '@tiptap/pm/view'
import { clampImageWidth } from '@/utils/markdown'

const SIZES: { label: string; width: number | null }[] = [
  { label: '自動', width: null },
  { label: '小', width: 25 },
  { label: '中', width: 50 },
  { label: '大', width: 75 },
  { label: '全幅', width: 100 },
]

/** 画像の幅を変え、続けて調整できるように選択したままにする */
const setImageWidth = (
  view: EditorView,
  pos: number,
  width: number | null
): void => {
  const node = view.state.doc.nodeAt(pos)
  if (node?.type.name !== 'image' || node.attrs.width === width) return
  const tr = view.state.tr.setNodeMarkup(pos, undefined, {
    ...node.attrs,
    width,
  })
  view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)))
}

/**
 * 選択すると、サイズのボタンと右下のつまみが出る画像表示。
 * 幅は本文に対する%で持つので、画面の広さが変わっても比率が保たれる。
 */
export const createImageNodeView = (
  initialNode: Node,
  view: EditorView,
  getPos: () => number | undefined
): NodeView => {
  let node = initialNode

  const dom = document.createElement('div')
  dom.className = 'memo-image'
  dom.contentEditable = 'false'
  const frame = document.createElement('div')
  frame.className = 'memo-image-frame'
  const image = document.createElement('img')
  const handle = document.createElement('span')
  handle.className = 'memo-image-handle'
  const sizes = document.createElement('div')
  sizes.className = 'memo-image-sizes'
  sizes.setAttribute('role', 'group')
  sizes.setAttribute('aria-label', '画像のサイズ')
  frame.append(image, handle)
  dom.append(frame, sizes)

  const showWidth = (width: number | null) => {
    frame.style.width = width ? `${width}%` : ''
  }
  const commit = (width: number | null) => {
    const pos = getPos()
    if (pos !== undefined) setImageWidth(view, pos, width)
  }

  const buttons = SIZES.map(({ label, width }) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = label
    // フォーカスが移って画像の選択が外れるのを防ぐ
    button.addEventListener('mousedown', (event) => event.preventDefault())
    button.addEventListener('click', () => commit(width))
    sizes.append(button)
    return { button, width }
  })

  const render = () => {
    if (image.getAttribute('src') !== node.attrs.src) {
      image.src = node.attrs.src
    }
    image.alt = node.attrs.alt ?? ''
    showWidth(node.attrs.width)
    buttons.forEach(({ button, width }) =>
      button.setAttribute('aria-pressed', String(width === node.attrs.width))
    )
  }
  render()

  let drag: { startX: number; startWidth: number; width: number } | null = null
  handle.addEventListener('mousedown', (event) => event.preventDefault())
  handle.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    handle.setPointerCapture(event.pointerId)
    drag = { startX: event.clientX, startWidth: frame.offsetWidth, width: 0 }
  })
  handle.addEventListener('pointermove', (event) => {
    if (!drag) return
    const width = drag.startWidth + event.clientX - drag.startX
    drag.width = clampImageWidth((width / dom.clientWidth) * 100)
    showWidth(drag.width)
  })
  // 確定は指を離したときの1回だけにし、元に戻す操作も1回で済むようにする
  handle.addEventListener('pointerup', () => {
    if (drag?.width) commit(drag.width)
    drag = null
  })
  handle.addEventListener('pointercancel', () => {
    drag = null
    render()
  })

  return {
    dom,
    update(next) {
      if (next.type !== node.type) return false
      node = next
      render()
      return true
    },
    selectNode: () => dom.classList.add('is-selected'),
    deselectNode: () => dom.classList.remove('is-selected'),
    stopEvent: (event) =>
      handle.contains(event.target as HTMLElement) ||
      sizes.contains(event.target as HTMLElement),
    ignoreMutation: () => true,
  }
}
