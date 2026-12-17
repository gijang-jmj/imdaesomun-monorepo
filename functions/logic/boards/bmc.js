const { date, number, paragraphs } = require('./common');

const origin = 'https://www.bmc.busan.kr';
const board = 'BBS_0000004';
const params = 'boardId=' + board + '&menuCd=DOM_000000101001003000';
const listUrl = origin + '/board/list2.do?' + params + '&contentsSid=29&cpath=';
const detailUrl = (seq) =>
  origin +
  '/board/view.do?' +
  params +
  '&orderBy=DATA_SID%20DESC&paging=ok&startPage=1&dataSid=' +
  seq;

function parseList($) {
  const notices = [];
  for (const row of $('.tableWrap tbody tr').toArray()) {
    const cell = (name) => $(row).find('td[data-label="' + name + '"]');
    const no = cell('번호').text().trim();
    if (!/^\d+$/.test(no)) continue;
    const link = cell('제목').find('a[href*="dataSid="]').first();
    const url = new URL(link.attr('href') || '', origin);
    const seq = url.searchParams.get('dataSid');
    const title = (link.attr('title') || link.text()).trim();
    if (
      url.origin !== origin ||
      url.pathname !== '/board/view.do' ||
      url.searchParams.get('boardId') !== board ||
      !/^\d+$/.test(seq) ||
      !title
    )
      throw new Error('Invalid BMC list row');
    notices.push({
      seq,
      no: number(no),
      title,
      department: cell('작성자').text().trim(),
      regDate: date(cell('작성일').text(), 'YYYY.MM.DD'),
      hits: number(cell('조회').text()),
    });
  }
  if (!notices.length) throw new Error('BMC notice list not found');
  return notices;
}

function fileUrl(item, fileName) {
  // The viewer also accepts GET. Read the displayed name instead of splitting
  // the JavaScript arguments on commas or executing the page's script.
  const onclick =
    item.find('[onclick*="fn_egov_preview"]').attr('onclick') || '';
  const match = /fn_egov_preview\(\s*'([^']+)'\s*,\s*'([^']+)'\s*,/.exec(
    onclick
  );
  if (match && /^[\w.-]+$/.test(match[1]) && match[2] === '/' + board + '/') {
    const query = new URLSearchParams({
      streFileNm: match[1],
      fileStreCours: match[2],
      orignlFileNm: fileName,
      type: 'bbs',
    });
    return origin + '/sn3hcvConvert.jsp?' + query;
  }
  const href = item.find('a[href*="/board/download.do"]').attr('href');
  const url = new URL(href || '', origin);
  if (
    url.origin !== origin ||
    url.pathname !== '/board/download.do' ||
    url.searchParams.get('boardId') !== board ||
    !/^\d+$/.test(url.searchParams.get('fileSid'))
  ) {
    throw new Error('Invalid BMC attachment');
  }
  return url.href;
}

function parseDetail($) {
  const target = $('.boardContWrap .viewContent').first();
  if (!target.length) throw new Error('BMC notice body not found');
  const contents = paragraphs($, target);
  const files = [];
  for (const node of $('.boardContWrap .fileList li').toArray()) {
    const item = $(node);
    const fileName = item.find('.fileName').text().trim();
    if (!fileName) throw new Error('Missing BMC filename');
    files.push({ fileName, fileLink: fileUrl(item, fileName) });
  }
  if (!files.length && !contents.length) throw new Error('Empty BMC notice');
  return { files, contents };
}

module.exports = { listUrl, parseList, detailUrl, parseDetail };
