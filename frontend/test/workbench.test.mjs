import assert from 'node:assert/strict';
import { test } from 'node:test';
import { draftKey, readDraft, writeDraft } from '../src/pages/workbench/drafts.js';
import { blockReason, boundsText, formatWait, knownWrong } from '../src/pages/workbench/guesses.js';
import { dayToOpen, daysInYear, isUnlocked, latestDay, latestYear, partToOpen, partsOn, years } from '../src/pages/workbench/dates.js';
import { locationSearch, parseLocation } from '../src/pages/workbench/location.js';
import { answerOf, answerProblem, countInputCalls, inputName, outputText, swapInput, toggleLineComments, verdict } from '../src/pages/workbench/spl.js';

const at = (iso) => Date.parse(iso);

test('days unlock at midnight UTC-5', () => {
    assert.equal(isUnlocked(2025, 3, at('2025-12-03T04:59:59Z')), false);
    assert.equal(isUnlocked(2025, 3, at('2025-12-03T05:00:00Z')), true);
});

test('latest year and day', () => {
    assert.equal(latestYear(at('2026-12-01T04:00:00Z')), 2025);
    assert.equal(latestYear(at('2026-12-01T05:00:00Z')), 2026);
    assert.equal(latestDay(2026, at('2026-12-03T06:00:00Z')), 3);
    assert.equal(latestDay(2024, at('2026-12-03T06:00:00Z')), 25);
    assert.equal(latestDay(2025, at('2026-01-01T00:00:00Z')), 12);
    assert.deepEqual(years(at('2016-12-01T05:00:00Z')), [2016, 2015]);
    assert.equal(daysInYear(2024), 25);
});

test('picking a year opens today, else the first half-solved, unsolved or newest day', () => {
    const now = at('2026-12-03T06:00:00Z');
    assert.equal(dayToOpen(2026, { 1: 2, 2: 1 }, now), 3);
    assert.equal(dayToOpen(2026, {}, at('2026-12-26T06:00:00Z')), 1);
    assert.equal(dayToOpen(2024, { 1: 2, 2: 2, 3: 0, 5: 1 }, now), 5);
    assert.equal(dayToOpen(2024, { 1: 2, 2: 2 }, now), 3);
    const allSolved = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [i + 1, 2]));
    assert.equal(dayToOpen(2024, allSolved, now), 25);
    assert.equal(dayToOpen(2024, null, now), 25);
});

test('a day opens on its first unsolved part, or part two when solved', () => {
    assert.deepEqual([0, 1, 2, undefined].map((stars) => partToOpen(stars)), [1, 2, 2, 1]);
});

test('the last day of a year only has part one', () => {
    assert.deepEqual([[2024, 24], [2024, 25], [2025, 11], [2025, 12]].map(([y, d]) => partsOn(y, d)), [2, 1, 2, 1]);
    assert.deepEqual([0, 1, 2].map((stars) => partToOpen(stars, 1)), [1, 1, 1]);
    assert.equal(parseLocation('?year=2024&day=25&part=2', at('2026-12-03T06:00:00Z')).depth, 2);
});

test('swaps the current day in every inputaoc call, keeping options', () => {
    const spl = [
        '| inputaoc strip_whitespace=false 2025-06.txt',
        '| append [ | inputaoc 2025-06.txt | eval x=1 ]',
        '| append [ | inputaoc 2025-05.txt ]',
        '| eval note="2025-06.txt"',
    ].join('\n');
    const { spl: swapped, count } = swapInput(spl, 2025, 6, inputName(2025, 6, 2));
    assert.equal(count, 2);
    assert.equal(
        swapped,
        [
            '| inputaoc strip_whitespace=false 2025-06-example-2.txt',
            '| append [ | inputaoc 2025-06-example-2.txt | eval x=1 ]',
            '| append [ | inputaoc 2025-05.txt ]',
            '| eval note="2025-06.txt"',
        ].join('\n')
    );
});

test('swaps quoted file names and leaves look-alikes alone', () => {
    assert.equal(swapInput('| inputaoc "2025-06.txt"', 2025, 6, 'x.txt').spl, '| inputaoc "x.txt"');
    assert.equal(countInputCalls('| inputaoc 2025-06.txt.bak', 2025, 6), 0);
    assert.equal(countInputCalls('| inputaoc 2025-06xtxt', 2025, 6), 0);
    assert.equal(countInputCalls('| makeresults', 2025, 6), 0);
});

