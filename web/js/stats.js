// The accuracy test's plan and arithmetic. No browser APIs, so it can be unit tested with Node.

/** Real distances to hold the hand at. 40 cm is missing because calibration already uses it. */
export const PLAN = [
  { cm: 30 }, { cm: 35 }, { cm: 45 }, { cm: 50 }, { cm: 55 }, { cm: 60 },
  { cm: 45, turned: true }, { cm: 55, turned: true },
];

/**
 * A reading is { person, cm, turned, game, simple }: the real distance, then what the game's
 * method and the simple knuckle-width method each measured, all in cm.
 */
export function summarise(readings, method) {
  if (!readings.length) return null;
  const errors = readings.map((r) => Math.abs(r[method] - r.cm));
  return {
    average: errors.reduce((a, b) => a + b, 0) / errors.length,
    worst: Math.max(...errors),
    readings: readings.length,
    people: new Set(readings.map((r) => r.person)).size,
  };
}

export function toCsv(readings) {
  const rows = readings.map((r) =>
    [r.person, r.cm, r.turned ? 'yes' : 'no', r.game.toFixed(2), r.simple.toFixed(2)].join(','));
  return ['person,real_cm,hand_turned,game_cm,simple_cm', ...rows].join('\n') + '\n';
}
