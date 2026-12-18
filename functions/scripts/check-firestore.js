// Optional integration check against a local, disposable emulator only.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { savePage, scrapeAll } = require('../logic/scrape');
const {
  getBmcNoticesLogic,
  getLatestScrapeTsLogic,
} = require('../logic/notice');
const save = require('../logic/save');
const fcm = require('../logic/fcm');

async function check() {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^127\.0\.0\.1:\d+$/);
  const projectId = 'demo-imdae-' + randomUUID().slice(0, 8);
  const app = initializeApp({ projectId });
  try {
    const db = getFirestore(app);
    const userId = 'example';
    const noticeId = 'bmc800752';
    const rows = [
      { id: noticeId, seq: '800752', title: 'sample', corporation: 'bmc' },
    ];
    assert.equal((await savePage('bmc', rows)).length, 1);
    assert.equal((await savePage('bmc', rows)).length, 0);
    assert.equal((await getBmcNoticesLogic())[0].id, noticeId);
    assert.ok((await getLatestScrapeTsLogic()).bmc);
    const other = [{ id: 'sh1', seq: '1', title: 'other', corporation: 'sh' }];
    const concurrent = await Promise.all([
      savePage('sh', other),
      savePage('sh', other),
    ]);
    assert.equal(concurrent.flat().length, 1);
    await save.saveNoticeLogic({ userId, noticeId });
    const page = await save.getSavedNoticesLogic({
      userId,
      corporation: 'bmc',
    });
    assert.equal(page.notices[0].id, noticeId);
    assert.equal(page.bmcCount, 1);
    await save.deleteNoticeLogic({ userId, noticeId });
    assert.equal(
      (await save.getNoticeSavedLogic({ userId, noticeId })).saved,
      false
    );
    const token = 'local-example';
    await fcm.registerFcmTokenLogic({ token, userId });
    assert.equal((await fcm.getPushAllowedLogic(token)).allowed, false);
    await fcm.setPushAllowedLogic({ token, allowed: true });
    assert.equal((await fcm.getPushAllowedLogic(token)).allowed, true);
    // Real transactions with simulated delivery. Never contact FCM here.
    const sent = [];
    const run = () =>
      scrapeAll({
        read: async (name) => [
          {
            id: name + '42',
            title: 'example',
            regDate: Date.UTC(2026, 11, 19),
          },
        ],
        notify: async ({ data }) => {
          sent.push(data.noticeId);
          return { successCount: 1, failureCount: 0, deletedTokens: 0 };
        },
      });
    await Promise.all([run(), run()]);
    await run();
    assert.deepEqual(sent.sort(), ['bmc42', 'gh42', 'ih42', 'sh42']);
    await db.terminate();
    console.log(
      'Firestore emulator: repeated and concurrent scrapes, saved notices and push consent OK'
    );
  } finally {
    await deleteApp(app);
  }
}

check().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
