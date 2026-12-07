import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { replay, MAX_TICKS } from './public/engine.mjs';

export function createRecordHandler(directory) {
  const data = resolve(directory);
  mkdirSync(data, { recursive: true });
  const record = join(data, 'orbit-relay-record.json');
  let best = null;
  try {
    const saved = JSON.parse(readFileSync(record, 'utf8'));
    if (Number.isSafeInteger(saved.ms) && saved.ms > 0 && typeof saved.date === 'string') best = saved;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  function json(response, status, value) {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(value));
  }

  return async function recordRequest(request, response) {
    if (request.method === 'GET') return json(response, 200, { best });
    if (request.method !== 'POST') return json(response, 405, { error: 'Method unavailable.' });
    if (request.headers['content-type'] !== 'application/json') return json(response, 415, { error: 'JSON required.' });
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > MAX_TICKS + 64) {
          json(response, 413, { error: 'Run is too long.' });
          return;
        }
        chunks.push(chunk);
      }
      const ms = replay(JSON.parse(Buffer.concat(chunks).toString())?.inputs);
      if (ms === null) return json(response, 422, { error: 'Run did not finish all five levels.' });
      const newRecord = best === null || ms < best.ms;
      if (newRecord) {
        const next = { ms, date: new Date().toISOString() };
        writeFileSync(record + '.tmp', JSON.stringify(next), { mode: 0o600 });
        renameSync(record + '.tmp', record);
        best = next;
      }
      return json(response, 200, { best, newRecord });
    } catch (error) {
      const invalid = error instanceof SyntaxError;
      if (!invalid) console.error('Could not save record:', error.message);
      return json(response, invalid ? 400 : 500, { error: invalid ? 'Invalid run.' : 'Could not save record.' });
    }
  };
}
