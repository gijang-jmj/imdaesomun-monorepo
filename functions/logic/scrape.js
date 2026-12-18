const { logger } = require('firebase-functions');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { collect } = require('./collect');
const { sendFcmToAllLogic } = require('./fcm');

// Board dates are calendar dates encoded at UTC midnight. Do not broadcast
// historical IH/BMC rows on the first successful collection after rollout.
const rollout = Date.UTC(2026, 11, 19);
const feeds = {
  sh: { board: require('./boards/sh'), label: '서울주택도시공사' },
  gh: { board: require('./boards/gh'), label: '경기주택도시공사' },
  bmc: { board: require('./boards/bmc'), label: '부산도시공사', from: rollout },
  ih: { board: require('./boards/ih'), label: '인천도시공사', from: rollout },
};

async function announce(name, notice, notify) {
  const { label, from } = feeds[name];
  const context = { corporation: name, noticeId: notice.id };
  if (from && !(notice.regDate >= from)) {
    logger.info('Historical notice skipped', context);
    return;
  }
  try {
    const result = await notify({
      title: label + ' 새로운 공고 도착',
      body: notice.title,
      data: { noticeId: notice.id },
    });
    const { successCount, failureCount, deletedTokens } = result;
    logger.info('Notice delivery summary', {
      ...context,
      successCount,
      failureCount,
      deletedTokens,
    });
  } catch (error) {
    logger.error('Notice delivery failed', { ...context, code: error.code });
  }
}

async function savePage(name, notices, db = getFirestore()) {
  const refs = notices.map((item) => db.collection(name).doc(item.id));
  return db.runTransaction(async (tx) => {
    const previous = await tx.getAll(...refs);
    const timestamp = FieldValue.serverTimestamp();
    // The mobile list ranks by createdAt, which historically means last seen.
    notices.forEach((item, i) => {
      tx.set(refs[i], { ...item, createdAt: timestamp });
    });
    tx.set(db.collection('log').doc(name), {
      timestamp,
      message: name.toUpperCase() + ' notices scraped successfully',
    });
    return notices.filter((_, i) => !previous[i].exists);
  });
}

async function scrapeAll({
  skipIh = false,
  read = collect,
  save = savePage,
  notify = sendFcmToAllLogic,
} = {}) {
  const names = Object.keys(feeds).filter((name) => !skipIh || name !== 'ih');
  const results = await Promise.allSettled(
    names.map(async (name) => {
      const notices = await read(name, feeds[name].board);
      return save(name, notices);
    })
  );
  const summary = { message: 'Notices scraped and saved successfully.' };
  if (skipIh) {
    summary.newIhNotices = 0;
    summary.skippedCorporations = ['ih'];
  }
  const failed = [];
  for (const [i, result] of results.entries()) {
    const name = names[i];
    const countKey = 'new' + name[0].toUpperCase() + name.slice(1) + 'Notices';
    if (result.status === 'rejected') {
      failed.push(name);
      summary[countKey] = 0;
      logger.error('Notice collection failed', {
        corporation: name,
        reason: result.reason?.message || 'Unknown collection error',
      });
      continue;
    }
    summary[countKey] = result.value.length;
    for (const notice of result.value) {
      await announce(name, notice, notify);
    }
  }
  if (failed.length === names.length) throw new Error('All sources failed');
  if (failed.length) {
    summary.message = 'Some notice sources failed.';
    summary.failedCorporations = failed;
  }
  return summary;
}

module.exports = { scrapeAll, savePage };
