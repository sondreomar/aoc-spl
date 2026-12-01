import assert from 'node:assert/strict';
import { test } from 'node:test';
import { daysInYear, isUnlocked, latestDay, latestYear, years } from '../src/pages/workbench/dates.js';
import { answerOf, countInputCalls, inputName, swapInput, verdict } from '../src/pages/workbench/spl.js';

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

test('answer is the answer field, else the first visible field', () => {
    assert.deepEqual(answerOf({ fields: ['_raw', 'count', 'answer'], rows: [['x', '3', '42']] }), {
        field: 'answer',
        value: '42',
    });
    assert.deepEqual(answerOf({ fields: [{ name: '_time' }, { name: 'sum(x)' }], rows: [['1', '7']] }), {
        field: 'sum(x)',
        value: '7',
    });
    assert.deepEqual(answerOf({ fields: ['x'], rows: [[['a', 'b']]] }), { field: 'x', value: 'a b' });
    assert.equal(answerOf({ fields: ['x'], rows: [] }), null);
    assert.equal(answerOf({ fields: ['_raw'], rows: [['x']] }), null);
});

test('verdict compares trimmed strings, and is null without an expected answer', () => {
    assert.equal(verdict('42', ' 42 '), true);
    assert.equal(verdict(42, '42'), true);
    assert.equal(verdict('42', '43'), false);
    assert.equal(verdict('42', null), false);
    assert.equal(verdict(null, '42'), null);
    assert.equal(verdict(' ', '42'), null);
});
