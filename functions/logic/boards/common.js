const dayjs = require('dayjs');
dayjs.extend(require('dayjs/plugin/customParseFormat'));
dayjs.extend(require('dayjs/plugin/utc'));

function date(text, format) {
  const parsed = dayjs.utc(text.trim(), format, true);
  if (!parsed.isValid()) throw new Error('Invalid notice date');
  return parsed.valueOf();
}

function number(text) {
  return Number.parseInt(text.replaceAll(',', '').trim(), 10) || 0;
}

function paragraphs($, target) {
  const body = target.clone();
  body.find('script,style,noscript').remove();
  body.find('br').replaceWith('\n');
  body.find('p,div,li,tr,h1,h2,h3,h4').each((_, el) => {
    $(el).before('\n').after('\n');
  });
  body.find('td,th').append(' ');
  return body
    .text()
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

module.exports = { date, number, paragraphs };
