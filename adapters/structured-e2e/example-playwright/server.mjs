// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';

export const assets = ['web/index.html', 'web/style.css', 'web/app.mjs', 'web/lamp.svg'];
const mime = { html: 'text/html', css: 'text/css', svg: 'image/svg+xml', mjs: 'text/javascript' };

// Only the browser's display calculation differs between the three builds.
export async function serve(root, calculation) {
  const routes = new Map();
  for (const path of [...assets, calculation]) {
    const name = path.split('/').at(-1);
    const route = path === calculation ? '/available.mjs' : '/' + name;
    routes.set(route, { type: mime[name.split('.').at(-1)], data: readFileSync(join(root, path)) });
  }
  const server = createServer((request, response) => {
    const asset = routes.get(request.url === '/' ? '/index.html' : request.url);
    if (!asset || request.method !== 'GET') {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      'Content-Type': asset.type + '; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'none'",
    });
    response.end(asset.data);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    close: () => server[Symbol.asyncDispose](),
  };
}

if (import.meta.main) {
  const app = await serve(import.meta.dirname, 'web/available.mjs');
  console.log('在庫管理 ' + app.url + '  終了は Ctrl+C');
}
