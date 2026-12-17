const { getAppCheck } = require('firebase-admin/app-check');
const { getAuth } = require('firebase-admin/auth');
const { logger } = require('firebase-functions');
const { onRequest } = require('firebase-functions/v2/https');
const cors = require('cors')({
  origin: ['https://imdaesomun.web.app', 'https://imdaesomun.vercel.app'],
  methods: ['GET', 'POST'],
  credentials: true,
});

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requireValue(condition) {
  if (!condition) throw new HttpError(400, 'Missing parameter.');
}

function documentId(value) {
  requireValue(
    typeof value === 'string' &&
      value.trim() &&
      !value.includes('/') &&
      !['.', '..'].includes(value) &&
      !/^__.*__$/.test(value) &&
      Buffer.byteLength(value) <= 1500
  );
  return value;
}

async function authenticate(headers) {
  const key = headers['x-imdaesomun-api-key'];
  const token = headers['x-firebase-appcheck'];
  if (key && key === process.env.IMDAESOMUN_API_KEY) return;
  // Legacy mobile clients bootstrap Remote Config only after a 401.
  if (key || !token) throw new HttpError(401, 'Unauthorized');
  try {
    await getAppCheck().verifyToken(token);
  } catch {
    throw new HttpError(403, 'Invalid App Check token');
  }
}

async function requireAdmin(headers) {
  const match = /^Bearer (\S+)$/i.exec(headers.authorization || '');
  if (match) {
    try {
      const claims = await getAuth().verifyIdToken(match[1], true);
      if (claims.admin === true) return;
    } catch {
      // Do not return provider errors or credentials to the client.
    }
  }
  throw new HttpError(403, 'Administrator access required.');
}

function endpoint(
  method,
  failure,
  handler,
  { admin = false, ...options } = {}
) {
  return onRequest(
    { region: 'asia-northeast1', secrets: ['IMDAESOMUN_API_KEY'], ...options },
    (req, res) =>
      cors(req, res, async () => {
        try {
          if (req.method !== method) throw new HttpError(404, 'Not Found');
          await authenticate(req.headers);
          if (admin) await requireAdmin(req.headers);
          const input = method === 'GET' ? req.query : req.body;
          const output = await handler(input || {});
          res.status(200).send(output);
        } catch (error) {
          if (error instanceof HttpError)
            return res.status(error.status).send({ error: error.message });
          logger.error(failure, { code: error.code, type: error.name });
          return res.status(500).send({ error: failure });
        }
      })
  );
}

module.exports = { endpoint, HttpError, requireValue, documentId };
