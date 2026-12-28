// Sestaví src/ do jediného souboru dist/gymme.html (JS i CSS vložené přímo v HTML).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT_NAME = 'gymme.html';
const TARGETS = ['safari17', 'chrome120'];

async function bundle(entry) {
  const result = await esbuild.build({
    entryPoints: [join(ROOT, entry)],
    bundle: true,
    write: false,
    minify: true,
    charset: 'utf8',
    format: 'esm',
    target: TARGETS,
    logLevel: 'silent',
  });
  return result.outputFiles[0].text.trim();
}

function insert(template, name, content) {
  const marker = `<!-- build:${name} -->`;
  if (!template.includes(marker)) throw new Error(`V šabloně chybí značka ${marker}`);
  // Funkce místo řetězce: znaky $ v kódu nesmí fungovat jako vzor náhrady.
  return template.replace(marker, () => content);
}

export function inlineAssets(template, { css, js }) {
  const safeCss = css.replace(/<\/(?=style)/gi, '<\\/');
  const safeJs = js.replace(/<\/(?=script)/gi, '<\\/');
  const withCss = insert(template, 'css', `<style>${safeCss}</style>`);
  return insert(withCss, 'js', `<script type="module">${safeJs}</script>`);
}

export async function build({ outDir = join(ROOT, 'dist') } = {}) {
  const [template, css, js] = await Promise.all([
    readFile(join(ROOT, 'src/index.html'), 'utf8'),
    bundle('src/styles/main.css'),
    bundle('src/main.js'),
  ]);
  const outFile = join(outDir, OUTPUT_NAME);
  await mkdir(outDir, { recursive: true });
  await writeFile(outFile, inlineAssets(template, { css, js }));
  return outFile;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(`Hotovo: ${await build()}`);
}
