import {MAX_BYTES, SOURCE, readCountyBody, snapshot} from '../scripts/county-snapshot.mjs';

const PATH = '/api/county-status';
const PAGE_ORIGIN = 'https://parlorweb.github.io';
const LIMIT_MS = 10_000;
const headers = {
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'cross-origin',
  'Vary': 'Origin',
};
const cors = {'Access-Control-Allow-Origin': PAGE_ORIGIN};
function json(body, status, allowed = false) {
  return new Response(JSON.stringify(body), {status, headers:{...headers, ...(allowed ? cors : {})}});
}

async function* streamBody(stream) {
  const reader = stream.getReader();
  let complete = false;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) {complete = true; return;}
      yield value;
    }
  } finally {
    if (!complete) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export function handler({requestSource = (...args) => fetch(...args), now = () => new Date(), limitMs = LIMIT_MS} = {}) {
  return async function check(request) {
    const authorized = request.headers.get('origin') === PAGE_ORIGIN;
    const path = new URL(request.url);
    if (path.pathname !== PATH || path.search) return json({error:'Not found.'}, 404, authorized);
    if (!authorized) return json({error:'Use the Survey Review Queue to check county status.'}, 403);
    if (request.method === 'OPTIONS' && request.headers.get('access-control-request-method') === 'GET') {
      if (request.headers.get('access-control-request-headers')) return json({error:'Request headers are not allowed.'}, 400, true);
      return new Response(null, {status:204, headers:{...headers, ...cors, 'Access-Control-Allow-Methods':'GET'}});
    }
    if (request.method !== 'GET') return json({error:'Method not allowed.'}, 405, true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), limitMs);
    let phase = 'upstream fetch';
    try {
      const source = await requestSource(SOURCE, {
        method:'GET', redirect:'manual', signal:controller.signal,
        cf:{cacheTtl:0, cacheEverything:false},
        headers:{Accept:'text/html', 'Cache-Control':'no-cache, no-store'},
      });
      phase = 'upstream HTTP '+source.status;
      if (source.status !== 200 || !/^text\/html(?:\s*;|\s*$)/i.test(source.headers.get('content-type') ?? '') ||
           Number(source.headers.get('content-length')) > MAX_BYTES || !source.body) {
        if (source.body) void source.body.cancel().catch(() => {});
        throw new Error('Invalid upstream response');
      }
      phase = 'bounded UTF-8 response';
      const raw = await readCountyBody(streamBody(source.body));
      if (controller.signal.aborted) throw new Error('County request timed out');
      phase = 'county table validation';
      return json(snapshot(raw, now), 200, true);
    } catch(error) {
      console.warn('County check failed:', phase, error?.name ?? 'Error');
      return json({error:'Could not check the county status page.'}, controller.signal.aborted ? 504 : 502, true);
    } finally {
      clearTimeout(timer);
    }
  };
}

export default {fetch:handler()};
