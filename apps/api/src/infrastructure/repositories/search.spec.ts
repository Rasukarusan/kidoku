import { MeiliSearch } from 'meilisearch';
import { BookSearchDocument } from '../../domain/repositories/search';
import { SearchRepository } from './search';

it('treats an absent search index as already deleted', async () => {
  const client = {
    index: jest.fn().mockReturnValue({
      deleteDocument: jest.fn().mockResolvedValue({ taskUid: 1 }),
    }),
    waitForTask: jest.fn().mockResolvedValue({
      status: 'failed',
      error: { code: 'index_not_found' },
    }),
  };
  await expect(
    new SearchRepository(client as unknown as MeiliSearch).deleteDocument('99'),
  ).resolves.toBeUndefined();
});

it('does not hide authentication errors while invalidating private search data', async () => {
  const error = { code: 'invalid_api_key' };
  const client = {
    index: jest
      .fn()
      .mockReturnValue({ deleteDocument: jest.fn().mockRejectedValue(error) }),
  };
  await expect(
    new SearchRepository(client as unknown as MeiliSearch).deleteDocument('99'),
  ).rejects.toBe(error);
});

it('indexes memos without image URLs', async () => {
  const addDocuments = jest.fn();
  const client = { index: jest.fn().mockReturnValue({ addDocuments }) };
  const document = {
    id: '1',
    memo: '前\n\n![](https://example.com/a.webp)\n\n後',
  } as BookSearchDocument;
  const repository = new SearchRepository(client as unknown as MeiliSearch);
  await repository.addDocuments([document]);
  await repository.updateDocument(document);
  expect(addDocuments.mock.calls).toEqual([
    [[{ id: '1', memo: '前\n\n後' }]],
    [[{ id: '1', memo: '前\n\n後' }]],
  ]);
});
