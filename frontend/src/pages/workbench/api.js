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
export const deleteToken = () => request('DELETE', 'session');

// Your stars per day of a year: { stars: { "1": 2, ... }, logged_in }.
export const getStars = (year, force) => request('GET', `stars/${year}`, { query: refresh(force) });

// Your stars per year: { stars: { "2024": 27, ... }, logged_in }.
export const getEvents = (force) => request('GET', 'events', { query: refresh(force) });

export const getPuzzle = (year, day, force) => request('GET', `puzzle/${year}/${day}`, { query: refresh(force) });

// A downloaded input never changes, so its info and text are fetched once per page.
const inputs = new Map(); // `${year}-${day}` -> info, once the input exists
const inputTexts = new Map(); // `${year}-${day}` -> promise of the text

export const getInput = async (year, day) => {
    const key = `${year}-${day}`;
    if (inputs.has(key)) {
        return inputs.get(key);
    }
    const info = await request('GET', `input/${year}/${day}`);
    if (info.exists) {
        inputs.set(key, info);
    }
    return info;
};
export const downloadInput = async (year, day) => {
    const info = await request('POST', `input/${year}/${day}`);
    inputs.set(`${year}-${day}`, info);
    return info;
};
export const getInputText = (year, day) => {
    const key = `${year}-${day}`;
    if (!inputTexts.has(key)) {
        // No text means the input wasn't there yet (it's being downloaded): don't keep that.
        const text = request('GET', `input/${year}/${day}`, { query: { content: '1' } }).then((d) => {
            if (d.text == null) {
                throw new Error('The input is not downloaded yet');
            }
            return d.text;
        });
        inputTexts.set(key, text);
        text.catch(() => inputTexts.delete(key));
    }
    return inputTexts.get(key);
};

// Your guesses for the day (kept by the app, so no request to adventofcode.com).
export const getAnswers = (year, day) => request('GET', `answers/${year}/${day}`);
export const submitAnswer = (year, day, part, answer) => request('POST', `answer/${year}/${day}/${part}`, { body: { answer } });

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
export const deleteSolution = (year, day, part, variant) => request('DELETE', solutionPath(year, day, part, variant));
export const renameSolution = (year, day, part, variant, to) =>
    request('POST', `${solutionPath(year, day, part, variant)}/rename`, { body: { to } });
