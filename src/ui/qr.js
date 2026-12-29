// QR kód nakreslený přímo v appce. Obsahuje token, proto se nikdy nesmí posílat žádné online službě.
import qrcode from 'qrcode-generator';
import { svg } from './dom.js';

const QUIET_ZONE = 4; // povinný světlý okraj, bez něj fotoaparát kód nenajde

export function qrMatrix(text) {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  return { size: code.getModuleCount(), isDark: (row, column) => code.isDark(row, column) };
}

/** Tmavá pole jako jedna cesta, sousední v řádku spojená. */
export function qrPath({ size, isDark }, offset) {
  let path = '';
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const start = column;
      while (column < size && isDark(row, column)) column += 1;
      const width = column - start;
      if (width) path += `M${start + offset} ${row + offset}h${width}v1h-${width}z`;
    }
  }
  return path;
}

export function qrCode(text) {
  const matrix = qrMatrix(text);
  const side = matrix.size + 2 * QUIET_ZONE;
  return svg('svg', { class: 'qr', viewBox: `0 0 ${side} ${side}`, role: 'img', 'aria-label': 'QR kód' },
    svg('rect', { width: side, height: side, fill: '#fff' }), svg('path', { d: qrPath(matrix, QUIET_ZONE), fill: '#000' }));
}
