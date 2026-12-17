const {
  getFirestore,
  FieldValue,
  FieldPath,
} = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');

const batchSize = 500;
const invalidTokens = new Set([
  'messaging/invalid-registration-token',
  'messaging/registration-token-not-registered',
]);

// Registration may carry a local default of false. Only an explicit
// setPushAllowed request can revoke an existing opt-in.
async function writeToken({ token, userId, device, allowed }, registration) {
  const db = getFirestore();
  const ref = db.collection('fcm').doc(token);
  await db.runTransaction(async (tx) => {
    const existing = await tx.get(ref);
    const fields = {};
    if (registration || !existing.exists) {
      Object.assign(fields, {
        token,
        userId: userId || null,
        device: device || null,
        createdAt: FieldValue.serverTimestamp(),
      });
    }
    if (!registration || !existing.exists || allowed === true) {
      fields.allowed = allowed === true;
    }
    tx.set(ref, fields, { merge: true });
  });
}

async function getPushAllowedLogic(token) {
  const doc = await getFirestore().collection('fcm').doc(token).get();
  return { allowed: doc.exists && doc.data().allowed === true };
}

async function sendFcmToAllLogic({ title, body, data }) {
  const db = getFirestore();
  const messaging = getMessaging();
  const recipients = db
    .collection('fcm')
    .where('allowed', '==', true)
    .orderBy(FieldPath.documentId())
    .select()
    .limit(batchSize);
  const result = {
    message: 'FCM sent to all tokens.',
    successCount: 0,
    failureCount: 0,
    deletedTokens: 0,
  };

  // Page by document ID so cleanup cannot shift the next page's offset.
  let query = recipients;
  while (true) {
    const { docs } = await query.get();
    if (!docs.length) break;

    const response = await messaging.sendEachForMulticast({
      tokens: docs.map((doc) => doc.id),
      notification: { title, body },
      data,
    });
    result.successCount += response.successCount;
    result.failureCount += docs.length - response.successCount;

    const expired = docs.filter((_, index) => {
      const { success, error } = response.responses[index];
      return !success && error && invalidTokens.has(error.code);
    });
    if (expired.length) {
      const batch = db.batch();
      expired.forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
      result.deletedTokens += expired.length;
    }
    if (docs.length < batchSize) break;
    query = recipients.startAfter(docs[docs.length - 1].id);
  }
  return result;
}

module.exports = {
  registerFcmTokenLogic: (params) => writeToken(params, true),
  getPushAllowedLogic,
  setPushAllowedLogic: (params) => writeToken(params, false),
  sendFcmToAllLogic,
};
