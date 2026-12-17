const { logger } = require('firebase-functions');

const axios = require('axios');

const revalidateHomePage = async () => {
  try {
    await axios.get('https://imdaesomun.vercel.app/api/revalidate', {
      timeout: 10000,
      maxRedirects: 0,
      headers: {
        'x-imdaesomun-api-key': process.env.IMDAESOMUN_API_KEY,
      },
    });

    logger.log('[revalidateHomePage] Revalidation successful.');
  } catch (error) {
    logger.error('[revalidateHomePage] Error revalidating:', {
      code: error.code,
      status: error.response?.status,
    });
  }
};

module.exports = {
  revalidateHomePage,
};
