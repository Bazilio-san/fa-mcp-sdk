/**
 * Database status of `/health` and `/ready`.
 *
 * The pool closes idle connections, so an idle but healthy database has no open connection. The
 * status must come from a real query: `connected` after the pool went idle, `error` when the
 * database refuses connections or stops answering, and the probe must finish within its time limit.
 *
 * Needs a local PostgreSQL that admits `postgres` without a password (DB_STATUS_TEST_URL overrides
 * host, port, user, password and database). The template server reaches it through a local TCP
 * proxy whose behaviour the test switches. The suite is skipped when PostgreSQL is unreachable.
 */
import assert from 'node:assert/strict';
import net from 'node:net';

import { spawnServer } from './helpers/spawn-server.mjs';

const PORT = 19_891;
const target = new URL(process.env.DB_STATUS_TEST_URL || 'postgres://postgres@127.0.0.1:5432/postgres');
const pgHost = target.hostname;
const pgPort = Number(target.port || 5432);

const reachable = await new Promise((resolve) => {
  const socket = net.connect(pgPort, pgHost);
  socket.once('connect', () => {
    socket.destroy();
    resolve(true);
  });
  socket.once('error', () => resolve(false));
});
if (!reachable) {
  console.log(`  ⏭️  PostgreSQL at ${pgHost}:${pgPort} is unreachable — db-status suite skipped`);
  process.exit(0);
}

// 'forward' relays to PostgreSQL, 'refuse' closes every connection, 'silent' accepts and never answers.
let mode = 'forward';
const sockets = new Set();
const proxy = net.createServer((client) => {
  sockets.add(client);
  client.on('close', () => sockets.delete(client));
  client.on('error', () => {});
  if (mode === 'refuse') {
    client.destroy();
    return;
  }
  if (mode === 'silent') {
    return;
  }
  const upstream = net.connect(pgPort, pgHost);
  sockets.add(upstream);
  upstream.on('close', () => sockets.delete(upstream));
  upstream.on('error', () => client.destroy());
  client.on('close', () => upstream.destroy());
  client.pipe(upstream).pipe(client);
});
await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve));
const setMode = (next) => {
  mode = next;
  for (const socket of sockets) {
    socket.destroy();
  }
};

let failed = 0;
const test = async (name, fn) => {
  try {
    await fn();
    console.log(`  ✅  ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`  ❌  ${name}\n      ${err.message}`);
  }
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const server = spawnServer({
  port: PORT,
  label: 'db-status',
  configOverride: {
    webServer: { auth: { enabled: false } },
    agentTester: { enabled: false },
    adminPanel: { enabled: false },
    db: {
      postgres: {
        options: { idleTimeoutMillis: 500 },
        dbs: {
          main: {
            label: 'db-status test',
            host: '127.0.0.1',
            port: proxy.address().port,
            database: decodeURIComponent(target.pathname.slice(1)) || 'postgres',
            user: decodeURIComponent(target.username) || 'postgres',
            password: decodeURIComponent(target.password),
          },
        },
      },
    },
  },
});

try {
  await server.waitReady();

  await test('idle pool: /ready → 200 with db ok, /health reports connected', async () => {
    await sleep(1_500);
    const ready = await fetch(`${server.url}/ready`);
    const readyBody = await ready.json();
    assert.equal(ready.status, 200, JSON.stringify(readyBody));
    assert.equal(readyBody.checks.db, 'ok');
    const health = await (await fetch(`${server.url}/health`)).json();
    assert.equal(health.details.dbConnectionStatus, 'connected');
  });

  await test('refused connections: /ready → 503, /health → 503 with error', async () => {
    setMode('refuse');
    await sleep(1_000);
    const ready = await fetch(`${server.url}/ready`);
    assert.equal(ready.status, 503);
    assert.equal((await ready.json()).checks.db, 'error');
    const health = await fetch(`${server.url}/health`);
    assert.equal(health.status, 503);
    assert.equal((await health.json()).details.dbConnectionStatus, 'error');
  });

  await test('silent database: the probe gives up within its time limit', async () => {
    setMode('silent');
    const started = Date.now();
    const ready = await fetch(`${server.url}/ready`);
    const elapsed = Date.now() - started;
    assert.equal(ready.status, 503);
    assert.ok(elapsed < 8_000, `probe took ${elapsed} ms`);
  });

  await test('database back: /ready → 200 again', async () => {
    setMode('forward');
    let status = 0;
    for (let attempt = 0; attempt < 20 && status !== 200; attempt += 1) {
      ({ status } = await fetch(`${server.url}/ready`));
      if (status !== 200) {
        await sleep(500);
      }
    }
    assert.equal(status, 200);
  });
} finally {
  server.kill();
  setMode('refuse');
  proxy.close();
}

console.log(failed ? `\n${failed} test(s) failed` : '\nAll db-status tests passed');
process.exit(failed ? 1 : 0);
