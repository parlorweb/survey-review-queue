import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {MAX_BYTES, SOURCE, snapshot} from './county-snapshot.mjs';
import {handler} from '../worker/index.mjs';

const ORIGIN = 'https://parlorweb.github.io';
const ENDPOINT = 'https://worker.example/api/county-status';
const header = '<tr><th>Plat #</th><th>Client Name</th><th>Surveyor</th><th>Action</th><th>Payment</th><th>Receipt Date</th></tr>';
const row = (plat = '202601p', {
  client = 'Example Ridge Phase 2', surveyor = 'Sample Surveyor', action = 'Review received digital', date = '11-30-2026',
} = {}) => `<tr><td>${plat}</td><td>${client}</td><td>${surveyor}</td><td>${action}</td><td>NEVER EXPORT PAYMENT</td><td>${date}</td></tr>`;
const table = (rows = row(), labels = header) => '<table>'+labels+rows+'</table>';
const response = body => new Response(body, {headers:{'content-type':'text/html; charset=utf-8'}});
const req = (url = ENDPOINT, method = 'GET', origin = ORIGIN) =>
  new Request(url, {method, headers:origin ? {Origin:origin, Cookie:'not-forwarded', Authorization:'not-forwarded'} : {}});
const python = raw => spawnSync('python3', ['-c', 'from scripts.snapshot import snapshot; import json,sys; print(json.dumps(snapshot(sys.stdin.read())))'],
  {input:raw, encoding:'utf8'});
function parity(raw) {
  const oracle = python(raw);
  assert.equal(oracle.status, 0, oracle.stderr);
  const {fetchedAt:ignored, ...wanted} = JSON.parse(oracle.stdout);
  const {fetchedAt:ignoredNew, ...actual} = snapshot(raw);
  assert.deepEqual(actual, wanted);
  return actual;
}

test('real-field validation parity, designated public name only, action/date rules and removing filed histories', () => {
  const records = [
    row('B12345', {client:'García &amp; Sons – Phase 2', surveyor:'O’Shay, María-Luisa', date:'2026-11-30'}),
    row('B12346', {client:'García &#038; Sons &frac12;', surveyor:'\u00a0Example\u2003  Surveyor  ', action:'review send to co. surveyor', date:'11/30-2026'}),
    row('B12347', {client:'Pat 503.555.0199', surveyor:'phone 123', action:'review sent digitally'}),
    row('B12348', {client:'Pat www.example.org', surveyor:'nobody@example.org', action:'Recievd digitl'}),
    row('B12349', {client:'Pat client@example.org', action:'NEVER EXPORT NOTE'}),
    row('B12350', {client:'Alfa <span>Alpha</span><script>NEVER EXPORT SCRIPT</script>'}),
    row('B12351', {client:'INVALID SURROGATE \uFFFD'}),
    row('B12352', {client:'old name excluded'}),
    row('b12352', {action:'Filed'}),
    row('RECORD-ID-NOT-PUBLIC'),
    '<tr><td colspan=6>Unexpected row</td></tr>',
  ].join('');
  const {data,problems} = parity(table(records));
  assert.equal(data.length, 6);
  assert.equal(problems.length, 3);
  assert.doesNotMatch(JSON.stringify(data), /NEVER EXPORT|old name excluded|503|@example.org|www.example.org/);
  const owner = parity(table(row(), header.replace('Client Name', 'Owner')));
  assert.equal(owner.data[0].client, '');
});

test('ambiguity, bad parse, noisy table, and filed-only are rejected by both', () => {
  for (const raw of [
    'Blocked', table(''), table(row(), header+header),
    table(row(), header.replace('Payment', 'Client Name')),
    table(row('202601p', {action:'Filed'})),
    table(row() + row('broken').repeat(4)),
  ]) {
    assert.notEqual(python(raw).status, 0);
    assert.throws(() => snapshot(raw));
  }
});

test('each refresh fetches fixed county source and records its successful check time', async () => {
  const times = [new Date('2026-12-03T19:04:01.000Z'), new Date('2026-12-03T19:04:02.123Z')];
  const calls = [];
  const check = handler({requestSource:async (url, options) => {
    calls.push({url,options});
    return response(table(row(calls.length === 1 ? '202601p' : '202602p')));
  }, now:() => times.shift()});
  const result = [];
  for (let i=0; i<2; i++) {
    const res = await check(req());
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    result.push(await res.json());
  }
  assert.equal(calls.length, 2);
  assert.deepEqual(result.map(r => r.fetchedAt), ['2026-12-03T19:04:01.000Z','2026-12-03T19:04:02.123Z']);
  assert.deepEqual(result.map(r => r.data[0].plat), ['202601p', '202602p']);
  for (const {url,options} of calls) {
    assert.equal(url, SOURCE);
    assert.equal(options.redirect, 'manual');
    assert.deepEqual(options.cf, {cacheTtl:0, cacheEverything:false});
    assert.match(options.headers['Cache-Control'], /no-cache/);
    assert.ok(!('Cookie' in options.headers));
    assert.ok(!('Authorization' in options.headers));
  }
});

test('origin, path and methods do not let other callers select a destination', async () => {
  let calls=0;
  const check=handler({requestSource:async () => {calls++; return response(table());}});
  for (const [incoming, wanted] of [
    [req(ENDPOINT,'GET','https://other.example'),403],
    [req(ENDPOINT,'GET',''),403],
    [req(ENDPOINT+'?source=elsewhere'),404],
    [req(ENDPOINT,'POST'),405],
    [req('https://worker.example/'),404],
  ]) assert.equal((await check(incoming)).status,wanted);
  assert.equal(calls,0);
});

test('upstream redirect, invalid HTML/type/encoding and body size fail closed without a new timestamp', async () => {
  const stale = '<table><tr><td>PRIVATE TOKEN</td></tr></table>';
  for (const source of [
    () => new Response(stale, {status:301,headers:{Location:'https://other.example'}}),
    () => new Response(stale),
    () => response(stale),
    () => response(new Uint8Array([0xc3,0x28])),
    () => response('a'.repeat(MAX_BYTES + 1)),
    () => new Response('', {headers:{'content-length':String(MAX_BYTES + 1),'content-type':'text/html'}}),
  ]) {
    const check = handler({requestSource:source, now:() => assert.fail('timestamp cannot be updated')});
    const r = await check(req());
    assert.equal(r.status, 502);
    assert.deepEqual(await r.json(), {error:'Could not check the county status page.'});
  }
});

test('timeout covers headers and slow response body', async () => {
  for (const requestSource of [
    (_, {signal}) => new Promise((resolve,reject) => signal.addEventListener('abort', () => reject(signal.reason))),
    (_, {signal}) => response(new ReadableStream({
      start(c) { signal.addEventListener('abort', () => c.error(signal.reason)); },
    })),
  ]) {
    const r = await handler({limitMs:10,requestSource})(req());
    assert.equal(r.status, 504);
    assert.ok(!Object.hasOwn(await r.json(),'fetchedAt'));
  }
});

test('scheduled and live parsers retain optional mylar handoffs only from approved action labels',async()=>{
  const html=table(row('202601p',{action:'Mylars to Planning'})+
    row('202602p',{action:'Mylars to Public Work'})+
    row('202603p',{action:'Mylars to Public Works'})+row('202604p',{action:'Mylars to Assessors'}));
  const checked=await handler({requestSource:async()=>response(html)})(req());
  assert.equal(checked.status,200);
  const live=await checked.json(), scheduled=parity(html);
  assert.deepEqual(live.data,scheduled.data);
  assert.equal(live.data.length,4);
  assert.deepEqual(live.problems,[]);
});
