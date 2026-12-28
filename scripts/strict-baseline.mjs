#!/usr/bin/env node
/**
 * 型チェックを厳しくしたときのエラー数を、ファイルごとに増やさないための検査。
 *
 *   node scripts/strict-baseline.mjs            増えていれば終了コード1
 *   node scripts/strict-baseline.mjs --update   減った分を記録に反映する
 *   node scripts/strict-baseline.mjs --list     エラーが残るファイルを表示する
 *
 * すべて0になったら、tsconfig.json の strict を有効にしてこの検査を削除する。
 */
import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const baselinePath = join(root, "scripts/strict-baseline.json");
// tsconfig.json で個別に無効化している項目も、明示して有効にする。
// NestJSのDTOはフレームワークが値を入れるため、プロパティの初期化は対象にしない
const flags =
  "--noEmit --pretty false --strict --strictNullChecks --strictBindCallApply --noImplicitAny --strictPropertyInitialization false".split(
    " ",
  );

function countErrors(app) {
  return new Promise((resolve, reject) => {
    execFile(
      "pnpm",
      ["exec", "tsc", ...flags],
      { cwd: join(root, app), maxBuffer: 64 * 1024 * 1024 },
      (error, stdout, stderr) => {
        const counts = {};
        for (const line of stdout.split("\n")) {
          const match = /^(\S.*)\(\d+,\d+\): error TS\d+:/.exec(line);
          if (!match) continue;
          const file = `${app}/${match[1]}`;
          counts[file] = (counts[file] ?? 0) + 1;
        }
        // エラーを読み取れないまま失敗したときに、0件と誤解しない
        if (error && Object.keys(counts).length === 0) {
          reject(
            new Error(
              `${app} の型チェックを実行できません\n${stdout}${stderr}`,
            ),
          );
        } else {
          resolve(counts);
        }
      },
    );
  });
}

const results = await Promise.all(["apps/api", "apps/web"].map(countErrors));
const current = Object.fromEntries(
  Object.entries(Object.assign({}, ...results)).sort(([a], [b]) =>
    a < b ? -1 : 1,
  ),
);
const total = Object.values(current).reduce((sum, n) => sum + n, 0);

if (process.argv.includes("--list")) {
  for (const [file, n] of Object.entries(current)) console.log(`${n}\t${file}`);
  process.exit(0);
}
const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
const increased = Object.entries(current).filter(
  ([file, n]) => n > (baseline[file] ?? 0),
);
if (increased.length > 0) {
  console.error("厳しい型チェックのエラーが増えています:");
  for (const [file, n] of increased) {
    console.error(`  ${file}: ${baseline[file] ?? 0} → ${n}`);
  }
  console.error(
    "詳細は対象のappで tsc --noEmit --strict --strictNullChecks を実行",
  );
  process.exit(1);
}

const decreased = Object.keys(baseline).filter(
  (file) => (current[file] ?? 0) < baseline[file],
);
if (process.argv.includes("--update")) {
  writeFileSync(baselinePath, `${JSON.stringify(current, null, 2)}\n`);
} else if (decreased.length > 0) {
  // 記録を更新しないと、減らした分だけ後から増やせてしまう
  console.error("エラーが減っています。--update で記録を更新してください:");
  for (const file of decreased) {
    console.error(`  ${file}: ${baseline[file]} → ${current[file] ?? 0}`);
  }
  process.exit(1);
}
console.log(`✓ 残り${total}件（${Object.keys(current).length}ファイル）`);
