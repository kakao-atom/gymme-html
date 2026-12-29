/**
 * Kde appka běží: 'homescreen' = z ikony na ploše, 'apple-browser' = prohlížeč na iPhonu nebo iPadu, 'browser' = jinde.
 * Na iPhonu má ikona vlastní úložiště oddělené od prohlížeče, jinde ho sdílí.
 */
export function runPlace({ navigator, matchMedia }) {
  if (navigator.standalone === true || matchMedia('(display-mode: standalone)').matches) return 'homescreen';
  const isIpad = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1; // iPad se hlásí jako Mac
  return isIpad || /iPhone|iPad|iPod/.test(navigator.userAgent) ? 'apple-browser' : 'browser';
}
