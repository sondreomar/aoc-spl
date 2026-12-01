// State shared by the editor (right column) and the runs (side panel): the solution's text and
// the results of running it.

import { useCallback, useEffect, useState } from 'react';
import { getSolution, saveSolution } from './api';
import { runSearch } from './jobs';
import { answerOf, countInputCalls, hasExpected, inputName, solutionTemplate, swapInput, verdict } from './spl';

/**
 * The SPL of one solution file, with unsaved drafts kept per solution while the page is open, so
 * switching day, part or variant doesn't lose them.
 */
export function useSolution({ year, day, part, variant, onSaved }) {
    const key = `${year}/${day}/${part}/${variant}`;
    const [saved, setSaved] = useState({}); // key -> SPL on disk, or null when there's no file
    const [drafts, setDrafts] = useState({}); // key -> unsaved SPL
    const [loadError, setLoadError] = useState(null);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState(null);

    useEffect(() => {
        if (key in saved) {
            return undefined;
        }
        let active = true;
        setLoadError(null);
        getSolution(year, day, part, variant).then(
            (spl) => active && setSaved((s) => ({ ...s, [key]: spl })),
            (e) => active && setLoadError(e.message)
        );
        return () => {
            active = false;
        };
    }, [key, saved, year, day, part, variant]);

    const loaded = key in saved;
    const onDisk = saved[key];
    const text = drafts[key] ?? onDisk ?? solutionTemplate(year, day);
    const dirty = loaded && (onDisk === null || (drafts[key] !== undefined && drafts[key] !== onDisk));
    const edited = drafts[key] !== undefined && onDisk != null && drafts[key] !== onDisk;
    const anyDirty = Object.entries(drafts).some(([k, spl]) => spl !== saved[k]);

    useEffect(() => {
        if (!anyDirty) {
            return undefined;
        }
        const warn = (e) => {
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [anyDirty]);

    const setText = useCallback((spl) => setDrafts((d) => ({ ...d, [key]: spl })), [key]);
    const revert = useCallback(() => setDrafts(({ [key]: _, ...rest }) => rest), [key]);

    const save = useCallback(async () => {
        if (!loaded || saving) {
            return;
        }
        setSaving(true);
        setSaveError(null);
        try {
            await saveSolution(year, day, part, variant, text);
            setSaved((s) => ({ ...s, [key]: text.endsWith('\n') ? text : `${text}\n` }));
            setDrafts(({ [key]: _, ...rest }) => rest);
            onSaved?.();
        } catch (e) {
            setSaveError(e.message);
        } finally {
            setSaving(false);
        }
    }, [loaded, saving, year, day, part, variant, text, key, onSaved]);

    return { key, text, setText, loaded, loadError, onDisk, dirty, edited, revert, save, saving, saveError };
}

/**
 * Runs the solution's text against your input and each example. A target is { id, label, file,
 * expected, available, why, example? }; results are kept per solution and target.
 */
export function useRunner({ year, day, part, solution, input, examples, answers }) {
    const { key, text } = solution;
    const [results, setResults] = useState({}); // `${key}|${target id}` -> result

    const calls = countInputCalls(text, year, day);
    const realInput = inputName(year, day);
    const targets = [
        {
            id: 'input',
            label: 'Your input',
            file: realInput,
            expected: answers[part - 1],
            available: !!input.data?.exists,
            why: 'Fetch the input first',
        },
        ...(examples.data || []).map((example) => ({
            id: `example-${example.n}`,
            label: `Example ${example.n}`,
            file: inputName(year, day, example.n),
            expected: example[`part${part}`],
            available: calls > 0,
            why: `No inputaoc ${realInput} to swap`,
            example,
        })),
    ];

    const setResult = useCallback(
        (resultKey, update) => setResults((r) => ({ ...r, [resultKey]: { ...r[resultKey], ...update } })),
        []
    );

    const run = async (target) => {
        const resultKey = `${key}|${target.id}`;
        const spl = target.id === 'input' ? text : swapInput(text, year, day, target.file).spl;
        setResult(resultKey, { state: 'queued', text, sid: null, error: null });
        try {
            const job = await runSearch(spl, {
                onStart: (sid) => setResult(resultKey, { state: 'running', sid }),
            });
            const answer = answerOf(job);
            setResult(resultKey, {
                state: 'done',
                sid: job.sid,
                answer,
                fields: job.fields,
                rows: job.rows,
                resultCount: job.resultCount,
                runDuration: job.runDuration,
                ok: answer ? verdict(target.expected, answer.value) : null, // no answer, nothing to compare
            });
        } catch (e) {
            setResult(resultKey, { state: 'error', error: e.message, sid: e.sid || null, ok: false });
        }
    };

    const runnable = targets.filter((t) => t.available && (t.id === 'input' || hasExpected(t.expected)));
    const runAll = () => runnable.forEach(run);
    // Every example the solution can be swapped onto, with or without an expected answer.
    const exampleTargets = targets.filter((t) => t.id !== 'input' && t.available);
    const runExamples = () => exampleTargets.forEach(run);

    const resultOf = (target) => results[`${key}|${target.id}`];

    return { targets, resultOf, run, runnable, runAll, exampleTargets, runExamples, calls, realInput };
}
