// SPL helpers for the runner: swapping the input file and reading the answer from results.

import { pad } from './dates.js';

export const inputName = (year, day, example) =>
    example == null ? `${year}-${pad(day)}.txt` : `${year}-${pad(day)}-example-${example}.txt`;

export const solutionTemplate = (year, day) => `| inputaoc ${inputName(year, day)}\n`;

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Replaces the current day's input file with `target` in every `inputaoc` command (up to the next
 * `|` or `]`, so subsearches are covered too). Options and other days' files are left alone.
 * Returns { spl, count }, count being the number of files swapped.
 */
export function swapInput(spl, year, day, target) {
    const file = new RegExp(`(^|\\s)(["']?)${escape(inputName(year, day))}\\2(?=\\s|$)`, 'g');
    let count = 0;
    const swapped = spl.replace(/\binputaoc\b[^|\]]*/g, (command) =>
        command.replace(file, (match, space, quote) => {
            count += 1;
            return `${space}${quote}${target}${quote}`;
        })
    );
    return { spl: swapped, count };
}

export const countInputCalls = (spl, year, day) => swapInput(spl, year, day, '').count;

/**
 * The answer in `search/jobs` results (output_mode=json_rows): the `answer` field of the first
 * row if there is one, else its first field not starting with `_`. `fields` gives the order, which
 * JavaScript objects don't keep reliably. Returns { field, value } or null when there's no row.
 */
export function answerOf({ fields = [], rows = [] }) {
    if (!rows.length) {
        return null;
    }
    const names = fields.map((field) => (typeof field === 'string' ? field : field.name));
    let index = names.indexOf('answer');
    if (index < 0) {
        index = names.findIndex((name) => !name.startsWith('_'));
    }
    if (index < 0) {
        return null;
    }
    const value = rows[0][index];
    return { field: names[index], value: Array.isArray(value) ? value.join(' ') : value ?? null };
}

export const hasExpected = (expected) => expected != null && String(expected).trim() !== '';

// true or false when there's an expected answer to compare with, else null.
export function verdict(expected, answer) {
    if (!hasExpected(expected)) {
        return null;
    }
    return answer != null && String(answer).trim() === String(expected).trim();
}
