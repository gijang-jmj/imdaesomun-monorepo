const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('cheerio');
const bmc = require('../logic/boards/bmc');
const { collect } = require('../logic/collect');

const row = `<tr><td data-label="번호">303</td>
<td data-label="제목"><a href="/board/view.do?boardId=BBS_0000004&amp;dataSid=800752" title="청년 매입임대 공고">청년...</a></td>
<td data-label="작성자"> 임대사업처 </td>
<td data-label="작성일">2026.11.27</td><td data-label="조회">20,544</td></tr>`;
const list = `<div class="tableWrap"><table><tbody>
<tr><td data-label="번호">공지</td></tr>${row}${row}</tbody></table></div>`;
const detail = `<div class="boardContWrap">
<div class="viewContent">모집공고<br><br>신청 기간 <strong>12월</strong><script>ignore()</script></div>
<ul class="fileList">
<li><span class="fileName">안내, 1부 &amp; 양식.hwpx</span>
<button onclick="fn_egov_preview('179559927110478.hwpx','/BBS_0000004/','안내, 1부 &amp; 양식.hwpx','bbs')">바로보기</button></li>
<li><span class="fileName">별첨.zip</span><a href="/board/download.do?boardId=BBS_0000004&amp;fileSid=1">다운로드</a></li>
</ul></div>`;

test('BMC maps dataSid to stable IDs, skips pinned rows and deduplicates', async () => {
  const urls = [];
  const items = await collect('bmc', bmc, async (url) => {
    urls.push(url);
    return load(url === bmc.listUrl ? list : detail);
  });
  assert.deepEqual(urls, [bmc.listUrl, bmc.detailUrl('800752')]);
  assert.equal(items.length, 1);
  const item = items[0];
  assert.equal(item.id, 'bmc800752');
  assert.equal(item.no, 303);
  assert.equal(item.seq, '800752');
  assert.equal(item.title, '청년 매입임대 공고');
  assert.equal(item.department, '임대사업처');
  assert.equal(item.regDate, Date.UTC(2026, 10, 27));
  assert.equal(item.hits, 20544);
  assert.equal(
    item.link,
    'https://www.bmc.busan.kr/board/view.do?boardId=BBS_0000004&menuCd=DOM_000000101001003000&orderBy=DATA_SID%20DESC&paging=ok&startPage=1&dataSid=800752'
  );
  assert.deepEqual(item.contents, ['모집공고', '신청 기간 12월']);
  const preview = new URL(item.files[0].fileLink);
  assert.equal(preview.pathname, '/sn3hcvConvert.jsp');
  assert.deepEqual(Object.fromEntries(preview.searchParams), {
    streFileNm: '179559927110478.hwpx',
    fileStreCours: '/BBS_0000004/',
    orignlFileNm: '안내, 1부 & 양식.hwpx',
    type: 'bbs',
  });
  assert.equal(
    item.files[1].fileLink,
    'https://www.bmc.busan.kr/board/download.do?boardId=BBS_0000004&fileSid=1'
  );
});

test('BMC preserves plain text articles without attachments', () => {
  assert.deepEqual(
    bmc.parseDetail(
      load(
        '<div class="boardContWrap"><div class="viewContent">본문</div></div>'
      )
    ),
    { contents: ['본문'], files: [] }
  );
});

test('malformed pages cannot replace existing notices with empty or invalid data', () => {
  assert.throws(() => bmc.parseList(load('maintenance')));
  assert.throws(() =>
    bmc.parseList(load(list.replace('2026.11.27', '2026.02.31')))
  );
  assert.throws(() => bmc.parseList(load(list.replace('800752', 'bad'))));
  assert.throws(() => bmc.parseDetail(load('<html>404</html>')));
  assert.throws(() =>
    bmc.parseDetail(
      load(
        detail.replace(
          '/board/download.do',
          'https://example.invalid/board/download.do'
        )
      )
    )
  );
});
