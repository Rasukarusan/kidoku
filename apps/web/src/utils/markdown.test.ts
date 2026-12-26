import {
  formatImageSrc,
  parseImageSrc,
  serializeImageAsBlock,
  expandBlankLines,
  serializeParagraphPreservingBlank,
  stripMarkdownImages,
} from './markdown'

const NBSP = String.fromCharCode(0xa0)

describe('expandBlankLines()', () => {
  it('段落区切り(空行1つ)はそのまま維持されること', () => {
    const input = 'A\n\nB'
    expect(expandBlankLines(input)).toBe('A\n\nB')
  })

  it('単一改行はそのまま維持されること(remark-breaks側で処理するため)', () => {
    const input = 'A\nB'
    expect(expandBlankLines(input)).toBe('A\nB')
  })

  it('空行2つ(改行3つ)が空段落1つに展開されること', () => {
    const input = 'A\n\n\nB'
    expect(expandBlankLines(input)).toBe(`A\n\n${NBSP}\n\nB`)
  })

  it('空行3つ(改行4つ)が空段落2つに展開されること', () => {
    const input = 'A\n\n\n\nB'
    expect(expandBlankLines(input)).toBe(`A\n\n${NBSP}\n\n${NBSP}\n\nB`)
  })

  it('CRLFが正規化されて処理されること', () => {
    const input = 'A\r\n\r\n\r\nB'
    expect(expandBlankLines(input)).toBe(`A\n\n${NBSP}\n\nB`)
  })

  it('空文字の場合は空文字が返ること', () => {
    expect(expandBlankLines('')).toBe('')
  })
})

describe('serializeParagraphPreservingBlank()', () => {
  // tiptap-markdown の MarkdownSerializerState を模したフェイク
  const createFakeState = () => {
    const calls: string[] = []
    return {
      calls,
      write: (content: string) => calls.push(`write:${content}`),
      renderInline: () => calls.push('renderInline'),
      closeBlock: () => calls.push('closeBlock'),
    }
  }

  it('空段落(childCount=0)はNBSPを書き出してブロックを閉じること', () => {
    const state = createFakeState()
    serializeParagraphPreservingBlank(state, { childCount: 0 })
    expect(state.calls).toEqual([`write:${NBSP}`, 'closeBlock'])
  })

  it('中身のある段落はrenderInlineしてブロックを閉じること', () => {
    const state = createFakeState()
    serializeParagraphPreservingBlank(state, { childCount: 1 })
    expect(state.calls).toEqual(['renderInline', 'closeBlock'])
  })
})

describe('stripMarkdownImages()', () => {
  it('画像だけを取り除き、本文とリンクは残すこと', () => {
    expect(
      stripMarkdownImages(
        '前\n\n![](https://example.com/a.webp)\n\n後 [リンク](https://example.com)'
      )
    ).toBe('前\n\n後 [リンク](https://example.com)')
  })

  it('URLにエスケープされた括弧があっても残骸を残さないこと', () => {
    expect(
      stripMarkdownImages('![図](https://example.com/a\\(1\\).png)後')
    ).toBe('後')
  })
})

describe('画像の表示幅', () => {
  const url = 'https://example.com/a.webp'

  it('保存した幅をそのまま読み戻せること', () => {
    expect(parseImageSrc(formatImageSrc(url, 50))).toEqual({
      src: url,
      width: 50,
    })
  })

  it('幅の指定がないURLや別のフラグメントは変えないこと', () => {
    expect(formatImageSrc(url, null)).toBe(url)
    expect(parseImageSrc(`${url}#top`)).toEqual({
      src: `${url}#top`,
      width: null,
    })
  })

  it('手書きされた範囲外の幅を10〜100%に収めること', () => {
    expect(parseImageSrc(`${url}#w=999`).width).toBe(100)
    expect(parseImageSrc(`${url}#w=0`).width).toBe(10)
  })

  it('幅つきの画像をMarkdownに書き出すこと', () => {
    const write = jest.fn()
    serializeImageAsBlock(
      { esc: (text: string) => text, write, closeBlock: jest.fn() },
      { attrs: { src: url, alt: null, width: 50 } }
    )
    expect(write).toHaveBeenCalledWith(`![](${url}#w=50)`)
  })
})
