const axios = require('axios');
const cheerio = require('cheerio');

async function loadPage(url, timeout = 12000) {
  const { data } = await axios.get(url, {
    timeout,
    maxContentLength: 5 * 1024 * 1024,
    maxRedirects: 3,
    responseType: 'text',
    signal: AbortSignal.timeout(timeout + 3000),
  });
  return cheerio.load(data);
}

// Keep each source independent. No writes until the entire page is parsed.
async function collect(corporation, board, load = loadPage) {
  // Leave time for other sources to commit and deliver alerts before timeout.
  const deadline = Date.now() + 180_000;
  async function fetchPage(url, stage) {
    const ih = corporation === 'ih';
    for (let attempt = 0; ; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error('Notice collection timed out');
      try {
        return await load(url, Math.min(ih ? 25000 : 12000, remaining));
      } catch (error) {
        const transient = [
          'ECONNRESET',
          'ECONNABORTED',
          'ETIMEDOUT',
          'ERR_CANCELED',
        ].includes(error.code);
        if (!ih || attempt || !transient) {
          throw new Error(
            stage +
              ' request failed: ' +
              (error.code || error.response?.status || 'unknown'),
            { cause: error }
          );
        }
      }
    }
  }
  const rows = board.parseList(await fetchPage(board.listUrl, 'list'));
  if (!rows.length || rows.length > 100)
    throw new Error('Unexpected notice count');
  const notices = [];
  const seen = new Set();
  for (const row of rows) {
    if (Date.now() > deadline) throw new Error('Notice collection timed out');
    if (!/^\d+$/.test(row.seq) || !row.title || !Number.isFinite(row.regDate)) {
      throw new Error('Invalid notice metadata');
    }
    if (seen.has(row.seq)) continue;
    seen.add(row.seq);
    const link = board.detailUrl(row.seq);
    const detail = board.parseDetail(await fetchPage(link, 'detail'));
    notices.push({
      ...row,
      ...detail,
      id: corporation + row.seq,
      corporation,
      link,
    });
  }
  return notices;
}

module.exports = { collect, loadPage };
