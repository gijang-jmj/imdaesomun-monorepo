const assert = require('node:assert/strict');
const { test, beforeEach, afterEach, mock } = require('node:test');
const { logger } = require('firebase-functions');
beforeEach(() => {
  mock.method(logger, 'error', () => {});
});
afterEach(() => mock.restoreAll());
const { scrapeAll } = require('../logic/scrape');

const read = async (name) => [{ id: name + '1', title: '공고' }];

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
    },
  });
  assert.deepEqual(saved.sort(), ['gh', 'ih', 'sh']);
  assert.deepEqual(sent, ['sh1', 'gh1']);
  assert.deepEqual(result.failedCorporations, ['bmc']);
  assert.equal(logger.error.mock.calls[0].arguments[1].corporation, 'bmc');
  assert.equal(result.newBmcNotices, 0);
  assert.equal(result.newShNotices, 1);
});

test('write and push errors remain isolated, no backfill alerts for new BMC IDs', async () => {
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
    },
  });
  assert.deepEqual(sent, ['sh1', 'gh1']);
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
