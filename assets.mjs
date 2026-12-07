import { readFileSync } from 'node:fs';

export function orbitAssets({ insideLab = false } = {}) {
  const files = [
    ['/', 'index.html', 'text/html'],
    ['/style.css', 'style.css', 'text/css'],
    ['/game.mjs', 'game.mjs', 'text/javascript'],
    ['/engine.mjs', 'engine.mjs', 'text/javascript'],
  ];
  return files.map(([path, file, type]) => {
    const source = readFileSync(new URL('./public/' + file, import.meta.url), 'utf8');
    const page = path === '/' ? source
      .replace('__RECORD_ENDPOINT__', insideLab ? '../api/record' : './api/record')
      .replace('__LAB_BACK_LINK__', insideLab ? '<a class="back" href="../home/">← Wix Lab</a>' : '') : source;
    return [path, [type + '; charset=utf-8', page]];
  });
}
