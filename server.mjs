import { createServer } from 'node:http';
import { orbitAssets } from './assets.mjs';
import { createRecordHandler } from './record.mjs';

const record = createRecordHandler(process.env.DATA_DIR || './data');
const assets = new Map(orbitAssets());

createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Permissions-Policy', 'accelerometer=(self), gyroscope=(self), fullscreen=(self)');
  if (pathname === '/api/record') return record(request, response);
  if (pathname === '/healthz' && ['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(200);
    return response.end();
  }
  const asset = assets.get(pathname);
  if (!asset || !['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(404);
    return response.end();
  }
  response.writeHead(200, { 'Content-Type': asset[0], 'Cache-Control': 'no-cache' });
  response.end(request.method === 'HEAD' ? undefined : asset[1]);
}).listen(Number(process.env.PORT || 3000), '0.0.0.0');
