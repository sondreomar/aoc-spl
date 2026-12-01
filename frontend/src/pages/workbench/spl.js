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

const fieldNames = (fields) => fields.map((field) => (typeof field === 'string' ? field : field.name));

// The field that names a search's answer explicitly.
export const SOLUTION_FIELD = 'solution';

const joined = (value) => (Array.isArray(value) ? value.join(' ') : value ?? null);
const isEmpty = (value) => value == null || String(value).trim() === '';

/**
 * The `solution` field's values, if the results have that field: { values: distinct non-empty
 * values, rows: indexes of the rows that have one }, else null.
 */
function solutionValues(names, rows) {
    const index = names.indexOf(SOLUTION_FIELD);
    if (index < 0) {
        return null;
    }
    const used = rows.map((row, i) => [i, joined(row[index])]).filter(([, value]) => !isEmpty(value));
    return { values: [...new Set(used.map(([, value]) => String(value).trim()))], rows: used.map(([i]) => i) };
}

/**
 * The answer in `search/jobs` results (output_mode=json_rows), by a strict rule:
 * - with a `solution` field: its value, if every row that has one agrees (one row with a value,
 *   or the same value on several, as `eventstats ... as solution` gives);
 * - else the only value of a result that's exactly one row of one field (fields starting with `_`
 *   don't count);
 * - else none (see answerProblem).
 * `fields` gives the order, which JavaScript objects don't keep reliably. Returns
 * { field, value, rows } (rows: the indexes the value comes from) or null.
 */
export function answerOf({ fields = [], rows = [], resultCount }) {
    if (!rows.length) {
        return null;
    }
    const names = fieldNames(fields);
    const solutions = solutionValues(names, rows);
    if (solutions) {
        return solutions.values.length === 1
            ? { field: SOLUTION_FIELD, value: solutions.values[0], rows: solutions.rows }
            : null;
    }
    const visible = names.filter((name) => !name.startsWith('_'));
    if ((resultCount ?? rows.length) !== 1 || visible.length !== 1) {
        return null;
    }
    return { field: visible[0], value: joined(rows[0][names.indexOf(visible[0])]), rows: [0] };
}

/**
 * Why answerOf found no answer: 'none' (no results), 'empty' (a `solution` field without values),
 * 'ambiguous' (a `solution` field with different values; `count` of them) or 'shape' (no
 * `solution` field and not one row of one field). Null when there is an answer.
 */
export function answerProblem(result) {
    if (answerOf(result)) {
        return null;
    }
    const { fields = [], rows = [] } = result;
    if (!rows.length) {
        return { reason: 'none' };
    }
    const solutions = solutionValues(fieldNames(fields), rows);
    if (solutions) {
        return solutions.values.length ? { reason: 'ambiguous', count: solutions.values.length } : { reason: 'empty' };
    }
    return { reason: 'shape' };
}

export const hasExpected = (expected) => expected != null && String(expected).trim() !== '';

// true or false when there's an expected answer to compare with, else null.
export function verdict(expected, answer) {
    if (!hasExpected(expected)) {
        return null;
    }
    return answer != null && String(answer).trim() === String(expected).trim();
}

// Fields worth showing as output: everything but Splunk's internal `_` fields, except `_raw`.
export const outputFields = (fields = []) => fieldNames(fields).filter((name) => name === '_raw' || !name.startsWith('_'));

/**
 * One field of every row as plain text, so a grid built as rows or as a multivalue field shows as a
 * grid. Multivalue values go one per line, with a blank line between rows when there are several.
 */
export function outputText({ fields = [], rows = [] }, field) {
    const index = fieldNames(fields).indexOf(field);
    if (index < 0) {
        return '';
    }
    const values = rows.map((row) => row[index]);
    const multi = values.some((value) => Array.isArray(value) && value.length > 1);
    return values
        .map((value) => (Array.isArray(value) ? value.join('\n') : value ?? ''))
        .join(multi ? '\n\n' : '\n');
}

// Line comments as in Splunk's search bar (Ctrl+/): each line is wrapped in ``` ... ```, and
// toggling unwraps the lines again when every one of them is commented.
const isCommented = (line) => line.startsWith('```') && line.endsWith('```') && line.length >= 6;

export function toggleLineComments(lines) {
    if (lines.every(isCommented)) {
        return lines.map((line) => line.replace(/```/, '').replace(/```(?!.*```)/, ''));
    }
    return lines.map((line) => `\`\`\`${line}\`\`\``);
}
