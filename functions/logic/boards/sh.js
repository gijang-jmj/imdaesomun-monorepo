const { date, number, paragraphs } = require('./common');

const base =
  'https://www.i-sh.co.kr/app/lay2/program/S48T1581C563/www/brd/m_247/';
const listUrl = base + 'list.do?multi_itm_seq=2';
const detailUrl = (seq) => base + 'view.do?seq=' + seq;

function parseList($) {
  const notices = [];
  for (const row of $('#listTb table tbody > tr').toArray()) {
    const cells = $(row).children('td');
    const link = cells.eq(1).find('a[onclick*="getDetailView"]').first();
    const match = /getDetailView\(\s*['"]?(\d+)['"]?\s*\)/.exec(
      link.attr('onclick')
    );
    if (!match) continue;
    const title = link.clone();
    title.find('.icoNew').remove();
    notices.push({
      seq: match[1],
      no: number(cells.eq(0).text()),
      title: title.text().trim(),
      department: cells.eq(2).text().trim(),
      regDate: date(cells.eq(3).text().trim(), 'YYYY-MM-DD'),
      hits: number(cells.eq(4).text()),
    });
  }
  if (!notices.length) throw new Error('SH notice list not found');
  return notices;
}

function parseDetail($) {
  const target = $('td.cont').first();
  if (!target.length) throw new Error('SH notice body not found');
  // SH can render several attachment rows. #fileControl only marks the first.
  const files = [];
  $('a.icoView[href]').each((_, el) => {
    const preview = $(el);
    const fileName = preview.prevAll('a.btnAttach').first().text().trim();
    const href = preview.attr('href');
    if (fileName && /^\/[^/]/.test(href)) {
      files.push({ fileName, fileLink: new URL(href, listUrl).href });
    }
  });
  return { files, contents: paragraphs($, target) };
}

module.exports = { listUrl, parseList, detailUrl, parseDetail };
