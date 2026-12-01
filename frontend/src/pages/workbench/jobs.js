// Running SPL as search jobs in this app, at most MAX_JOBS at a time.

import { username } from '@splunk/splunk-utils/config';
import { addLeadingSearchCommand, createSearchJob, getData } from '@splunk/splunk-utils/search';
import { createURL } from '@splunk/splunk-utils/url';

export const APP = 'advent-of-code';
const MAX_JOBS = 3;
export const MAX_ROWS = 1000;
const POLL_MS = [200, 300, 500, 500, 1000, 2000];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let running = 0;
const waiting = [];

async function withSlot(onQueued, run) {
    if (running >= MAX_JOBS) {
        onQueued?.();
        while (running >= MAX_JOBS) {
            await new Promise((resolve) => waiting.push(resolve));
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
 */
export function runSearch(spl, { onStart, onQueued } = {}) {
    return withSlot(onQueued, async () => {
        const { sid } = await createSearchJob(
            { search: addLeadingSearchCommand(spl.trim()), exec_mode: 'normal' },
            { app: APP, owner: username }
        );
        onStart?.(sid);
        let content;
        for (let i = 0; ; i += 1) {
            ({ content } = (await getData(sid)).entry[0]);
            if (content.isDone || content.isFailed || content.isZombie) {
                break;
            }
            await sleep(POLL_MS[Math.min(i, POLL_MS.length - 1)]);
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