test('answer is the solution field, else the only value of one row of one field', () => {
    assert.deepEqual(answerOf({ fields: ['_raw', 'count', 'solution'], rows: [['x', '3', '42']] }), {
        field: 'solution',
        value: '42',
        rows: [0],
    });
    assert.deepEqual(answerOf({ fields: [{ name: 'sum(x)' }], rows: [['7']] }), {
        field: 'sum(x)',
        value: '7',
        rows: [0],
    });
    assert.equal(answerOf({ fields: ['x'], rows: [[['a', 'b']]] }).value, 'a b');
    assert.equal(answerOf({ fields: ['x'], rows: [] }), null);
    assert.equal(answerOf({ fields: ['_raw'], rows: [['x']] }).value, 'x');
    assert.equal(answerOf({ fields: ['_time', 'sum(x)'], rows: [['1', '7']] }), null);
    assert.equal(answerOf({ fields: ['x', 'y'], rows: [['1', '2']] }), null);
    assert.equal(answerOf({ fields: ['x'], rows: [['1'], ['2']] }), null);
    assert.equal(answerOf({ fields: ['x'], rows: [['1']], resultCount: 1200 }), null);
});

test('several rows with solution: one value is the answer, different ones are ambiguous', () => {
    const only = { fields: ['x', 'solution'], rows: [['1', null], ['2', ''], ['3', '6']] };
    assert.deepEqual(answerOf(only), { field: 'solution', value: '6', rows: [2] });
    const same = { fields: ['x', 'solution'], rows: [['1', '6'], ['2', '6 ']] };
    assert.deepEqual(answerOf(same), { field: 'solution', value: '6', rows: [0, 1] });
    const different = { fields: ['x', 'solution'], rows: [['1', '6'], ['2', '7'], ['3', '8']] };
    assert.equal(answerOf(different), null);
    assert.deepEqual(answerProblem(different), { reason: 'ambiguous', count: 3 });
    assert.deepEqual(answerProblem({ fields: ['solution'], rows: [[null], ['']] }), { reason: 'empty' });
    assert.deepEqual(answerProblem({ fields: ['x', 'y'], rows: [['1', '2']] }), { reason: 'shape' });
    assert.deepEqual(answerProblem({ fields: ['x'], rows: [] }), { reason: 'none' });
    assert.equal(answerProblem(same), null);
});
test('verdict compares trimmed strings, and is null without an expected answer', () => {
    assert.equal(verdict('42', ' 42 '), true);
    assert.equal(verdict(42, '42'), true);
    assert.equal(verdict('42', '43'), false);
    assert.equal(verdict('42', null), false);
    assert.equal(verdict(null, '42'), null);
    assert.equal(verdict(' ', '42'), null);
});

test('output text shows grids as rows or as multivalue lines', () => {
    const rows = { fields: ['_time', 'line'], rows: [['1', '#..'], ['2', '.^.']] };
    assert.equal(outputText(rows, 'line'), '#..\n.^.');
    const multi = { fields: [{ name: 'grid' }], rows: [[['#..', '.^.']], [['..#', 'X..']]] };
    assert.equal(outputText(multi, 'grid'), '#..\n.^.\n\n..#\nX..');
    assert.equal(outputText({ fields: ['x'], rows: [[null], ['a']] }, 'x'), '\na');
    assert.equal(outputText(rows, 'missing'), '');
});

test('comments lines like the search bar, and uncomments them when all are commented', () => {
    assert.deepEqual(toggleLineComments(['| eval x=1', '| stats c']), ['```| eval x=1```', '```| stats c```']);
    assert.deepEqual(toggleLineComments(['```| eval x=1```', '```| stats c```']), ['| eval x=1', '| stats c']);
    assert.deepEqual(toggleLineComments(['```| eval x=1```', '| stats c']), ['``````| eval x=1``````', '```| stats c```']);
    assert.deepEqual(toggleLineComments(['``` note ``` | eval x=1 ```']), [' note ``` | eval x=1 ']);
});

