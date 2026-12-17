// Read-only integration check. Never import the Firebase entry point here.
const assert = require('node:assert/strict');
const { collect, loadPage } = require('../logic/collect');
const bmc = require('../logic/boards/bmc');

async function check() {
  const notices = await collect('bmc', bmc);
  const sample =
    notices.find((item) => item.seq === '800752') ||
    bmc.parseDetail(await loadPage(bmc.detailUrl('800752')));
  assert.ok(sample.contents.length && sample.files.length);
  assert.ok(sample.files.some((file) => /\.pdf$/i.test(file.fileName)));
  for (const file of sample.files) {
    assert.equal(new URL(file.fileLink).pathname, '/sn3hcvConvert.jsp');
    const viewer = await loadPage(file.fileLink);
    assert.match(viewer('title').text(), /Document Viewer/i);
  }
  console.log('BMC list/detail count:', notices.length);
  for (const n of notices)
    console.log(n.id, n.no, n.contents.length, n.files.length);
  console.log(
    '800752: attachment viewers OK, attachments:',
    sample.files.length
  );
}

check().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
