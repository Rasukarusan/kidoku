#!/usr/bin/env node
/**
 * 自動PR工場のPR（`factory` ラベル付き）が、人の確認なしでマージしてよい範囲かを判定する。
 * ラベルのないPRは対象外で、常に合格する。
 *
 * PRのコードは実行せず、GitHub APIで取得した差分だけを見る。
 */
import { pathToFileURL } from "node:url";

export const LABEL = "factory";
export const STOP_LABEL = "factory-stop";
export const MAX_CHANGED_LINES = 300;

// 変更してよい場所。ここにないファイルは人が確認する
const ALLOWED = [
  /^apps\/(web|api)\/src\/.+\.tsx?$/,
  /^apps\/web\/e2e\/.+\.ts$/,
  /^scripts\/strict-baseline\.json$/,
];

// 変更してよい場所の中でも、認証・課金・秘密情報・外部公開APIは人が確認する
const PROTECTED =
  /auth|codex|mcp|stripe|sui[/.-]|sui[A-Z]|purchase|payment|checkout|token|cipher|crypt|secret|admin|graphql|delete-user|injection-tokens|app\.module|main\.ts$/i;

const TEST_FILE = /\.(spec|test)\.tsx?$/;
const DISABLED_TEST =
  /\b(?:describe|it|test)(?:\.\w+)*\.(?:skip|only|fixme|todo|fails?)\b|\b(?:xit|xtest|xdescribe|fit|fdescribe)\s*\(/;
const SUPPRESSION =
  /@ts-(?:ignore|expect-error|nocheck)|eslint-disable|istanbul ignore|\bas any\b|:\s*any\b|as unknown as/;

const linesOf = (patch, sign) =>
  patch
    .split("\n")
    .filter((line) => line.startsWith(sign))
    .map((line) => line.slice(1));

const count = (lines, pattern) =>
  lines.filter((line) => pattern.test(line)).length;

/** @returns {string[]} 自動マージできない理由。空なら合格 */
export function findViolations({ pull, files, stopped }) {
  if (!pull.labels.some((label) => label.name === LABEL)) return [];

  const violations = [];
  if (stopped) {
    violations.push(`${STOP_LABEL} ラベルのIssueが開いているため停止中です`);
  }
  if (pull.head.repo?.full_name !== pull.base.repo.full_name) {
    violations.push("フォークからのPRは対象外です");
  }
  if (files.length !== pull.changed_files) {
    violations.push("変更ファイルをすべて取得できませんでした");
  }
  const lines = files.reduce((sum, file) => sum + file.changes, 0);
  if (lines > MAX_CHANGED_LINES) {
    violations.push(
      `変更が${lines}行あり、上限の${MAX_CHANGED_LINES}行を超えています`,
    );
  }

  for (const file of files) {
    const names = [file.filename, file.previous_filename].filter(Boolean);
    for (const name of names) {
      if (!ALLOWED.some((pattern) => pattern.test(name))) {
        violations.push(`${name}: 自動マージの対象外の場所です`);
      } else if (PROTECTED.test(name)) {
        violations.push(`${name}: 人の確認が必要な機能です`);
      }
    }
    if (file.changes > 0 && file.patch === undefined) {
      violations.push(`${file.filename}: 差分を取得できませんでした`);
      continue;
    }

    const added = linesOf(file.patch ?? "", "+");
    const removed = linesOf(file.patch ?? "", "-");
    if (added.some((line) => SUPPRESSION.test(line))) {
      violations.push(
        `${file.filename}: 型やlintの検査を無効にする記述があります`,
      );
    }
    if (names.some((name) => TEST_FILE.test(name))) {
      if (file.status === "removed") {
        violations.push(`${file.filename}: テストを削除しています`);
      } else if (added.some((line) => DISABLED_TEST.test(line))) {
        violations.push(`${file.filename}: テストを無効にする記述があります`);
      } else if (count(added, /\bexpect\(/) < count(removed, /\bexpect\(/)) {
        violations.push(`${file.filename}: テストの確認項目が減っています`);
      }
    }
  }
  return violations;
}

async function main() {
  const { GITHUB_TOKEN, GITHUB_REPOSITORY, PR_NUMBER } = process.env;
  const api = async (path) => {
    const res = await fetch(
      `https://api.github.com/repos/${GITHUB_REPOSITORY}${path}`,
      {
        headers: {
          Authorization: `Bearer ${GITHUB_TOKEN}`,
          Accept: "application/vnd.github+json",
        },
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!res.ok) throw new Error(`GitHub API ${path}: HTTP ${res.status}`);
    return res.json();
  };

  const pull = await api(`/pulls/${Number(PR_NUMBER)}`);
  // 100ファイルを超えるPRは件数が一致せず不合格になるため、2ページ目以降は読まない
  const files = await api(`/pulls/${Number(PR_NUMBER)}/files?per_page=100`);
  const stops = await api(`/issues?state=open&labels=${STOP_LABEL}&per_page=1`);

  const violations = findViolations({ pull, files, stopped: stops.length > 0 });
  for (const violation of violations) console.log(`✗ ${violation}`);
  if (violations.length > 0) process.exit(1);
  console.log("✓ 問題なし");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await main();
}
