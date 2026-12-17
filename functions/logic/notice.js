const { getFirestore } = require('firebase-admin/firestore');

const corporations = ['sh', 'gh', 'bmc', 'ih'];

async function latestNotices(corporation) {
  const snapshot = await getFirestore()
    .collection(corporation)
    .orderBy('createdAt', 'desc')
    .limit(10)
    .get();

  return snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id }));
}

async function getNoticeByIdLogic(noticeId) {
  // The scraper prefixes every document ID with its corporation.
  const collection = corporations.find((name) => noticeId.startsWith(name));
  if (!collection || noticeId.includes('/')) return null;

  const doc = await getFirestore().collection(collection).doc(noticeId).get();
  return doc.exists ? { ...doc.data(), id: doc.id, collection } : null;
}

async function getLatestScrapeTsLogic() {
  const db = getFirestore();
  const logs = db.collection('log');
  const docs = await db.getAll(...corporations.map((name) => logs.doc(name)));
  const timestamps = {};
  for (const doc of docs) {
    timestamps[doc.id] = (doc.exists && doc.data().timestamp) || null;
  }
  return Object.values(timestamps).some(Boolean) ? timestamps : null;
}

module.exports = {
  getShNoticesLogic: () => latestNotices('sh'),
  getGhNoticesLogic: () => latestNotices('gh'),
  getBmcNoticesLogic: () => latestNotices('bmc'),
  getIhNoticesLogic: () => latestNotices('ih'),
  getNoticeByIdLogic,
  getLatestScrapeTsLogic,
};
