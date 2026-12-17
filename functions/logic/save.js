const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getNoticeByIdLogic } = require('./notice');

const corporations = ['sh', 'gh', 'bmc', 'ih'];

function savedRef(userId, noticeId) {
  return getFirestore().collection('save').doc(`${userId}_${noticeId}`);
}

async function saveNoticeLogic({ noticeId, userId }) {
  const notice = await getNoticeByIdLogic(noticeId);
  if (!notice) throw new Error('Notice not found');

  await savedRef(userId, noticeId).set(
    {
      userId,
      noticeId,
      corporation: notice.collection,
      createdAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
}

async function deleteNoticeLogic({ noticeId, userId }) {
  await savedRef(userId, noticeId).delete();
}

async function getNoticeSavedLogic({ noticeId, userId }) {
  const doc = await savedRef(userId, noticeId).get();
  return { saved: doc.exists };
}

async function count(query) {
  const snapshot = await query.count().get();
  return snapshot.data().count;
}

async function getSavedNoticesLogic({
  userId,
  corporation,
  limit = 10,
  offset = 0,
}) {
  const pageSize = Math.max(1, Math.min(parseInt(limit, 10) || 10, 50));
  const start = Math.max(0, parseInt(offset, 10) || 0);
  const db = getFirestore();
  const all = db.collection('save').where('userId', '==', userId);
  const byCompany = (name) => all.where('corporation', '==', name);
  const filtered = corporation ? byCompany(corporation) : all;

  // Counts cover the user's whole library, even when only one tab is open.
  const [page, totalCount, ...counts] = await Promise.all([
    filtered
      .orderBy('createdAt', 'desc')
      .offset(start)
      .limit(pageSize + 1)
      .get(),
    count(all),
    ...corporations.map((name) => count(byCompany(name))),
  ]);

  const refs = [];
  for (const doc of page.docs.slice(0, pageSize)) {
    const { noticeId, corporation: name } = doc.data();
    if (
      !corporations.includes(name) ||
      typeof noticeId !== 'string' ||
      !noticeId ||
      noticeId.includes('/')
    ) {
      continue;
    }
    refs.push(db.collection(name).doc(noticeId));
  }
  const docs = refs.length ? await db.getAll(...refs) : [];
  const notices = docs
    .filter((doc) => doc.exists)
    .map((doc) => ({
      ...doc.data(),
      id: doc.id,
      collection: doc.ref.parent.id,
    }));

  // Advance by saved rows even if some source notices no longer exist.
  const result = {
    notices,
    hasMore: page.docs.length > pageSize,
    nextOffset: page.empty ? start : start + pageSize,
    totalFetched: notices.length,
    totalCount,
  };
  corporations.forEach((name, i) => {
    result[`${name}Count`] = counts[i];
  });
  return result;
}

module.exports = {
  saveNoticeLogic,
  deleteNoticeLogic,
  getNoticeSavedLogic,
  getSavedNoticesLogic,
};
