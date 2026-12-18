const { test, after, mock } = require('node:test');
const assert = require('node:assert/strict');

// Replace both SDK entry points before loading the handlers. No Firebase app
// or credential is initialized in this suite.
const firestore = require('firebase-admin/firestore');
const messaging = require('firebase-admin/messaging');
let db;
let sendEachForMulticast;
mock.method(firestore, 'getFirestore', () => db);
mock.method(messaging, 'getMessaging', () => ({ sendEachForMulticast }));
after(() => mock.restoreAll());

const notices = require('../logic/notice');
const saved = require('../logic/save');
const fcm = require('../logic/fcm');

function doc(collection, id, data) {
  return {
    id,
    exists: !!data,
    ref: { parent: { id: collection }, id },
    data: () => data,
  };
}

test('BMC list and detail preserve document IDs and only query BMC', async () => {
  const item = doc('bmc', 'bmc800752', { title: '공고' });
  db = {
    collection(name) {
      assert.equal(name, 'bmc');
      return {
        orderBy(field, direction) {
          assert.deepEqual([field, direction], ['createdAt', 'desc']);
          return this;
        },
        limit(n) {
          assert.equal(n, 10);
          return this;
        },
        get: async () => ({ docs: [item] }),
        doc: (id) => ({
          get: async () => (id === item.id ? item : { exists: false }),
        }),
      };
    },
  };
  const [row] = await notices.getBmcNoticesLogic();
  assert.deepEqual(row, { title: '공고', id: item.id });
  assert.deepEqual(await notices.getNoticeByIdLogic(item.id), {
    ...row,
    collection: 'bmc',
  });
  assert.equal(await notices.getNoticeByIdLogic('bmc999'), null);
  assert.equal(await notices.getNoticeByIdLogic('other/data'), null);
  await assert.rejects(
    saved.saveNoticeLogic({ noticeId: 'bmc999', userId: 'u' }),
    /Notice not found/
  );
});

test('a missing scrape log does not suppress successful timestamps', async () => {
  db = {
    collection: () => ({ doc: (id) => id }),
    getAll: async (...ids) =>
      ids.map((id) =>
        doc('log', id, id === 'gh' ? { timestamp: 1 } : undefined)
      ),
  };
  assert.deepEqual(await notices.getLatestScrapeTsLogic(), {
    gh: 1,
    ih: null,
    bmc: null,
    sh: null,
  });
});

test('saved results count all tabs and page over missing source documents', async () => {
  const rows = ['gh1', 'gh2', 'gh3'].map((noticeId) =>
    doc('save', noticeId, { noticeId, corporation: 'gh' })
  );
  function query(company) {
    return {
      where: (key, op, value) => query(key === 'corporation' ? value : null),
      count: () => ({
        get: async () => ({
          data: () => ({
            count: { gh: 4, sh: 1 }[company] || (company ? 0 : 5),
          }),
        }),
      }),
      orderBy() {
        assert.equal(company, 'gh');
        return this;
      },
      offset(n) {
        assert.equal(n, 1);
        return this;
      },
      limit(n) {
        assert.equal(n, 3);
        return this;
      },
      get: async () => ({ docs: rows, empty: false }),
    };
  }
  db = {
    collection: (name) => (name === 'save' ? query() : { doc: (id) => id }),
    getAll: async (...refs) => {
      assert.deepEqual(refs, ['gh1', 'gh2']);
      return [doc('gh', 'gh1'), doc('gh', 'gh2', { title: '공고' })];
    },
  };
  assert.deepEqual(
    await saved.getSavedNoticesLogic({
      userId: 'u',
      corporation: 'gh',
      offset: 1,
      limit: 2,
    }),
    {
      notices: [{ id: 'gh2', collection: 'gh', title: '공고' }],
      totalFetched: 1,
      hasMore: true,
      nextOffset: 3,
      totalCount: 5,
      ghCount: 4,
      shCount: 1,
      bmcCount: 0,
      ihCount: 0,
    }
  );
});

test('token registration defaults off and respects explicit consent changes', async () => {
  let state;
  const ref = { get: async () => doc('fcm', 'device', state) };
  db = {
    collection: () => ({ doc: () => ref }),
    runTransaction: async (work) =>
      work({
        get: (r) => r.get(),
        set: (_, fields) => {
          state = { ...state, ...fields };
        },
      }),
  };
  const params = { token: 'device', userId: 'user' };
  await fcm.registerFcmTokenLogic(params);
  assert.equal(state.allowed, false);
  await fcm.setPushAllowedLogic({ token: 'device', allowed: true });
  await fcm.registerFcmTokenLogic({ ...params, allowed: false });
  assert.deepEqual(await fcm.getPushAllowedLogic('device'), { allowed: true });
  await fcm.setPushAllowedLogic({ token: 'device', allowed: false });
  assert.equal(state.allowed, false);
  assert.equal(state.userId, 'user');
});

