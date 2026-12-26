import type { Node } from '@tiptap/pm/model'
import { NodeSelection } from '@tiptap/pm/state'
import type { EditorView, NodeView } from '@tiptap/pm/view'
import { clampImageWidth } from '@/utils/markdown'

// 画面上部に固定表示されるヘッダーの高さ
const HEADER_HEIGHT = 64
const BAR_MARGIN = 8
// 右下のつまみと重ならないように空ける高さ
const HANDLE_SPACE = 36
// これ以下の幅では「サイズ変更」が画像を隠してしまうため、画像の右に出す
const SMALL_WIDTH = 60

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

const removeImage = (view: EditorView, pos: number): void => {
  const node = view.state.doc.nodeAt(pos)
  if (node?.type.name !== 'image') return
  view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize))
}

/**
 * サイズを変えられる画像表示。画像かその左上の「サイズ変更」を押すと、
 * サイズのボタンと右下のつまみが出る。
 * 幅は本文に対する%で持つので、画面の広さが変わっても比率が保たれる。
 *
 * ボタンの表示はエディタの選択状態に頼らない。スマホではキーボードの開閉などで
 * 選択が変わることがあり、連動させるとボタンが消えてしまうため。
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
  const openButton = document.createElement('button')
  openButton.type = 'button'
  openButton.className = 'memo-image-open'
  openButton.textContent = 'サイズ変更'
  const bar = document.createElement('div')
  bar.className = 'memo-image-bar'
  bar.append(sizes)
  frame.append(image, openButton, handle)
  dom.append(bar, frame)

  const isControl = (target: EventTarget | null) =>
    [bar, openButton, handle].some((element) =>
      element.contains(target as HTMLElement)
    )

  const closeOnOutside = (event: Event) => {
    if (!dom.contains(event.target as HTMLElement)) close()
  }
  // 縦長の画像でもボタンが画面の外に出ないよう、見えている範囲の上端に寄せる
  const keepSizesVisible = () => {
    const top = dom.getBoundingClientRect().top
    const visibleTop = HEADER_HEIGHT + (window.visualViewport?.offsetTop ?? 0)
    const lowest = dom.offsetHeight - sizes.offsetHeight - HANDLE_SPACE
    // 低い画像では、画像とつまみを隠さないように画像の上に出す
    bar.style.top =
      lowest < BAR_MARGIN
        ? `${-sizes.offsetHeight - BAR_MARGIN}px`
        : `${Math.min(Math.max(0, visibleTop - top) + BAR_MARGIN, lowest)}px`
  }
  const open = () => {
    dom.classList.add('is-open')
    keepSizesVisible()
    // 本の詳細パネルのように、ページ以外がスクロールする場合も拾う
    window.addEventListener('scroll', keepSizesVisible, true)
    window.visualViewport?.addEventListener('resize', keepSizesVisible)
    document.addEventListener('pointerdown', closeOnOutside, true)
    document.addEventListener('keydown', closeOnOutside, true)
  }
  const close = () => {
    dom.classList.remove('is-open')
    bar.style.top = ''
    window.removeEventListener('scroll', keepSizesVisible, true)
    window.visualViewport?.removeEventListener('resize', keepSizesVisible)
    document.removeEventListener('pointerdown', closeOnOutside, true)
    document.removeEventListener('keydown', closeOnOutside, true)
  }

  let isTouch = false
  dom.addEventListener(
    'pointerdown',
    (event) => {
      isTouch = event.pointerType === 'touch'
    },
    true
  )
  // フォーカスが移ると、画像の選択が外れたりキーボードが開いて画面が狭くなったりする
  dom.addEventListener('mousedown', (event) => {
    if (isTouch || isControl(event.target)) event.preventDefault()
  })
  image.addEventListener('click', open)
  openButton.addEventListener('click', open)

  const showWidth = (width: number | null) => {
    frame.style.width = width ? `${width}%` : ''
    frame.classList.toggle('is-small', !!width && width <= SMALL_WIDTH)
  }
  const commit = (width: number | null) => {
    const pos = getPos()
    if (pos !== undefined) setImageWidth(view, pos, width)
  }

  const buttons = SIZES.map(({ label, width }) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = label
    button.addEventListener('click', () => commit(width))
    sizes.append(button)
    return { button, width }
  })

  const removeButton = document.createElement('button')
  removeButton.type = 'button'
  removeButton.textContent = '削除'
  removeButton.addEventListener('click', () => {
    const pos = getPos()
    if (pos !== undefined) removeImage(view, pos)
  })
  sizes.append(removeButton)

  const render = () => {
    if (image.getAttribute('src') !== node.attrs.src) {
      image.src = node.attrs.src
    }
    image.alt = node.attrs.alt ?? ''
    showWidth(node.attrs.width)
    if (dom.classList.contains('is-open')) keepSizesVisible()
    buttons.forEach(({ button, width }) =>
      button.setAttribute('aria-pressed', String(width === node.attrs.width))
    )
  }
  render()

  let drag: { startX: number; startWidth: number; width: number } | null = null
  // 本の詳細パネルは右スワイプで閉じるため、つまみのドラッグを伝えない
  ;['touchstart', 'touchmove', 'touchend'].forEach((type) =>
    handle.addEventListener(type, (event) => event.stopPropagation(), {
      passive: true,
    })
  )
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
    // 指での操作はここで処理する。エディタに渡すとフォーカスが移ってキーボードが開く
    stopEvent: (event) =>
      isControl(event.target) ||
      (isTouch && /^(mouse|click|touch)/.test(event.type)),
    ignoreMutation: () => true,
    destroy: close,
  }
}
