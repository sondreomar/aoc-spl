// Your guesses for a day (GET aoc/answers): what they say about an answer before it's submitted.

const toInt = (answer) => (/^-?\d+$/.test(String(answer ?? '').trim()) ? BigInt(String(answer).trim()) : null);

const HINTS = { high: 'too high', low: 'too low' };

/** "0:42" for a wait of 42 s (rounded up). */
export function formatWait(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** "between 400 and 600", "above 400", "below 600", or null without bounds. */
export function boundsText({ low, high } = {}) {
    if (low != null && high != null) {
        return `between ${low} and ${high}`;
    }
    if (low != null) {
        return `above ${low}`;
    }
    return high != null ? `below ${high}` : null;
}

/** Why `answer` is known to be wrong for `part` without submitting it, or null. */
export function knownWrong(answer, part, log) {
    const value = String(answer ?? '').trim();
    const guess = (log?.guesses || []).find((g) => g.part === part && g.answer === value && g.outcome === 'wrong');
    if (guess) {
        return `already guessed: wrong${guess.hint ? ` (${HINTS[guess.hint]})` : ''}`;
    }
    const { low, high } = log?.parts?.[part] || {};
    const n = toInt(value);
    if (n === null && (low != null || high != null)) {
        return 'not a number (there were too high/low replies)';
    }
    if (n !== null && low != null && n <= toInt(low)) {
        return `too low (${low} was too low)`;
    }
    if (n !== null && high != null && n >= toInt(high)) {
        return `too high (${high} was too high)`;
    }
    return null;
}

/** Milliseconds until another answer can be sent (0 when it can). */
export function waitLeft(log, now = Date.now()) {
    return log?.wait_until ? Math.max(0, Date.parse(log.wait_until) - now) : 0;
}

/** Why `answer` can't be submitted now, or null. */
export function blockReason(answer, part, log, now = Date.now()) {
    if (!String(answer ?? '').trim()) {
        return 'No answer';
    }
    const wrong = knownWrong(answer, part, log);
    if (wrong) {
        return `Known wrong: ${wrong}`;
    }
    const left = waitLeft(log, now);
    return left ? `Wait ${formatWait(left)}` : null;
}
