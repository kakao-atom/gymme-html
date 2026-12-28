// Upozornění na konec pauzy: zvuk (WebAudio) a vibrace tam, kde je prohlížeč umí.
const BEEP_SECONDS = 0.15;
const TONES = { warning: [660], count: [880], end: [880, 880, 1320] };
const VIBRATIONS = { warning: 80, count: 80, end: [200, 100, 200] };
let audio = null;

/** Zvuk smí začít jen po klepnutí, proto se připraví při odkliknutí série. */
export function unlockSound() {
  // Pípání se smíchá s hudbou z jiné appky, nezastaví ji ani neztiší. Proto taky na iPhonu nejde pípat na pozadí.
  if (navigator.audioSession) navigator.audioSession.type = 'ambient';
  audio ??= new AudioContext();
  // po návratu z pozadí má iPhone stav 'interrupted'
  if (audio.state !== 'running') audio.resume().catch((error) => console.warn('Zvuk se nepovolil', error));
}

export function signal(kind) {
  navigator.vibrate?.(VIBRATIONS[kind]);
  if (audio?.state !== 'running') return;
  TONES[kind].forEach((frequency, index) => {
    const start = audio.currentTime + index * BEEP_SECONDS * 1.6;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.25, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + BEEP_SECONDS);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + BEEP_SECONDS);
  });
}
