import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { build, inlineAssets } from '../tools/build.mjs';

let outDir;
let html;

before(async () => {
  outDir = await mkdtemp(join(tmpdir(), 'gymme-build-'));
  await build({ outDir });
  html = await readFile(join(outDir, 'gymme.html'), 'utf8');
});

after(() => rm(outDir, { recursive: true, force: true }));

test('výstupem sestavení je jediný soubor gymme.html', async () => {
  assert.deepEqual(await readdir(outDir), ['gymme.html']);
});

test('HTML obsahuje vložené styly, skript i prázdný blok pro data', () => {
  assert.match(html, /<style>[^<]*#c8f542/);
  assert.match(html, /<script type="module">[\s\S]*Google tabulka[\s\S]*<\/script>/);
  assert.match(html, /<script id="gymme-data" type="application\/json"><\/script>/);
  assert.doesNotMatch(html, /<!-- build:/);
  assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes">/, 'starší iOS by ikonu z plochy otevřel v Safari');
});

test('HTML nenačítá žádné externí soubory, takže funguje offline', () => {
  assert.doesNotMatch(html, /<script[^>]+src=/);
  assert.doesNotMatch(html, /<link[^>]+href=/);
  assert.doesNotMatch(html, /@import|url\(\s*['"]?https?:/);
});

test('vložený kód nemůže předčasně ukončit značku script', () => {
  const template = '<!-- build:css --><!-- build:js -->';
  const result = inlineAssets(template, { css: '', js: 'const s = "</script>";' });
  assert.equal(result.match(/<\/script>/g).length, 1);
});

test('znaky $ ve vloženém kódu zůstanou beze změny', () => {
  const template = '<!-- build:css --><!-- build:js -->';
  const result = inlineAssets(template, { css: '', js: "const s = '$&$1$$';" });
  assert.ok(result.includes("const s = '$&$1$$';"));
});

test('šablona bez značky pro vložení skončí chybou', () => {
  assert.throws(() => inlineAssets('<html></html>', { css: '', js: '' }), /build:css/);
});
