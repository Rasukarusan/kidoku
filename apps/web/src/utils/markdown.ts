/**
 * Markdown表示用のユーティリティ
 */

// ノーブレークスペース(U+00A0)。Markdownで「空段落」を表現するために使う。
const NBSP = String.fromCharCode(0xa0)

/**
 * 連続した空行を保持するために、3つ以上連続する改行を「空段落」に展開する。
 *
 * CommonMark（react-markdown）では、段落区切りの`\n\n`を超える連続空行は
 * すべて1段落分の間隔に詰められてしまう。入力どおりの縦の間隔を表示で
 * 再現するため、余分な空行ぶんだけノーブレークスペース(U+00A0)のみの
 * 段落を挿入する。
 *
 * 例: `A\n\n\n\nB`（A と B の間に空行2つ）
 *   → 空段落(U+00A0のみの段落)を2つ挿入する
 *
 * 単一改行（`\n`）はそのまま残し、`remark-breaks`側で`<br>`に変換させる。
 */
export const expandBlankLines = (markdown: string): string => {
  // 改行コードを統一してから処理する
  const normalized = markdown.replace(/\r\n/g, '\n')

  return normalized.replace(/\n{3,}/g, (match) => {
    // 連続する改行数 N のうち、段落区切り(2)を超えたぶんが「余分な空行」
    const extraBlankLines = match.length - 2
    return '\n\n' + `${NBSP}\n\n`.repeat(extraBlankLines)
  })
}

/**
 * Markdownの画像記法を取り除く。
 *
 * 一覧の抜粋や文字数など、画像のURLを本文として扱いたくない箇所で使う。
 */
export const stripMarkdownImages = (markdown: string): string =>
  markdown.replace(/!\[[^\]]*\]\((?:\\.|[^)\\])*\)\s*/g, '')

const IMAGE_WIDTH_PATTERN = /#w=(\d{1,3})$/
export const MIN_IMAGE_WIDTH = 10

/**
 * 画像URLの末尾の `#w=50` を表示幅（本文の幅に対する%）として読み取る。
 *
 * Markdownには画像の幅を書く記法がないため、URLのフラグメントに持たせる。
 * フラグメントはサーバーに送られないので、他のアプリで開いても画像は表示される。
 */
export const parseImageSrc = (
  value: string
): { src: string; width: number | null } => {
  const match = IMAGE_WIDTH_PATTERN.exec(value)
  if (!match) return { src: value, width: null }
  return {
    src: value.slice(0, match.index),
    width: clampImageWidth(Number(match[1])),
  }
}

export const formatImageSrc = (src: string, width: number | null): string =>
  width ? `${src}#w=${width}` : src

export const clampImageWidth = (width: number): number =>
  Math.min(100, Math.max(MIN_IMAGE_WIDTH, Math.round(width)))

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * tiptap-markdown用のParagraph直列化関数。
 *
 * prosemirror-markdownの標準実装は空段落（ユーザーがEnterで空けた行）を
 * serialize時に黙って削除してしまう。空段落をNBSPのみの段落として出力する
 * ことで、保存後も空行が保持されるようにする。
 *
 * @param state tiptap-markdownのMarkdownSerializerState
 * @param node ProseMirrorのparagraphノード
 */
export const serializeParagraphPreservingBlank = (
  state: any,
  node: any
): void => {
  if (node.childCount === 0) {
    // 空段落はNBSPを書き出してブロックとして残す（消されないように）
    state.write(NBSP)
  } else {
    state.renderInline(node)
  }
  state.closeBlock(node)
}

/**
 * tiptap-markdown用の画像直列化関数。
 *
 * 標準実装はインライン画像を前提としていてブロックを閉じないため、
 * 画像の直後の段落が同じ行につながってしまう。
 */
export const serializeImageAsBlock = (state: any, node: any): void => {
  const alt = state.esc(node.attrs.alt || '')
  const src = formatImageSrc(node.attrs.src, node.attrs.width).replace(
    /[()]/g,
    '\\$&'
  )
  state.write(`![${alt}](${src})`)
  state.closeBlock(node)
}

/* eslint-enable @typescript-eslint/no-explicit-any */
