const assert = require('node:assert/strict');
const { test, beforeEach, afterEach, mock } = require('node:test');
const { logger } = require('firebase-functions');
beforeEach(() => {
  mock.method(logger, 'error', () => {});
  mock.method(logger, 'info', () => {});
});
afterEach(() => mock.restoreAll());
const { scrapeAll } = require('../logic/scrape');

const start = Date.UTC(2026, 11, 19);
const counts = { successCount: 1, failureCount: 0, deletedTokens: 0 };
const read = async (name) => [
  { id: name + '1', title: '공고', regDate: start },
];

test('one source failure never suppresses successful writes or existing alerts', async () => {
  const saved = [];
  const sent = [];
  const result = await scrapeAll({
    read: async (name) => {
      if (name === 'bmc') throw new Error('404');
      return read(name);
    },
    save: async (name, items) => {
      saved.push(name);
      return items;
    },
    notify: async (message) => {
      sent.push(message.data.noticeId);
      return counts;
    },
  });
  assert.deepEqual(saved.sort(), ['gh', 'ih', 'sh']);
  assert.deepEqual(sent, ['sh1', 'gh1', 'ih1']);
  assert.deepEqual(result.failedCorporations, ['bmc']);
  assert.equal(logger.error.mock.calls[0].arguments[1].corporation, 'bmc');
  assert.equal(result.newBmcNotices, 0);
  assert.equal(result.newShNotices, 1);
});

test('write and push errors remain isolated across all four agencies', async () => {
  const sent = [];
  const result = await scrapeAll({
    read,
    save: async (name, items) => {
      if (name === 'ih') throw new Error('store failed');
      return items;
    },
    notify: async ({ data }) => {
      sent.push(data.noticeId);
      if (data.noticeId === 'sh1') throw new Error('delivery failed');
      return counts;
    },
  });
  assert.deepEqual(sent, ['sh1', 'gh1', 'bmc1']);
  assert.equal(result.newBmcNotices, 1);
  assert.deepEqual(result.failedCorporations, ['ih']);
});

test('all sources failing is an error and performs no writes', async () => {
  let writes = 0;
  await assert.rejects(
    scrapeAll({
      read: async () => {
        throw new Error('offline');
      },
      save: async () => {
        writes++;
      },
    }),
    /All sources failed/
  );
  assert.equal(writes, 0);
});

test('all new notices carry the matching agency, title and mobile deep link', async () => {
  const sent = [];
  const labels = {
    sh: '서울주택도시공사',
    gh: '경기주택도시공사',
    ih: '인천도시공사',
    bmc: '부산도시공사',
  };
  const run = async (fresh) =>
    scrapeAll({
      read,
      save: async (_, items) => (fresh ? items : []),
      notify: async (message) => {
        sent.push(message);
        return counts;
      },
    });
  await run(true);
  await run(false);
  assert.equal(sent.length, 4);
  for (const [name, label] of Object.entries(labels)) {
    assert.deepEqual(
      sent.find((x) => x.data.noticeId === name + '1'),
      {
        title: label + ' 새로운 공고 도착',
        body: '공고',
        data: { noticeId: name + '1' },
      }
    );
  }
  assert.equal(logger.error.mock.callCount(), 0);
});

test('IH and BMC backfill is counted but only posts from launch are announced', async () => {
  const sent = [];
  const result = await scrapeAll({
    read,
    save: async (name, [item]) => [
      { ...item, id: name + '0', regDate: start - 86400000 },
      item,
    ],
    notify: async (message) => {
      sent.push(message.data.noticeId);
      return counts;
    },
  });
  assert.equal(result.newIhNotices, 2);
  assert.equal(result.newBmcNotices, 2);
  assert.deepEqual(sent.sort(), ['bmc1', 'gh0', 'gh1', 'ih1', 'sh0', 'sh1']);
});

test('IH retries transient page errors once without retrying permanent failures', async () => {
  const { collect } = require('../logic/collect');
  const board = {
    listUrl: 'list',
    parseList: () => [{ seq: '7', title: 'title', regDate: start }],
    detailUrl: () => 'detail',
    parseDetail: () => ({}),
  };
  const attempts = [];
  const result = await collect('ih', board, async (url, timeout) => {
    attempts.push(url);
    assert.equal(timeout, 25000);
    if (attempts.length === 1)
      throw Object.assign(new Error(), { code: 'ECONNRESET' });
  });
  assert.equal(result[0].id, 'ih7');
  assert.deepEqual(attempts, ['list', 'list', 'detail']);
  for (const [code, count] of [
    ['ECONNABORTED', 2],
    ['ERR_BAD_REQUEST', 1],
  ]) {
    let tries = 0;
    await assert.rejects(
      collect('ih', board, async () => {
        tries++;
        throw Object.assign(new Error(), { code });
      }),
      /list request failed/
    );
    assert.equal(tries, count);
  }
});

test('scheduled collection skips IH before fetching and keeps the other alerts', async () => {
  const fetched = [],
    saved = [],
    sent = [];
  const result = await scrapeAll({
    skipIh: true,
    read: async (name) => {
      fetched.push(name);
      return read(name);
    },
    save: async (name, rows) => {
      saved.push(name);
      return rows;
    },
    notify: async ({ data }) => {
      sent.push(data.noticeId);
      return counts;
    },
  });
  assert.deepEqual(fetched, ['sh', 'gh', 'bmc']);
  assert.deepEqual(saved, fetched);
  assert.deepEqual(sent, ['sh1', 'gh1', 'bmc1']);
  assert.equal(result.newIhNotices, 0);
  assert.deepEqual(result.skippedCorporations, ['ih']);
  assert.equal(result.failedCorporations, undefined);
});

test('skipped IH cannot hide total failure of scheduled sources', async () => {
  await assert.rejects(
    scrapeAll({
      skipIh: true,
      read: async () => {
        throw new Error('offline');
      },
    }),
    /All sources failed/
  );
});
