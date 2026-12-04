// The URL holds what you picked, down the path year > day > part (> variant): a picked day keeps
// its year, a picked part its day. Whatever is below the last pick is picked again on each load
// (the day by dayToOpen, the part by partToOpen), so it can change, say once you solve part one.

import { FIRST_YEAR, daysInYear, isUnlocked, latestYear, partsOn } from './dates.js';

const KEYS = ['year', 'day', 'part', 'variant'];
export const VARIANT_RE = /^[a-z0-9]+$/;

// { year, day, part, variant, depth }: depth is how far down the path the URL goes (0: nothing
// picked, 1: the year, 2: the day, 3: the part). Day and part are null when not picked.
export function parseLocation(search, now = Date.now()) {
    const query = new URLSearchParams(search);
    const loc = { year: latestYear(now), day: null, part: null, variant: '', depth: 0 };
    const year = query.get('year');
    if (/^\d{4}$/.test(year ?? '') && Number(year) >= FIRST_YEAR && Number(year) <= latestYear(now)) {
        loc.year = Number(year);
        loc.depth = 1;
    }
    const day = query.get('day');
    const d = Number(day);
    if (/^\d{1,2}$/.test(day ?? '') && d >= 1 && d <= daysInYear(loc.year) && isUnlocked(loc.year, d, now)) {
        loc.day = d;
        loc.depth = 2;
    } else {
        return loc;
    }
    const part = query.get('part');
    const variant = query.get('variant') ?? '';
    if (part === '1' || (part === '2' && partsOn(loc.year, loc.day) === 2)) {
        loc.part = Number(part);
        loc.depth = 3;
    }
    if (VARIANT_RE.test(variant)) {
        // A variant is a pick in its part (part one when the URL has none).
        loc.part = loc.part ?? 1;
        loc.variant = variant;
        loc.depth = 3;
    }
    return loc;
}

// `search` with the location's picks in it, and other parameters kept.
export function locationSearch(search, { year, day, part, variant, depth }) {
    const query = new URLSearchParams(search);
    KEYS.forEach((key) => query.delete(key));
    const picked = { year, day, part, variant: depth >= 3 ? variant : '' };
    KEYS.slice(0, depth).forEach((key) => query.set(key, String(picked[key])));
    if (picked.variant) {
        query.set('variant', picked.variant);
    }
    const text = query.toString();
    return text ? `?${text}` : '';
}
