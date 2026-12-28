// Zdroj: GymmeShared/WorkoutSnapshot.swift (RestDefaults, HoldFormat), GymmeShared/SessionState.swift (RestClock)
export const REST_SECONDS = 120;
export const REST_STEP_SECONDS = 15;
export const REST_EXTEND_SECONDS = 30;
export const REST_PRESETS = [30, 60, 90, 120, 150, 180, 240, 300];
export const REST_WARNING_SECONDS = 10;
export const REST_COUNTDOWN_SECONDS = 3;

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** „30 s“, „2:00“ */
export const restLabel = (seconds) => (seconds < 60 ? `${seconds} s` : clock(seconds));

/** „45 s“, „20 min“, „1:30“ */
export function holdLabel(seconds) {
  if (seconds < 60) return `${seconds} s`;
  return seconds % 60 === 0 ? `${seconds / 60} min` : clock(seconds);
}

export const remainingMs = (endsAt, now) => Math.max(0, endsAt - now);
/** Co má v tuhle chvíli zaznít: 'warning' | 'count3' | 'count2' | 'count1' | 'end', null = nic. */
export function restCue(left) {
  if (left === 0) return 'end';
  const seconds = Math.ceil(left / 1000);
  if (seconds <= REST_COUNTDOWN_SECONDS) return `count${seconds}`;
  return seconds <= REST_WARNING_SECONDS ? 'warning' : null;
}

/** Zbývající čas pauzy „1:05“, zaokrouhleno nahoru na celou sekundu. */
export const formatRest = (ms) => clock(Math.ceil(ms / 1000));
/** Přidá čas ke konci pauzy; doběhlou pauzu prodlouží od teď. */
export const extendRest = (endsAt, now) => Math.max(endsAt ?? now, now) + REST_EXTEND_SECONDS * 1000;
