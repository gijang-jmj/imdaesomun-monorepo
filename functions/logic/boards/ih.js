const { date, number, paragraphs } = require('./common');

const listUrl = 'https://www.ih.co.kr/main/sale_lease/notice.jsp';
const detailUrl = (seq) =>
  'https://www.ih.co.kr/main/bbs/bbsMsgDetail.do?msg_seq=' +
  seq +
  '&cate1=general&bcd=notice&pgdiv=general';

function parseList($) {
  const notices = [];
  for (const row of $('ul.generalList > li').toArray()) {
    // Attachment links also include msg_seq, but are not detail links.
    const link = $(row).find('.title a[href*="msg_seq="]').first();
    const match = /[?&]msg_seq=(\d+)(?:&|$)/.exec(link.attr('href'));
    if (!match) continue;
    const info = $(row).find('.writer_info');
    notices.push({
      seq: match[1],
      no: Number(match[1]),
      title: link.text().trim(),
      department: info.find('li.writer[title="작성자"]').text().trim(),
      regDate: date(
        info.find('li[title="작성일"]').text().trim(),
        'YYYY.MM.DD'
      ),
      hits: 0,
    });
  }
  if (!notices.length) throw new Error('IH notice list not found');
  return notices;
}

function parseDetail($) {
  const target = $('.con .detail').first();
  if (!target.length) throw new Error('IH notice body not found');
  const hits = number(
    $('.data_list dl dt')
      .filter((_, el) => $(el).text().trim() === '조회수')
      .first()
      .next('dd')
      .text()
  );
  const files = [];
  $('.add_file li').each((_, el) => {
    const fileName = $(el).find('a:not(.btn_preview)').first().text().trim();
    const href = $(el).find('a.btn_preview').attr('href');
    if (fileName && href && /^\/[^/]/.test(href)) {
      files.push({ fileName, fileLink: new URL(href, listUrl).href });
    }
  });
  return { hits, files, contents: paragraphs($, target) };
}

module.exports = { listUrl, parseList, detailUrl, parseDetail };
