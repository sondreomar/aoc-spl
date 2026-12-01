// Calls to the app's REST handler (app/bin/aoc_rest.py) through Splunk Web.

import { getDefaultFetchInit } from '@splunk/splunk-utils/fetch';
import { createRESTURL } from '@splunk/splunk-utils/url';

export class ApiError extends Error {
    constructor(status, code, message) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

async function request(method, path, { body, query } = {}) {
    const qs = query ? `?${new URLSearchParams(query)}` : '';
    const init = getDefaultFetchInit();
    let response;
    try {
        response = await fetch(`${createRESTURL(`aoc/${path}`)}${qs}`, {
            ...init,
            method,
            headers: { ...init.headers, 'Content-Type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
    } catch (e) {
        throw new ApiError(0, 'network', `Can't reach Splunk: ${e.message}`);
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) {
        // Splunk's own errors (e.g. an expired login) come as { messages: [{ text }] }.
        const message = data?.message || data?.messages?.[0]?.text || `HTTP ${response.status}`;
        throw new ApiError(response.status, data?.error || 'http', message);
    }
    return data;
}

const refresh = (yes) => (yes ? { refresh: '1' } : undefined);
const solutionPath = (year, day, part, variant) =>
    `solution/${year}/${day}/${part}${variant ? `/${variant}` : ''}`;

export const getSession = (force) => request('GET', 'session', { query: refresh(force) });
export const saveToken = (token) => request('PUT', 'session', { body: { token } });

export const getPuzzle = (year, day, force) => request('GET', `puzzle/${year}/${day}`, { query: refresh(force) });

export const getInput = (year, day) => request('GET', `input/${year}/${day}`);
export const downloadInput = (year, day) => request('POST', `input/${year}/${day}`);

export const getExamples = (year, day) => request('GET', `examples/${year}/${day}`).then((d) => d.examples);
export const createExample = (year, day, example) => request('POST', `examples/${year}/${day}`, { body: example });
export const saveExample = (year, day, n, example) => request('PUT', `examples/${year}/${day}/${n}`, { body: example });
export const deleteExample = (year, day, n) => request('DELETE', `examples/${year}/${day}/${n}`);

export const getSolutions = (year) => request('GET', `solutions/${year}`).then((d) => d.solutions);

// The solution's SPL, or null when there's no file yet.
export const getSolution = (year, day, part, variant) =>
    request('GET', solutionPath(year, day, part, variant)).then(
        (d) => d.spl,
        (e) => {
            if (e.status === 404) {
                return null;
            }
            throw e;
        }
    );
export const saveSolution = (year, day, part, variant, spl) =>
    request('PUT', solutionPath(year, day, part, variant), { body: { spl } });
