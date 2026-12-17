const { logger } = require('firebase-functions');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { collect } = require('./collect');
const { sendFcmToAllLogic } = require('./fcm');

const boards = {
  sh: require('./boards/sh'),
  gh: require('./boards/gh'),
  bmc: require('./boards/bmc'),
  ih: require('./boards/ih'),
};

// Only the two existing notification feeds are enabled. Migrated BMC IDs
// must not generate notifications for historical posts.
const notificationTitles = {
  sh: '서울주택도시공사 새로운 공고 도착',
  gh: '경기주택도시공사 새로운 공고 도착',
};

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
  read = collect,
  save = savePage,
  notify = sendFcmToAllLogic,
} = {}) {
  const names = Object.keys(boards);
  const results = await Promise.allSettled(
    names.map(async (name) => {
      const notices = await read(name, boards[name]);
      return save(name, notices);
    })
  );
  const summary = { message: 'Notices scraped and saved successfully.' };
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
    if (!notificationTitles[name]) continue;
    for (const notice of result.value) {
      try {
        await notify({
          title: notificationTitles[name],
          body: notice.title,
          data: { noticeId: notice.id },
        });
      } catch (error) {
        logger.error('Notice delivery failed', {
          noticeId: notice.id,
          code: error.code,
        });
      }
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
