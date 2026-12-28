// Upozornění na konec pauzy: zvuk (WebAudio) a vibrace tam, kde je prohlížeč umí.
const BEEP_SECONDS = 0.15;
const PATTERNS = { warning: { tones: [660], vibration: 80 }, end: { tones: [880, 880, 1320], vibration: [200, 100, 200] } };
let audio = null;

/** Zvuk smí začít jen po klepnutí, proto se připraví při odkliknutí série. */
export function unlockSound() {
  audio ??= new AudioContext();
  if (audio.state === 'suspended') audio.resume().catch((error) => console.warn('Zvuk se nepovolil', error));
}

export function signal(kind) {
  const { tones, vibration } = PATTERNS[kind];
  navigator.vibrate?.(vibration);
  if (audio?.state !== 'running') return;
  tones.forEach((frequency, index) => {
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
