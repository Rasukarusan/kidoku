import prisma from '@/libs/prisma'

// 登録元によって「村上春樹」「村上 春樹」のように表記が揺れるため、空白・全半角・大小文字の差を無視する。
const normalize = (value: string) =>
  value.normalize('NFKC').replace(/\s/g, '').toLowerCase()

/** 著者名（共著者を含む）に部分一致する自分のアイテムのIDを返す。 */
export async function findPersonalItemIdsByAuthor(
  userId: string,
  author: string
) {
  const needle = normalize(author)
  const items = await prisma.item.findMany({
    where: { userId },
    select: { id: true, attributes: true },
  })
  return items
    .filter(({ attributes }) => {
      const authors = (attributes as { authors?: unknown } | null)?.authors
      return (
        Array.isArray(authors) &&
        authors.some(
          (name) => typeof name === 'string' && normalize(name).includes(needle)
        )
      )
    })
    .map(({ id }) => id)
}
