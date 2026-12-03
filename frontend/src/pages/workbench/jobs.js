// Running SPL as search jobs in this app, at most MAX_JOBS at a time.

import { username } from '@splunk/splunk-utils/config';
import { addLeadingSearchCommand, createSearchJob, getData, postAction } from '@splunk/splunk-utils/search';
import { createURL } from '@splunk/splunk-utils/url';

export const APP = 'advent-of-code';
const MAX_JOBS = 3;
export const MAX_ROWS = 1000;
const POLL_MS = [200, 300, 500, 500, 1000, 2000];

/** The error a run rejects with when its signal aborts it. */
export const isCancelled = (error) => error?.name === 'AbortError';

const cancelled = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' });

// Waits `ms`, or rejects as soon as `signal` aborts.
const sleep = (ms, signal) =>
    new Promise((resolve, reject) => {
        if (signal?.aborted) {
            reject(cancelled());
            return;
        }
        const done = () => {
            clearTimeout(timer);
            signal?.removeEventListener('abort', abort);
        };
        const abort = () => {
            done();
            reject(cancelled());
        };
        const timer = setTimeout(() => {
            done();
            resolve();
        }, ms);
        signal?.addEventListener('abort', abort);
    });

let running = 0;
const waiting = [];

// Waits for a free slot; an aborted wait leaves the queue.
const nextSlot = (signal) =>
    new Promise((resolve, reject) => {
        const wake = () => {
            signal?.removeEventListener('abort', abort);
            resolve();
        };
        const abort = () => {
            waiting.splice(waiting.indexOf(wake), 1);
            reject(cancelled());
        };
        waiting.push(wake);
        signal?.addEventListener('abort', abort, { once: true });
    });

async function withSlot(onQueued, signal, run) {
    if (signal?.aborted) {
        throw cancelled();
    }
    if (running >= MAX_JOBS) {
        onQueued?.();
        while (running >= MAX_JOBS) {
            await nextSlot(signal);
        }
    }
    running += 1;
    try {
        return await run();
    } finally {
        running -= 1;
        waiting.shift()?.();
    }
}

// Splunk often repeats a message (once per search peer or phase), so each is listed once.
const errors = (content) => [
    ...new Set((content.messages || []).filter((m) => m.type === 'FATAL' || m.type === 'ERROR').map((m) => m.text)),
];

export const jobURL = (sid) => createURL(`/app/${APP}/search`, { sid });

/**
 * Runs `spl` and resolves with { sid, fields, rows, resultCount, runDuration }, rows holding up to
 * MAX_ROWS results (output_mode=json_rows). Rejects with the job's error messages if it fails.
 * `onStart(sid)` is called once the job is dispatched; `onQueued()` when it waits for a slot.
 * Aborting `signal` takes the run out of the queue or cancels its job (Splunk then deletes it),
 * and rejects with an AbortError (see isCancelled).
 */
export function runSearch(spl, { onStart, onQueued, signal } = {}) {
    return withSlot(onQueued, signal, async () => {
        const { sid } = await createSearchJob(
            { search: addLeadingSearchCommand(spl.trim()), exec_mode: 'normal' },
            { app: APP, owner: username }
        );
        onStart?.(sid);
        let content;
        try {
            for (let i = 0; ; i += 1) {
                if (signal?.aborted) {
                    throw cancelled();
                }
                ({ content } = (await getData(sid)).entry[0]);
                if (content.isDone || content.isFailed || content.isZombie) {
                    break;
                }
                await sleep(POLL_MS[Math.min(i, POLL_MS.length - 1)], signal);
            }
        } catch (e) {
            if (isCancelled(e)) {
                // The run is over either way; a job that finished meanwhile can't be cancelled.
                await postAction(sid, { action: 'cancel' }).catch(() => {});
            }
            throw e;
        }
        const failed = errors(content);
        if (content.isFailed || content.isZombie || failed.length) {
            const error = new Error(failed.join('\n') || 'The search failed.');
            error.sid = sid;
            throw error;
        }
        const results = (await getData(sid, 'results', { output_mode: 'json_rows', count: MAX_ROWS })) || {};
        return {
            sid,
            fields: results.fields || [],
            rows: results.rows || [],
            resultCount: Number(content.resultCount),
            runDuration: Number(content.runDuration),
        };
    });
}
