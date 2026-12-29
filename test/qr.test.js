import assert from 'node:assert/strict';
import { test } from 'node:test';
import { personLink, readSetupLink } from '../src/core/setup-link.js';
import { qrMatrix, qrPath } from '../src/ui/qr.js';

const SYNC = { url: 'https://script.google.com/macros/s/ABC/exec', token: 'test-token' };

test('QR kód má správnou velikost a rohové značky', () => {
  const { size, isDark } = qrMatrix(`https://example.github.io/${'a'.repeat(248)}`);
  assert.equal(size, 65);
  assert.deepEqual([isDark(0, 0), isDark(1, 1), isDark(0, size - 1), isDark(size - 1, 0)], [true, false, true, true]);
});

test('kresba QR kódu pokryje přesně tmavá pole', () => {
  const matrix = { size: 3, isDark: (row, column) => [[1, 1, 0], [0, 0, 0], [1, 0, 1]][row][column] === 1 };
  assert.equal(qrPath(matrix, 4), 'M4 4h2v1h-2zM4 6h1v1h-1zM6 6h1v1h-1z');
});

test('osobní odkaz vychází z adresy appky bez původní mřížky', () => {
  const link = personLink('https://example.github.io/gymme-html/#neco', SYNC, 'P2');
  assert.equal(link.split('#').length, 2);
  assert.deepEqual(readSetupLink(link.slice(link.indexOf('#'))), { ...SYNC, personId: 'P2' });
  assert.throws(() => personLink('file:///Users/x/gymme.html', SYNC, 'P2'), /Otevři Gymme z webu/);
});
