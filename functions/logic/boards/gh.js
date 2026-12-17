const { date, number, paragraphs } = require('./common');

const board = 'https://gh.or.kr/gh/announcement-of-salerental001.do';
const listUrl =
  board + '?mode=list&articleLimit=10&srCategoryId=12&article.offset=0';
const detailUrl = (seq) => board + '?mode=view&articleNo=' + seq;

function parseList($) {
  const notices = [];
  for (const row of $('.board-list-table-wrap table tbody > tr').toArray()) {
    const cells = $(row).children('td');
    const link = cells.filter('.title').find('a[href*="articleNo="]').first();
    const match = /[?&]articleNo=(\d+)(?:&|$)/.exec(link.attr('href'));
    if (!match) continue;
    notices.push({
      seq: match[1],
      no: number(cells.filter('.number').text()),
      title: link.text().trim(),
      department: cells.filter('.department').text().trim(),
      regDate: date(cells.filter('.date').text().trim(), 'YY.MM.DD'),
      hits: number(cells.filter('.hit').text()),
    });
  }
  if (!notices.length) throw new Error('GH notice list not found');
  return notices;
}

function parseDetail($) {
  const target = $('.fr-view').first();
  if (!target.length) throw new Error('GH notice body not found');
  const files = [];
  $('.download-file-list-wrap ul li').each((_, el) => {
    const fileName = $(el).find('.fileNm').first().text().trim();
    const fileId = $(el).find('button[data-id]').first().attr('data-id');
    if (fileName && fileId) {
      files.push({ fileName, fileLink: 'https://gh.or.kr/gh/conv.do', fileId });
    }
  });
  return { files, contents: paragraphs($, target) };
}

module.exports = { listUrl, parseList, detailUrl, parseDetail };
