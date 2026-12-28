// Obrazovka nezhasne, dokud běží trénink. Zámek zmizí při skrytí stránky, proto se po návratu bere znovu.
export function createWakeLock() {
  let isWanted = false;
  let lock = null;
  async function apply() {
    if (!navigator.wakeLock || document.visibilityState !== 'visible') return;
    try {
      if (isWanted && (!lock || lock.released)) lock = await navigator.wakeLock.request('screen');
      if (!isWanted && lock) {
        await lock.release();
        lock = null;
      }
    } catch (error) {
      console.warn('Obrazovku se nepodařilo udržet zapnutou', error);
    }
  }
  document.addEventListener('visibilitychange', apply);
  return { set(next) {
    if (next === isWanted) return;
    isWanted = next;
    apply();
  } };
}