test('multicast pages recipients and removes only permanently invalid tokens', async () => {
  const recipients = Array.from({ length: 501 }, (_, i) =>
    doc('fcm', String(i), {})
  );
  const batches = [];
  const deleted = [];
  const query = {
    where(...args) {
      assert.deepEqual(args, ['allowed', '==', true]);
      return this;
    },
    orderBy() {
      return this;
    },
    select() {
      return this;
    },
    limit(size) {
      assert.equal(size, 500);
      return this;
    },
    get: async () => ({ docs: recipients.slice(0, 500) }),
    startAfter(last) {
      assert.equal(last, '499');
      return { get: async () => ({ docs: recipients.slice(500) }) };
    },
  };
  db = {
    collection: () => query,
    batch: () => ({
      delete: (ref) => deleted.push(ref.id),
      commit: async () => {},
    }),
  };
  sendEachForMulticast = async ({ tokens }) => {
    batches.push(tokens.length);
    const responses = tokens.map((token) => {
      if (token === '0')
        return {
          success: false,
          error: { code: 'messaging/registration-token-not-registered' },
        };
      if (token === '1')
        return {
          success: false,
          error: { code: 'messaging/server-unavailable' },
        };
      return { success: true };
    });
    return {
      responses,
      successCount: responses.filter((r) => r.success).length,
    };
  };
  const result = await fcm.sendFcmToAllLogic({ title: 'test', body: 'test' });
  assert.deepEqual(batches, [500, 1]);
  assert.deepEqual(deleted, ['0']);
  assert.deepEqual(result, {
    message: 'FCM sent to all tokens.',
    successCount: 499,
    failureCount: 2,
    deletedTokens: 1,
  });
});

test('saving and deleting a notice keep the existing composite key and metadata', async () => {
  let state;
  const params = { userId: 'user', noticeId: 'bmc800752' };
  const ref = {
    set: async (fields) => {
      state = fields;
    },
    get: async () => ({ exists: !!state }),
    delete: async () => {
      state = null;
    },
  };
  db = {
    collection: (name) => ({
      doc: (id) => {
        if (name === 'bmc') return { get: async () => doc(name, id, {}) };
        assert.equal(name, 'save');
        assert.equal(id, 'user_bmc800752');
        return ref;
      },
    }),
  };
  await saved.saveNoticeLogic(params);
  assert.deepEqual(state, {
    ...params,
    corporation: 'bmc',
    createdAt: firestore.FieldValue.serverTimestamp(),
  });
  assert.deepEqual(await saved.getNoticeSavedLogic(params), { saved: true });
  await saved.deleteNoticeLogic(params);
  assert.deepEqual(await saved.getNoticeSavedLogic(params), { saved: false });
});

test('batch and cleanup errors do not skip later devices or replay pages', async (t) => {
  const { logger } = require('firebase-functions');
  t.mock.method(logger, 'error', () => {});
  t.mock.method(logger, 'warn', () => {});
  const docs = Array.from({ length: 1001 }, (_, i) =>
    doc('fcm', String(i), {})
  );
  const query = (start) => ({
    where() {
      return this;
    },
    orderBy() {
      return this;
    },
    select() {
      return this;
    },
    limit() {
      return this;
    },
    get: async () => ({ docs: docs.slice(start, start + 500) }),
    startAfter: (id) => query(Number(id) + 1),
  });
  db = {
    collection: () => query(0),
    batch: () => ({
      delete: () => {},
      commit: async () => {
        throw new Error('cleanup');
      },
    }),
  };
  const starts = [];
  sendEachForMulticast = async ({ tokens }) => {
    starts.push(tokens[0]);
    if (tokens[0] === '0') throw new Error('transport');
    const responses = tokens.map((token) =>
      token === '500'
        ? {
            success: false,
            error: { code: 'messaging/invalid-registration-token' },
          }
        : { success: true }
    );
    return {
      responses,
      successCount: responses.filter((x) => x.success).length,
    };
  };
  const result = await fcm.sendFcmToAllLogic({ title: 'title', body: 'body' });
  assert.deepEqual(starts, ['0', '500', '1000']);
  assert.equal(result.successCount, 500);
  assert.equal(result.failureCount, 501);
  assert.equal(result.deletedTokens, 0);
  sendEachForMulticast = async () => {
    throw new Error('offline');
  };
  await assert.rejects(
    fcm.sendFcmToAllLogic({ title: 'title', body: 'body' }),
    /offline/
  );
});
