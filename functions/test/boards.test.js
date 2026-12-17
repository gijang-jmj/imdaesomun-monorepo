const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('cheerio');
const sh = require('../logic/boards/sh');
const gh = require('../logic/boards/gh');
const ih = require('../logic/boards/ih');

test('SH strips decorative labels and keeps separate file previews', () => {
  const rows = sh.parseList(
    load(`<div id="listTb"><table><tbody>
    <tr><td>1,001</td><td><a onclick="javascript:getDetailView('101');return false;">
    청년주택<span class="icoNew">NEW</span></a></td>
    <td>주택부</td><td>2026-01-02</td><td>1,029</td></tr></tbody></table></div>`)
  );
  assert.deepEqual(rows, [
    {
      seq: '101',
      no: 1001,
      title: '청년주택',
      department: '주택부',
      regDate: Date.UTC(2026, 0, 2),
      hits: 1029,
    },
  ]);
  assert.equal(
    new URL(sh.detailUrl(rows[0].seq)).searchParams.get('seq'),
    '101'
  );
  const detail = sh.parseDetail(
    load(`<table>
    <tr><td><a class="btnAttach">a.pdf</a><a class="icoView" href="/p?file=1"></a></td></tr>
    <tr><td><a class="btnAttach">b.pdf</a><a class="icoView" href="/p?file=2"></a></td></tr>
    <tr><td class="cont"><p>안내</p></td></tr></table>`)
  );
  assert.deepEqual(detail.files, [
    { fileName: 'a.pdf', fileLink: 'https://www.i-sh.co.kr/p?file=1' },
    { fileName: 'b.pdf', fileLink: 'https://www.i-sh.co.kr/p?file=2' },
  ]);
  assert.deepEqual(detail.contents, ['안내']);
});

test('GH keeps the preview file ID and parses two-digit years', () => {
  const rows = gh.parseList(
    load(`<div class="board-list-table-wrap"><table><tbody>
    <tr><td class="number">53</td><td class="title"><a href="?mode=view&amp;articleNo=555">행복주택</a></td>
    <td class="department">주택부</td><td class="date">26.12.11</td>
    <td class="hit">8,532</td></tr></tbody></table></div>`)
  );
  assert.equal(rows[0].seq, '555');
  assert.equal(rows[0].regDate, Date.UTC(2026, 11, 11));
  assert.equal(rows[0].hits, 8532);
  const detail = gh.parseDetail(
    load(`<div class="fr-view">내용</div>
    <div class="download-file-list-wrap"><ul><li><div class="fileNm">안내.hwp</div>
    <button data-id="321"></button></li></ul></div>`)
  );
  assert.deepEqual(detail.files, [
    {
      fileName: '안내.hwp',
      fileId: '321',
      fileLink: 'https://gh.or.kr/gh/conv.do',
    },
  ]);
});

test('IH ignores download links in list and excludes missing preview URLs', () => {
  const rows = ih.parseList(
    load(`<ul class="generalList">
    <li><a href="?msg_seq=200">첨부</a></li>
    <li><p class="title"><a href="/main/bbs/bbsMsgDetail.do?msg_seq=77&amp;cate1=general">추첨결과</a></p>
    <div class="writer_info"><ul><li class="writer" title="작성자">주거처</li>
    <li title="작성일">2026.12.15</li></ul></div></li></ul>`)
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].no, 77);
  assert.equal(rows[0].regDate, Date.UTC(2026, 11, 15));
  assert.equal(rows[0].department, '주거처');
  const detail = ih.parseDetail(
    load(`<div class="con"><div class="detail">내용</div></div>
    <div class="data_list"><dl><dt>조회수</dt><dd>2,003</dd></dl></div>
    <div class="add_file"><ul><li><a>안내.pdf</a><a class="btn_preview" href="/preview?file=1"></a></li>
    <li><a>첨부</a></li></ul></div>`)
  );
  assert.equal(detail.hits, 2003);
  assert.deepEqual(detail.files, [
    { fileName: '안내.pdf', fileLink: 'https://www.ih.co.kr/preview?file=1' },
  ]);
});

test('unexpected pages cannot silently replace valid notices', () => {
  const empty = load('<p>점검 중</p>');
  for (const board of [sh, gh, ih]) {
    assert.throws(() => board.parseList(empty), /list not found/);
    assert.throws(() => board.parseDetail(empty), /body not found/);
  }
});
