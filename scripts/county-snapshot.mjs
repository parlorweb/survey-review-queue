import {Parser} from 'htmlparser2';

export const SOURCE = 'https://ext-web.yamhillcounty.gov/Roads/status.php';
export const MAX_BYTES = 1_000_000;
const LABELS = ['plat #', 'action', 'receipt date', 'surveyor'];
const TITLES = [
  'Review received digital', 'Review received physical', 'Receive received physical',
  'Review returned digital', 'Review returned by mail', 'Review returned physical', 'Review return physical',
  'Review to Co. Surveyor', 'Review to Co Surveyor', 'Review sent to Co. Surveyor', 'Review sent to Co Surveyor',
  'Review send to Co. Surveyor', 'Review send to Co Surveyor', 'Sent to Co. Surveyor', 'Sent to Co Surveyor',
  'Mylars received', 'Mylar received', 'Mylars submitted / paid', 'Mylars to Planning', 'Mylar to Planning',
  'Mylars to Public Work', 'Mylars to Public Works', 'Mylar to Public Work', 'Mylar to Public Works',
  'Mylar to Assessor', 'Mylars to Assessor', 'Mylar to Assessors', 'Mylars to Assessors', 'Filed',
];
const ACTIONS = new Map(TITLES.map(value => [value.toLowerCase(), value]));
const REPLACEMENT = '\uFFFD';
// Match the original Python collector's Unicode whitespace and name handling.
const whitespace = /[\p{White_Space}\x1c-\x1f]+/gu;
const collapse = value => value.replace(whitespace, ' ').replace(/^ | $/g, '');
const surveyorName = value => [...value].length <= 80 &&
  /^[\p{L} ,.'’&-]*$/u.test(value) ? value : '';

function clientName(value) {
  value = value.normalize('NFC');
  if (!value || [...value].length > 120 || !/\p{L}/u.test(value)) return '';
  if (/(?<!\p{Nd})(?:\p{Nd}[ ().-]*){7,}(?!\p{Nd})|(?<![\p{L}\p{N}_])(?:www\.|http)/iu.test(value)) return '';
  return /^[\p{L}\p{N}\p{M} ,.'’&()–/#+-]+$/u.test(value) ? value : '';
}
const isReviewLike = /(?<![\p{L}\p{N}_])(?:review(?![\p{L}\p{N}_])|recei[\p{L}\p{N}_]*|(?:re[cv][\p{L}\p{N}_]*|retu[\p{L}\p{N}_]*).*(?<![\p{L}\p{N}_])(?:digit|phys|mail)[\p{L}\p{N}_]*)/u;

export function snapshot(raw, now = () => new Date()) {
  const data = [], problems = [];
  let cols = null, width = 0, clientCol = -1, line = 0;
  let depth = 0, row = null, cell = null, ignore = 0;
  function processRow() {
    const i = ++line;
    const keys = row.map(value => value.toLowerCase());
    if (LABELS.every(label => keys.filter(key => key === label).length === 1)) {
      if (cols !== null) throw new Error('Multiple status headers: refusing to publish');
      if (keys.filter(key => key === 'client name').length > 1) throw new Error('Ambiguous client name header: refusing to publish');
      cols = LABELS.map(key => keys.indexOf(key));
      width = row.length;
      clientCol = keys.indexOf('client name');
      return;
    }
    if (cols === null || !row.some(Boolean)) return;
    if (row.length !== width || row.some(value => value.includes(REPLACEMENT))) {
      problems.push({line:i, text:'Incomplete status row; not used', plat:''});
      return;
    }
    const [plat, action, date, surveyor] = cols.map(c => row[c]);
    if (!/^(?:[A-Z]{1,6})?\d[\dA-Z .#()/-]{0,29}$/i.test(plat)) {
      problems.push({line:i, text:'Unrecognized record ID; not used', plat:''});
      return;
    }
    const key = action.toLowerCase();
    const label = ACTIONS.get(key) ?? (!key || isReviewLike.test(key) ? 'Unrecognized review action' : 'Other status');
    const rawDate = /^(?:\p{Nd}{4}-\p{Nd}{1,2}-\p{Nd}{1,2}|\p{Nd}{1,2}([/-])\p{Nd}{1,2}\1\p{Nd}{4})$/u.test(date) ? date : '';
    const client = clientCol === -1 ? '' : clientName(row[clientCol]);
    data.push({plat, action:label, rawDate, surveyor:surveyorName(surveyor), client, line:i});
  }
  const parser = new Parser({
    onopentag(name, attrs, implied) {
      if (implied) return;
      if (name === 'script' || name === 'style') ignore++;
      if (name === 'table') depth++;
      if (name === 'tr' && depth === 1) row = [];
      if ((name === 'th' || name === 'td') && row !== null && depth === 1) {
        cell = [];
        if (['colspan','rowspan'].some(k => Object.hasOwn(attrs,k) && attrs[k] !== '1')) cell.push(REPLACEMENT);
      }
    },
    ontext(text) { if (cell !== null && depth === 1 && !ignore) cell.push(text); },
    onclosetag(name, implied) {
      if (implied) return;
      if (name === 'table') depth--;
      if ((name === 'script' || name === 'style') && ignore) ignore--;
      if ((name === 'td' || name === 'th') && cell !== null && depth === 1 && row !== null) {
        row.push(collapse(cell.join('')));
        cell = null;
      }
      if (name === 'tr' && row !== null && depth === 1) {
        processRow();
        row = null;
      }
    },
  }, {decodeEntities:true});
  parser.end(raw);
  if (cols === null || !data.length || data.length > 10_000 || problems.length > Math.max(3, Math.floor(data.length / 10))) {
    throw new Error('Unexpected county response: refusing to replace the prior deployment');
  }
  const filed = new Set(data.filter(r => r.action === 'Filed').map(r => r.plat.toLowerCase()));
  const open = data.filter(r => !filed.has(r.plat.toLowerCase()));
  if (!open.length) throw new Error('No open-status data found: refusing to publish');
  return {data:open, problems, fetchedAt:now().toISOString()};
}

// Both transports bound decompressed payload size before UTF-8 decoding.
export async function readCountyBody(chunks) {
  const decoder = new TextDecoder('utf-8', {fatal:true});
  let total = 0;
  const decoded = [];
  for await (const chunk of chunks) {
    total += chunk.byteLength;
    if (total > MAX_BYTES) throw new Error('County response is larger than expected');
    decoded.push(decoder.decode(chunk, {stream:true}));
  }
  return decoded.join('') + decoder.decode();
}
