// State shared by the editor (right column) and the runs (side panel): the solution's text and
// the results of running it.

import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteSolution, getSolution, renameSolution, saveSolution } from './api';
import { draftKey, readDraft, writeDraft } from './drafts';
import { isCancelled, runSearch } from './jobs';
import { answerOf, countInputCalls, inputName, solutionTemplate, swapInput, verdict } from './spl';

const DRAFT_WRITE_DELAY = 500; // ms

/**
 * The SPL of one solution file, with unsaved drafts kept per solution, so switching day, part or
 * variant doesn't lose them, and in localStorage, so reloading the page doesn't either.
 */
export function useSolution({ year, day, part, variant, onSaved, onVariant }) {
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
            (spl) => {
                if (!active) {
                    return;
                }
                // Restored in the same render as the saved text, so the editor never shows the
                // saved text first.
                const base = spl ?? solutionTemplate(year, day);
                const stored = readDraft(draftKey(year, day, part, variant));
                if (stored === base) {
                    writeDraft(draftKey(year, day, part, variant), null); // stale
                } else if (stored !== null) {
                    setDrafts((d) => (key in d ? d : { ...d, [key]: stored }));
                }
                setSaved((s) => ({ ...s, [key]: spl }));
            },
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

    // Drafts are written to localStorage a moment after the last edit, and right away when the
    // page is left or another solution is shown; they're removed as soon as they match the saved
    // text (or the template when there's no file). Nothing is written until the solution has
    // loaded, nor when only switching solutions, which would remove drafts written by other tabs.
    const draft = drafts[key];
    const base = onDisk ?? solutionTemplate(year, day);
    const storageKey = draftKey(year, day, part, variant);
    const pending = useRef(null); // { storageKey, text, base } not written yet
    const timer = useRef(null);
    const shown = useRef(null); // storage key of the loaded solution last seen
    const flush = useCallback(() => {
        clearTimeout(timer.current);
        if (pending.current) {
            const { storageKey: k, text: spl, base: b } = pending.current;
            pending.current = null;
            writeDraft(k, spl, b);
        }
    }, []);

    useEffect(() => {
        if (pending.current?.storageKey !== storageKey) {
            flush();
        }
        if (!loaded || shown.current !== storageKey) {
            shown.current = loaded ? storageKey : null;
            return;
        }
        pending.current = { storageKey, text: draft, base };
        if (draft === undefined || draft === base) {
            flush();
        } else {
            clearTimeout(timer.current);
            timer.current = setTimeout(flush, DRAFT_WRITE_DELAY);
        }
    }, [loaded, storageKey, draft, base, flush]);

    useEffect(() => {
        window.addEventListener('pagehide', flush);
        window.addEventListener('beforeunload', flush);
        return () => {
            window.removeEventListener('pagehide', flush);
            window.removeEventListener('beforeunload', flush);
            flush();
        };
    }, [flush]);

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

    // Deleting or renaming a variant drops (or moves) its draft too, then shows the main solution
    // (or the new name). Pending draft writes are dropped first, so they can't bring the old draft back.
    const forget = useCallback(() => {
        clearTimeout(timer.current);
        if (pending.current?.storageKey === storageKey) {
            pending.current = null;
        }
        setSaved(({ [key]: _, ...rest }) => rest);
        setDrafts(({ [key]: _, ...rest }) => rest);
    }, [key, storageKey]);

    const removeVariant = useCallback(async () => {
        if (onDisk != null) {
            await deleteSolution(year, day, part, variant);
            onSaved?.();
        }
        forget();
        writeDraft(storageKey, null);
        onVariant('');
    }, [onDisk, year, day, part, variant, storageKey, forget, onSaved, onVariant]);

    const renameVariant = useCallback(
        async (to) => {
            if (onDisk != null) {
                await renameSolution(year, day, part, variant, to);
                onSaved?.();
            }
            const toKey = `${year}/${day}/${part}/${to}`;
            forget();
            writeDraft(storageKey, null);
            writeDraft(draftKey(year, day, part, to), draft ?? null, base);
            if (draft !== undefined) {
                setDrafts((d) => ({ ...d, [toKey]: draft }));
            }
            onVariant(to);
        },
        [onDisk, year, day, part, variant, storageKey, draft, base, forget, onSaved, onVariant]
    );

    return {
        key,
        text,
        setText,
        loaded,
        loadError,
        onDisk,
        dirty,
        edited,
        revert,
        save,
        saving,
        saveError,
        removeVariant,
        renameVariant,
    };
}

export const isForPart = (example, part) => example.parts.includes(part);

/**
 * Runs the solution's text against your input and each example for the part. A target is { id, label, file,
 * expected, available, why, example? }; results are kept per solution and target.
 */
export function useRunner({ year, day, part, solution, input, examples, answers }) {
    const { key, text } = solution;
    const [results, setResults] = useState({}); // `${key}|${target id}` -> result
    const controllers = useRef({}); // `${key}|${target id}` -> AbortController of a queued or running job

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
        ...(examples.data || []).filter((example) => isForPart(example, part)).map((example) => ({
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
        controllers.current[resultKey]?.abort();
        const controller = new AbortController();
        controllers.current[resultKey] = controller;
        // A newer run of the same target owns its result.
        const update = (change) => {
            if (controllers.current[resultKey] === controller) {
                setResult(resultKey, change);
            }
        };
        setResult(resultKey, { state: 'queued', text, sid: null, error: null });
        try {
            const job = await runSearch(spl, {
                onStart: (sid) => update({ state: 'running', sid }),
                signal: controller.signal,
            });
            const answer = answerOf(job);
            update({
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
            if (isCancelled(e)) {
                // Splunk deletes a cancelled job, so there's none to link to.
                update({ state: 'cancelled', sid: null });
            } else {
                update({ state: 'error', error: e.message, sid: e.sid || null, ok: false });
            }
        } finally {
            if (controllers.current[resultKey] === controller) {
                delete controllers.current[resultKey];
            }
        }
    };

    const cancel = (target) => controllers.current[`${key}|${target.id}`]?.abort();

    const resultOf = (target) => results[`${key}|${target.id}`];
    // Targets with a queued or running job, which Cancel all stops.
    const busy = targets.filter((t) => ['queued', 'running'].includes(resultOf(t)?.state));
    const cancelAll = () => busy.forEach(cancel);

    const runnable = targets.filter((t) => t.available);
    const runAll = () => runnable.forEach(run);
    // Every example the solution can be swapped onto, with or without an expected answer.
    const exampleTargets = targets.filter((t) => t.id !== 'input' && t.available);
    const runExamples = () => exampleTargets.forEach(run);

    return {
        targets,
        resultOf,
        run,
        cancel,
        busy,
        cancelAll,
        runnable,
        runAll,
        exampleTargets,
        runExamples,
        calls,
        realInput,
    };
}
