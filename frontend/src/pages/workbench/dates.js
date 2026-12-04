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

// Today's day of `year`'s event in Advent of Code's time zone, or null if it isn't one.
export function todayIn(year, now = Date.now()) {
    const date = new Date(now - UNLOCK_UTC_HOUR * 3600 * 1000);
    const day = date.getUTCDate();
    const on = date.getUTCFullYear() === year && date.getUTCMonth() === 11 && day <= daysInYear(year);
    return on ? day : null;
}

// The day to open when picking `year`: today, else the first half-solved day, else the first
// unsolved one, else the newest. `stars` is { day: count } (null when unknown).
export function dayToOpen(year, stars, now = Date.now()) {
    const today = todayIn(year, now);
    if (today) {
        return today;
    }
    const last = latestDay(year, now);
    if (stars) {
        const days = Array.from({ length: last }, (_, i) => i + 1);
        const count = (d) => Number(stars[d] || 0);
        const day = days.find((d) => count(d) === 1) || days.find((d) => count(d) === 0);
        if (day) {
            return day;
        }
    }
    return last;
}

// How many puzzle parts a day has: the last day only has part one (its second star comes free
// once you have all the others).
export const partsOn = (year, day) => (day === daysInYear(year) ? 1 : 2);

// The part to open on a day with `stars` and `parts` parts: the first unsolved one, or the last
// part when all are solved.
export const partToOpen = (stars, parts = 2) => Math.min(Number(stars || 0) + 1, parts);

export const pad = (day) => String(day).padStart(2, '0');
