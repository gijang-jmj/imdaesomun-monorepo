const { initializeApp } = require('firebase-admin/app');
const {
  endpoint,
  HttpError,
  requireValue,
  documentId,
} = require('./logic/utils');
const { revalidateHomePage } = require('./logic/revalidate');
const { scrapeAll } = require('./logic/scrape');
const notice = require('./logic/notice');
const fcm = require('./logic/fcm');
const save = require('./logic/save');

initializeApp();

exports.scrapeNotices = endpoint(
  'POST',
  'Failed to scrape notices.',
  async () => {
    // Cloud Run cannot connect to IH. Keep local IH collection available.
    const result = await scrapeAll({ skipIh: true });
    await revalidateHomePage();
    return result;
  },
  { timeoutSeconds: 300, concurrency: 1 }
);

exports.getShNotices = endpoint(
  'GET',
  'Failed to fetch SH notices.',
  notice.getShNoticesLogic
);
exports.getGhNotices = endpoint(
  'GET',
  'Failed to fetch GH notices.',
  notice.getGhNoticesLogic
);
exports.getBmcNotices = endpoint(
  'GET',
  'Failed to fetch BMC notices.',
  notice.getBmcNoticesLogic
);
exports.getIhNotices = endpoint(
  'GET',
  'Failed to fetch IH notices.',
  notice.getIhNoticesLogic
);

exports.getNoticeById = endpoint(
  'GET',
  'Failed to fetch notice.',
  async ({ noticeId }) => {
    const result = await notice.getNoticeByIdLogic(documentId(noticeId));
    if (!result) throw new HttpError(404, 'Notice not found.');
    return result;
  }
);

exports.getLatestScrapeTs = endpoint(
  'GET',
  'Failed to fetch latest timestamp.',
  async () => {
    const result = await notice.getLatestScrapeTsLogic();
    if (!result) throw new HttpError(404, 'No log found.');
    return result;
  }
);

function deviceInput({ token, allowed, userId, device }) {
  documentId(token);
  if (userId) documentId(userId);
  requireValue(allowed == null || typeof allowed === 'boolean');
  requireValue(device == null || typeof device === 'string');
  return { token, allowed, userId, device };
}

exports.registerFcmToken = endpoint(
  'POST',
  'Failed to register token.',
  async (input) => {
    await fcm.registerFcmTokenLogic(deviceInput(input));
    return { message: 'Token registered/updated.' };
  }
);

exports.getPushAllowed = endpoint(
  'POST',
  'Failed to get push allowed.',
  ({ token }) => fcm.getPushAllowedLogic(documentId(token))
);

exports.setPushAllowed = endpoint(
  'POST',
  'Failed to update push allowed.',
  async (input) => {
    requireValue(typeof input.allowed === 'boolean');
    await fcm.setPushAllowedLogic(deviceInput(input));
    return { message: 'Push allowed updated.' };
  }
);

exports.sendFcmToAll = endpoint(
  'POST',
  'Failed to send FCM.',
  ({ title, body, data }) => {
    requireValue([title, body].every((v) => typeof v === 'string' && v.trim()));
    requireValue(
      data == null ||
        (typeof data === 'object' &&
          !Array.isArray(data) &&
          Object.values(data).every((v) => typeof v === 'string'))
    );
    return fcm.sendFcmToAllLogic({ title, body, data });
  },
  { admin: true }
);

function savedInput({ userId, noticeId }) {
  documentId(userId);
  documentId(noticeId);
  requireValue(Buffer.byteLength(userId + '_' + noticeId) <= 1500);
  return { userId, noticeId };
}

exports.saveNotice = endpoint(
  'POST',
  'Failed to save notice.',
  async (input) => {
    try {
      await save.saveNoticeLogic(savedInput(input));
      return { message: 'Notice saved.' };
    } catch (error) {
      if (error.message === 'Notice not found')
        throw new HttpError(404, 'Notice not found.');
      throw error;
    }
  }
);

exports.deleteNotice = endpoint(
  'POST',
  'Failed to delete notice.',
  async (input) => {
    await save.deleteNoticeLogic(savedInput(input));
    return { message: 'Notice deleted.' };
  }
);

exports.getNoticeSaved = endpoint(
  'GET',
  'Failed to check notice saved.',
  (input) => save.getNoticeSavedLogic(savedInput(input))
);

exports.getSavedNotices = endpoint(
  'GET',
  'Failed to fetch saved notices.',
  ({ userId, corporation, limit = '10', offset = '0' }) => {
    documentId(userId);
    requireValue(
      !corporation || ['sh', 'gh', 'bmc', 'ih'].includes(corporation)
    );
    for (const value of [limit, offset]) {
      requireValue(
        typeof value === 'string' &&
          /^\d+$/.test(value) &&
          Number.isSafeInteger(Number(value))
      );
    }
    return save.getSavedNoticesLogic({
      userId,
      corporation,
      limit: Number(limit),
      offset: Number(offset),
    });
  }
);
