import assert from "node:assert/strict";
import { test } from "node:test";
import { findViolations } from "./factory-policy.mjs";

const repo = { full_name: "o/r" };
const file = (filename, extra = {}) => ({
  filename,
  status: "modified",
  changes: 2,
  patch: "@@ -1 +1 @@\n-const a = 1\n+const a = 2",
  ...extra,
});
const check = (
  files,
  { labels = ["factory"], stopped = false, ...pull } = {},
) =>
  findViolations({
    pull: {
      labels: labels.map((name) => ({ name })),
      head: { repo },
      base: { repo },
      changed_files: files.length,
      ...pull,
    },
    files,
    stopped,
  });
const spec = "apps/api/src/domain/models/book.spec.ts";
const source = "apps/web/src/utils/string.ts";

test("小さな変更は合格する", () => {
  assert.deepEqual(check([file(source), file(spec)]), []);
});

test("factoryラベルのないPRは判定しない", () => {
  assert.deepEqual(
    check([file(".github/workflows/ci.yml")], { labels: [] }),
    [],
  );
});

for (const path of [
  ".github/workflows/ci.yml",
  "scripts/factory-policy.mjs",
  "package.json",
  "apps/web/prisma/schema.prisma",
  "apps/web/src/pages/global.css",
  "apps/web/src/pages/api/auth/[...nextauth].ts",
  "apps/web/src/pages/api/graphql.ts",
  "apps/web/src/components/input/SuiPriceInput.tsx",
  "apps/api/src/infrastructure/sui/verifier.ts",
  "apps/api/src/domain/models/purchase.ts",
  "apps/api/src/application/usecases/users/delete-user.ts",
]) {
  test(`人の確認が必要: ${path}`, () => {
    assert.equal(check([file(path)]).length, 1);
  });
}

test("保護された場所から名前を変えても不合格", () => {
  const previous_filename = "apps/web/src/libs/auth/init.ts";
  assert.equal(check([file(source, { previous_filename })]).length, 1);
});

test("300行を超えると不合格", () => {
  assert.deepEqual(check([file(source, { changes: 300 })]), []);
  assert.equal(check([file(source, { changes: 301 })]).length, 1);
});

test("停止中、フォーク、取得漏れは不合格", () => {
  assert.equal(check([file(source)], { stopped: true }).length, 1);
  assert.equal(check([file(source)], { head: { repo: null } }).length, 1);
  assert.equal(check([file(source)], { changed_files: 101 }).length, 1);
  assert.equal(check([file(source, { patch: undefined })]).length, 1);
});

test("検査を無効にする記述は不合格", () => {
  for (const line of [
    "// @ts-ignore",
    "/* eslint-disable */",
    "const a = b as any",
    "const a: any = b",
    "const a = b as unknown as C",
  ]) {
    assert.equal(check([file(source, { patch: `+${line}` })]).length, 1, line);
  }
  // 取り除く変更は問題ない
  assert.deepEqual(check([file(source, { patch: "-const a: any = b" })]), []);
});

test("テストを弱める変更は不合格", () => {
  for (const patch of [
    "+  it.skip('a', () => {})",
    "+test.describe.only('a', () => {})",
    "+xit('a', () => {})",
    "-  expect(a).toBe(1)",
  ]) {
    assert.equal(check([file(spec, { patch })]).length, 1, patch);
  }
  assert.equal(check([file(spec, { status: "removed" })]).length, 1);
  assert.deepEqual(
    check([
      file(spec, { patch: "-  expect(a).toBe(1)\n+  expect(a).toBe(2)" }),
    ]),
    [],
  );
});
