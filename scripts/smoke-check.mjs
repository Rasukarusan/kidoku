#!/usr/bin/env node
/**
 * デプロイ後の動作確認。読み取りだけを行い、データは変更しない。
 *
 *   node scripts/smoke-check.mjs --api https://api.example.com
 *   node scripts/smoke-check.mjs --web https://kidoku.net
 *
 * 失敗した確認は間隔を空けて再試行し、最後まで通らなければ終了コード1で終わる。
 * 公開リポジトリのログに残るため、レスポンスの中身は出力しない。
 */
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    api: { type: 'string' },
    web: { type: 'string' },
    attempts: { type: 'string', default: '10' },
    interval: { type: 'string', default: '6000' },
  },
});
const attempts = Number(values.attempts);
const interval = Number(values.interval);

if (!values.api && !values.web) {
  console.error('--api または --web を指定してください');
  process.exit(2);
}
if (!(attempts >= 1) || !(interval >= 0)) {
  console.error('--attempts と --interval には数値を指定してください');
  process.exit(2);
}

const request = (url, init) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });

// popularBooks は未ログインで読めてDBも使うため、API〜DBの疎通を確認できる
async function checkGraphql(url) {
  const res = await request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: '{ popularBooks(limit: 1) { id } }' }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  if (!Array.isArray(body?.data?.popularBooks)) {
    throw new Error('popularBooks を取得できません');
  }
}

async function checkPage(url) {
  const res = await request(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  if (!html.includes('__NEXT_DATA__')) {
    throw new Error('アプリの画面ではない応答です');
  }
}

const checks = [];
if (values.api) {
  const url = new URL('/graphql', values.api).href;
  checks.push([`API ${url}`, () => checkGraphql(url)]);
}
if (values.web) {
  for (const path of ['/', '/discover', '/comments', '/terms']) {
    const url = new URL(path, values.web).href;
    checks.push([`画面 ${url}`, () => checkPage(url)]);
  }
  const url = new URL('/api/graphql', values.web).href;
  checks.push([`WebからAPI ${url}`, () => checkGraphql(url)]);
}

async function run([name, check]) {
  for (let attempt = 1; ; attempt++) {
    try {
      await check();
      console.log(`✓ ${name}`);
      return true;
    } catch (error) {
      const reason = error.cause?.code ?? error.message;
      if (attempt >= attempts) {
        console.error(`✗ ${name}: ${reason}`);
        return false;
      }
      await new Promise((resolve) => setTimeout(resolve, interval));
    }
  }
}

const results = await Promise.all(checks.map(run));
process.exit(results.every(Boolean) ? 0 : 1);
