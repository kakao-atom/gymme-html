// Upozornění na konec pauzy: zvuk (WebAudio) a vibrace tam, kde je prohlížeč umí.
// Pípání se smíchá s hudbou z jiné appky, nezastaví ji ani neztiší. iPhone to spojuje s tichým režimem: v něm a na pozadí
// takový zvuk nehraje. Zvuk, který by tichý režim obešel, by hudbu zastavil.
const BEEP_SECONDS = 0.2;
const GAP_SECONDS = 0.28;
const FADE_SECONDS = 0.03;
const VOLUME = 0.9;
const TONES = { warning: [660], count: [880], end: [880, 880, 1320] };
const VIBRATIONS = { warning: 80, count: 80, end: [200, 100, 200] };
let audio = null;
let isStale = false; // appka byla na pozadí; iPhone pak umí nechat zvuk „běžet“, ale mlčet

const isRunning = () => audio?.state === 'running';

/** Zvuk smí začít jen po klepnutí. Volá se při každém, aby se po návratu z pozadí obnovil dřív než konec pauzy. */
export async function unlockSound() {
  if (navigator.audioSession) navigator.audioSession.type = 'ambient';
  if (isStale) audio?.close().catch(() => {});
  if (isStale || !audio) audio = new AudioContext();
  isStale = false;
  if (!isRunning()) await audio.resume();
}

/** Připraví zvuk při klepnutích, dokud isWanted() platí. */
export function keepSoundReady(isWanted) {
  const failed = (error) => console.warn('Zvuk se nepovolil', error);
  document.addEventListener('click', () => { if (isWanted()) unlockSound().catch(failed); }, true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') isStale = true;
    else if (audio && !isRunning()) audio.resume().catch(failed);
  });
}

function play(tones) {
  tones.forEach((frequency, index) => {
    const start = audio.currentTime + index * GAP_SECONDS;
    const end = start + BEEP_SECONDS;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = 'triangle'; // přes hudbu je slyšet líp než čistý tón
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(VOLUME, start);
    gain.gain.setValueAtTime(VOLUME, end - FADE_SECONDS);
    gain.gain.linearRampToValueAtTime(0, end);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(end);
  });
}

export function signal(kind) {
  navigator.vibrate?.(VIBRATIONS[kind]);
  if (isRunning()) play(TONES[kind]);
}

/** Ukázka konce pauzy na klepnutí. Vrátí false, když prohlížeč zvuk nepustil. */
export async function testSound() {
  await Promise.race([unlockSound(), new Promise((resolve) => { setTimeout(resolve, 1000); })]);
  if (!isRunning()) return false;
  ['count', 'count', 'count', 'end'].forEach((kind, index) => setTimeout(() => signal(kind), index * 1000));
  return true;
}
