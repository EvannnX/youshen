// 跋杯: two crescent blocks (珓杯) are dropped before the figure. One flat and one round side
// up is 圣杯, by custom consent; both flat sides up is 笑杯, undecided; both round sides up is
// 阴杯, by custom refusal. The page demonstrates the custom; it does not read the deity's will.

export const CASTS = {
  sheng: { name: '圣杯', said: '一平一凸，圣杯，依俗是应允。', answered: true },
  xiao: { name: '笑杯', said: '两片平面朝上，笑杯，依俗是未定。', answered: false },
  yin: { name: '阴杯', said: '两片凸面朝上，阴杯，依俗是不允。', answered: false },
};
/** Three casts without consent close the day, as a refusal is taken in the temple. */
export const CASTS_PER_DAY = 3;
export const NOT_TODAY = '三次未得圣杯，今日不必强求。';

/** The day's failed casts, read from what the browser kept; any other day starts afresh. */
export function readCastRecord(raw, today) {
  try {
    const record = JSON.parse(raw);
    if (record?.day === today && Number.isInteger(record.misses) && record.misses >= 0) return record;
  } catch {
    // nothing kept, or kept by something else: start the day afresh
  }
  return { day: today, misses: 0 };
}

/** The record after one more cast: consent clears the misses, anything else adds one. */
export function recordCast(record, result) {
  return { ...record, misses: result.answered ? 0 : record.misses + 1 };
}

export const closedForToday = (record) => record.misses >= CASTS_PER_DAY;

/** Each block lands flat side up or round side up with even odds. */
export function castBlocks(random = Math.random) {
  const firstFlat = random() < 0.5;
  const secondFlat = random() < 0.5;
  if (firstFlat !== secondFlat) return 'sheng';
  return firstFlat ? 'xiao' : 'yin';
}

/** How long the visitor waits before asking again after a refusal. */
export const REFUSAL_PAUSE_MS = 4000;