test('drafts are stored per solution and removed when they match the saved text', () => {
    const items = new Map();
    const storage = {
        getItem: (k) => (items.has(k) ? items.get(k) : null),
        setItem: (k, v) => items.set(k, v),
        removeItem: (k) => items.delete(k),
    };
    const key = draftKey(2025, 6, 2, 'fast');
    assert.equal(key, 'aoc-spl:draft:2025/6/2/fast');
    assert.notEqual(draftKey(2025, 6, 2, ''), key);
    writeDraft(key, '| makeresults', '| inputaoc 2025-06.txt\n', storage);
    assert.equal(readDraft(key, storage), '| makeresults');
    writeDraft(key, '| inputaoc 2025-06.txt\n', '| inputaoc 2025-06.txt\n', storage);
    assert.equal(readDraft(key, storage), null);
    writeDraft(key, 'x', 'y', storage);
    writeDraft(key, undefined, 'y', storage);
    assert.equal(readDraft(key, storage), null);
});

test('draft storage errors are ignored', () => {
    const broken = {
        getItem: () => {
            throw new Error('disabled');
        },
        setItem: () => {
            throw new Error('quota');
        },
    };
    assert.equal(readDraft('k', broken), null);
    assert.doesNotThrow(() => writeDraft('k', 'x', 'y', broken));
    assert.equal(readDraft('k', null), null);
});

test('guesses rule out answers before they are submitted', () => {
    const log = {
        guesses: [
            { part: 1, answer: '600', outcome: 'wrong', hint: 'high' },
            { part: 1, answer: 'abc', outcome: 'wrong', hint: null },
        ],
        parts: { 1: { low: '400', high: '600' }, 2: { low: null, high: null } },
        wait_until: '2025-12-10T12:01:00+00:00',
    };
    assert.equal(knownWrong('600', 1, log), 'already guessed: wrong (too high)');
    assert.equal(knownWrong(' abc ', 1, log), 'already guessed: wrong');
    assert.equal(knownWrong('xyz', 1, log), 'not a number (there were too high/low replies)');
    assert.equal(knownWrong('400', 1, log), 'too low (400 was too low)');
    assert.equal(knownWrong('99999999999999999999', 1, log), 'too high (600 was too high)');
    assert.equal(knownWrong('500', 1, log), null);
    assert.equal(knownWrong('600', 2, log), null);
    assert.equal(blockReason('500', 1, log, at('2025-12-10T12:00:18Z')), 'Wait 0:42');
    assert.equal(blockReason('500', 1, log, at('2025-12-10T12:01:00Z')), null);
    assert.equal(blockReason(' ', 1, log), 'No answer');
    assert.equal(boundsText(log.parts[1]), 'between 400 and 600');
    assert.equal(boundsText({ low: '400', high: null }), 'above 400');
    assert.equal(boundsText({}), null);
    assert.equal(formatWait(61001), '1:02');
});

test('the URL keeps picks down the path year > day > part, and drops parts without their day', () => {
    const now = at('2026-12-03T06:00:00Z');
    const parse = (search) => parseLocation(search, now);
    assert.deepEqual(parse(''), { year: 2026, day: null, part: null, variant: '', depth: 0 });
    assert.equal(parse('?year=2024').depth, 1);
    assert.deepEqual(parse('?year=2024&part=2'), { year: 2024, day: null, part: null, variant: '', depth: 1 });
    assert.deepEqual(parse('?day=2'), { year: 2026, day: 2, part: null, variant: '', depth: 2 });
    assert.equal(parse('?year=2026&day=4').depth, 1); // day 4 isn't unlocked yet
    assert.deepEqual(parse('?year=2024&day=5&part=1'), { year: 2024, day: 5, part: 1, variant: '', depth: 3 });
    assert.deepEqual(parse('?year=2024&day=5&variant=alt'), { year: 2024, day: 5, part: 1, variant: 'alt', depth: 3 });
    assert.equal(parse('?year=2024&day=5&variant=Bad').depth, 2);

    const loc = { year: 2024, day: 5, part: 2, variant: 'alt', depth: 3 };
    assert.equal(locationSearch('?x=1&part=1', loc), '?x=1&year=2024&day=5&part=2&variant=alt');
    assert.equal(locationSearch('?year=2024&day=5&part=2', { ...loc, depth: 2 }), '?year=2024&day=5');
    assert.equal(locationSearch('?year=2024', { ...loc, depth: 0 }), '');
});
