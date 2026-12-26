import { Schema } from '@tiptap/pm/model'
import { EditorState, TextSelection } from '@tiptap/pm/state'
import { insertImages } from './memo-image'

jest.mock('novel/extensions', () => ({ TiptapImage: { extend: jest.fn() } }))

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'text*' },
    bulletList: { group: 'block', content: 'listItem+' },
    listItem: { content: 'paragraph block*' },
    codeBlock: { group: 'block', content: 'text*', code: true },
    image: { group: 'block', attrs: { src: {} } },
    text: {},
  },
})
const p = (text = '') =>
  schema.node('paragraph', null, text ? schema.text(text) : [])
const insert = (blocks: ReturnType<typeof p>[], pos: number, urls = ['a']) => {
  const doc = schema.node('doc', null, blocks)
  const state = EditorState.create({
    doc,
    selection: TextSelection.create(doc, pos),
  })
  const tr = insertImages(state, pos, urls)
  tr.doc.check()
  return tr
}
const outline = (tr: ReturnType<typeof insert>) => {
  const result: string[] = []
  tr.doc.forEach((node) => {
    result.push(
      node.type.name === 'image' ? `<${node.attrs.src}>` : node.textContent
    )
  })
  return result
}

describe('insertImages()', () => {
  it('文の途中では段落を分けて間に差し込む', () => {
    expect(outline(insert([p('前後')], 2))).toEqual(['前', '<a>', '後'])
  })

  it('段落の先頭と末尾では空の段落を作らない', () => {
    expect(outline(insert([p('前'), p('後')], 4))).toEqual(['前', '<a>', '後'])
    expect(outline(insert([p('前'), p('後')], 2))).toEqual(['前', '<a>', '後'])
  })

  it('空の段落を画像で置き換える', () => {
    expect(outline(insert([p('前'), p(), p('後')], 4))).toEqual([
      '前',
      '<a>',
      '後',
    ])
  })

  it('画像で終わるときは続きを書ける段落を足し、カーソルを移す', () => {
    const tr = insert([p()], 1)
    expect(outline(tr)).toEqual(['<a>', ''])
    expect(tr.selection.$from.parent.type.name).toBe('paragraph')
    expect(tr.selection.from).toBe(2)
  })

  it('複数の画像を選んだ順に並べる', () => {
    expect(outline(insert([p('前後')], 2, ['a', 'b']))).toEqual([
      '前',
      '<a>',
      '<b>',
      '後',
    ])
  })

  it('コードブロックは分割せず後ろに差し込む', () => {
    const code = schema.node('codeBlock', null, schema.text('code'))
    expect(outline(insert([code, p('後')], 3))).toEqual(['code', '<a>', '後'])
  })

  it.each([
    ['空の項目', '', 3],
    ['項目の先頭', '項目', 3],
    ['項目の途中', '項目', 4],
  ])('箇条書きの%sでも構造を壊さない', (_label, text, pos) => {
    const list = schema.node('bulletList', null, [
      schema.node('listItem', null, [p(text)]),
    ])
    const tr = insert([list, p('後')], pos)
    expect(tr.doc.textContent).toBe(`${text}後`)
    expect(JSON.stringify(tr.doc.toJSON())).toContain('"image"')
  })
})
