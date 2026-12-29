// run: node --test tests/test_opm_args.ts (node 23.6+), or npx tsx --test tests/test_opm_args.ts
// checks that opm options may come before, between or after positionals,
// that unknown options are rejected and that `--` ends option parsing
import test from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import type { AddressInfo } from 'node:net';

const opm = fileURLToPath(new URL('../bin/opm.js', import.meta.url));

// fake server that records each request and answers with a minimal body
const serve = async () => {
  const seen: { method?: string; url?: string; auth?: string; body: any }[] = [];
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, auth: req.headers.authorization, body: body ? JSON.parse(body) : null });
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ id: 'm1', trust: 'superseded', items: [], memories: [] }));
    });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const { port } = srv.address() as AddressInfo;
  return { seen, srv, url: `http://127.0.0.1:${port}` };
};

const run = (url: string, args: string[]) =>
  new Promise<{ code: number | string | null | undefined; stdout: string; stderr: string }>((resolve) => {
    execFile(
      process.execPath,
      [opm, ...args],
      { env: { ...process.env, OPENMEMORY_URL: url, OM_API_KEY: 'k', OM_API_KEY_COMPANY: 'ck' } },
      (err, stdout, stderr) => resolve({ code: err ? err.code : 0, stdout, stderr }),
    );
  });

test('add with options before the text', async () => {
  const { seen, srv, url } = await serve();
  try {
    const r = await run(url, ['add', '--category', 'decisions', '--company', 'we bill annually']);
    assert.strictEqual(r.code, 0, r.stderr);
    assert.strictEqual(seen[0].url, '/memory/add');
    assert.deepStrictEqual(seen[0].body, { content: 'we bill annually', category: 'decisions' });
  } finally {
    srv.close();
  }
});

test('add with options between words', async () => {
  const { seen, srv, url } = await serve();
  try {
    const r = await run(url, ['add', 'likes', '--tags', 'prefs', 'dark', 'mode']);
    assert.strictEqual(r.code, 0, r.stderr);
    assert.deepStrictEqual(seen[0].body, { content: 'likes dark mode', tags: ['prefs'] });
  } finally {
    srv.close();
  }
});

test('review supersede with --by before the action', async () => {
  const { seen, srv, url } = await serve();
  try {
    const r = await run(url, ['review', '--by', 'new1', 'supersede', 'old1', '--company']);
    assert.strictEqual(r.code, 0, r.stderr);
    assert.strictEqual(seen[0].method, 'POST');
    assert.strictEqual(seen[0].url, '/brain/review/old1');
    assert.deepStrictEqual(seen[0].body, { action: 'supersede', superseded_by: 'new1' });
  } finally {
    srv.close();
  }
});

test('query with --limit first', async () => {
  const { seen, srv, url } = await serve();
  try {
    const r = await run(url, ['query', '--limit', '3', 'pricing']);
    assert.strictEqual(r.code, 0, r.stderr);
    assert.deepStrictEqual(seen[0].body, { query: 'pricing', k: 3 });
  } finally {
    srv.close();
  }
});

test('add with only options fails instead of storing an option name', async () => {
  const { seen, srv, url } = await serve();
  try {
    const r = await run(url, ['add', '--category', 'decisions', '--company']);
    assert.notStrictEqual(r.code, 0);
    assert.match(r.stderr, /content required/);
    assert.strictEqual(seen.length, 0);
  } finally {
    srv.close();
  }
});

test('unknown option is rejected without a request', async () => {
  const { seen, srv, url } = await serve();
  try {
    const r = await run(url, ['add', 'text', '--tag', 'x']);
    assert.strictEqual(r.code, 1);
    assert.match(r.stderr, /unknown option: --tag/);
    assert.strictEqual(seen.length, 0);
  } finally {
    srv.close();
  }
});

test('everything after -- is literal text', async () => {
  const { seen, srv, url } = await serve();
  try {
    const r = await run(url, ['add', '--tags', 'notes', '--', '--company', '--tag', 'x', '--']);
    assert.strictEqual(r.code, 0, r.stderr);
    assert.deepStrictEqual(seen[0].body, { content: '--company --tag x --', tags: ['notes'] });
  } finally {
    srv.close();
  }
});

test('--company after -- does not switch to the company key', async () => {
  const { seen, srv, url } = await serve();
  try {
    const r = await run(url, ['query', '--', 'about', '--company']);
    assert.strictEqual(r.code, 0, r.stderr);
    assert.deepStrictEqual(seen[0].body, { query: 'about --company', k: 10 });
    assert.strictEqual(seen[0].auth, 'Bearer k');
  } finally {
    srv.close();
  }
});
