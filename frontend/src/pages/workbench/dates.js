// Advent of Code's calendar, matching the checks in app/bin/aoc_lib.py.

export const FIRST_YEAR = 2015;
// Puzzles unlock at midnight UTC-5 (no daylight saving time in December).
const UNLOCK_UTC_HOUR = 5;

export const daysInYear = (year) => (year >= 2025 ? 12 : 25);

export const unlockTime = (year, day) => Date.UTC(year, 11, day, UNLOCK_UTC_HOUR);

export const isUnlocked = (year, day, now = Date.now()) => now >= unlockTime(year, day);

// The newest year with at least one unlocked day.
export function latestYear(now = Date.now()) {
    const year = new Date(now).getUTCFullYear();
    return isUnlocked(year, 1, now) ? year : year - 1;
}

export function years(now = Date.now()) {
    const list = [];
    for (let year = latestYear(now); year >= FIRST_YEAR; year -= 1) {
        list.push(year);
    }
    return list;
}

// The newest unlocked day of `year`.
export function latestDay(year, now = Date.now()) {
    for (let day = daysInYear(year); day > 1; day -= 1) {
        if (isUnlocked(year, day, now)) {
            return day;
        }
    }
    return 1;
}

export const pad = (day) => String(day).padStart(2, '0');
