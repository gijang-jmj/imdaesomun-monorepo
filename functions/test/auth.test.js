const { test, mock, after } = require('node:test');
const assert = require('node:assert/strict');
const { getAppCheck } = require('firebase-admin/app-check');
const express = require('express');
const { once } = require('node:events');

// Replace all data and notification handlers before index.js imports them.
const calls = [];
for (const moduleName of ['notice', 'save', 'scrape', 'fcm', 'revalidate']) {
  const logic = require('../logic/' + moduleName);
  for (const name of Object.keys(logic)) {
    mock.method(logic, name, async () => {
      calls.push(name);
      return [];
    });
  }
}
process.env.IMDAESOMUN_API_KEY = 'test-key';
const functions = require('../index');
const app = express();
app.use(express.json());
for (const [name, handler] of Object.entries(functions)) {
  app.all('/' + name, handler);
}
const server = app.listen(0, '127.0.0.1');
const listening = once(server, 'listening');
after(() => {
  mock.restoreAll();
  server.close();
});

async function request(name, headers = {}, method = 'GET', body) {
  await listening;
  const url = 'http://127.0.0.1:' + server.address().port + '/' + name;
  const response = await fetch(url, {
    headers,
    method,
    body: JSON.stringify(body),
  });
  if (method === 'OPTIONS') {
    assert.equal(
      response.headers.get('access-control-allow-origin'),
      headers.Origin
    );
  }
  await response.text();
  return response.status;
}

test('missing credentials return 401 before any data or notification work', async () => {
  const post = new Set([
    'scrapeNotices',
    'sendFcmToAll',
    'registerFcmToken',
    'getPushAllowed',
    'setPushAllowed',
    'saveNotice',
    'deleteNotice',
  ]);
  for (const name of Object.keys(functions)) {
    const code = await request(name, {}, post.has(name) ? 'POST' : 'GET');
    assert.equal(code, 401, name);
  }
  assert.deepEqual(calls, []);
});

test('reject stale mobile key and accept a valid mobile key', async () => {
  const name = 'getLatestScrapeTs';
  const header = 'x-imdaesomun-api-key';
  assert.equal(await request(name, { [header]: 'stale' }), 401);
  assert.deepEqual(calls, []);
  assert.equal(await request(name, { [header]: 'test-key' }), 200);
  assert.deepEqual(calls.splice(0), ['getLatestScrapeTsLogic']);
});

test('wait for App Check and keep invalid tokens forbidden', async (t) => {
  t.mock.method(console, 'error', () => {});
  let verified = false;
  t.mock.method(getAppCheck(), 'verifyToken', async (token) => {
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(calls, []);
    if (token !== 'valid') throw new Error('invalid');
    verified = true;
  });
  const header = 'X-Firebase-AppCheck';
  assert.equal(await request('getShNotices', { [header]: 'invalid' }), 403);
  assert.deepEqual(calls, []);
  assert.equal(await request('getShNotices', { [header]: 'valid' }), 200);
  assert.equal(verified, true);
  assert.deepEqual(calls.splice(0), ['getShNoticesLogic']);
});

test('web preflight is handled before authentication', async () => {
  const headers = {
    Origin: 'https://imdaesomun.web.app',
    'Access-Control-Request-Method': 'GET',
    'Access-Control-Request-Headers': 'X-Firebase-AppCheck',
  };
  assert.equal(await request('getShNotices', headers, 'OPTIONS'), 204);
  headers.Origin = 'https://imdaesomun.vercel.app';
  assert.equal(await request('getShNotices', headers, 'OPTIONS'), 204);
  assert.deepEqual(calls, []);
});

test('refresh Next after completed collection only', async () => {
  assert.equal(
    await request(
      'scrapeNotices',
      { 'x-imdaesomun-api-key': 'test-key' },
      'POST'
    ),
    200
  );
  assert.deepEqual(calls.splice(0), ['scrapeAll', 'revalidateHomePage']);
  assert.deepEqual(
    require('../logic/scrape').scrapeAll.mock.calls.at(-1).arguments,
    [{ skipIh: true }]
  );
});

test('invalid document paths and pagination never reach storage', async () => {
  const headers = { 'x-imdaesomun-api-key': 'test-key' };
  for (const url of [
    'getNoticeById?noticeId=bad%2Fpath',
    'getSavedNotices?userId=..',
    'getSavedNotices?userId=x&offset=-1',
    'getSavedNotices?userId=x&corporation=bad',
    'getSavedNotices?userId=x&limit=10&limit=15',
  ]) {
    assert.equal(await request(url, headers), 400, url);
  }
  assert.equal(await request('saveNotice', headers, 'POST'), 400);
  assert.deepEqual(calls, []);
});

test('manual broadcast requires a verified admin identity in addition to app authentication', async (t) => {
  const auth = require('firebase-admin/auth').getAuth();
  t.mock.method(auth, 'verifyIdToken', async (token, checkRevoked) => ({
    admin: checkRevoked && token === 'operator',
  }));
  const headers = {
    'x-imdaesomun-api-key': 'test-key',
    'content-type': 'application/json',
  };
  const body = { title: 'notice', body: 'body' };
  assert.equal(await request('sendFcmToAll', headers, 'POST', body), 403);
  headers.authorization = 'Bearer subscriber';
  assert.equal(await request('sendFcmToAll', headers, 'POST', body), 403);
  assert.deepEqual(calls, []);
  headers.authorization = 'Bearer operator';
  assert.equal(await request('sendFcmToAll', headers, 'POST', body), 200);
  assert.deepEqual(calls.splice(0), ['sendFcmToAllLogic']);
});
