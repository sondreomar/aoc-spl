import { useCallback, useEffect, useRef, useState } from 'react';

// State mirrored in the page URL so a view can be linked or bookmarked; defaults are left out.
export function useUrlState(key, initial, isValid = () => true) {
    const [value, setValue] = useState(() => {
        const fromUrl = new URLSearchParams(window.location.search).get(key);
        return fromUrl !== null && isValid(fromUrl) ? fromUrl : initial;
    });

    useEffect(() => {
        const url = new URL(window.location.href);
        if (value === initial) {
            url.searchParams.delete(key);
        } else {
            url.searchParams.set(key, value);
        }
        window.history.replaceState(window.history.state, '', url);
    }, [key, value, initial]);

    return [value, setValue];
}

/**
 * Loads `load()` whenever `deps` change. Returns { data, error, loading, reload, setData }; a
 * result that arrives after the deps changed again is dropped.
 */
export function useLoad(load, deps) {
    const [state, setState] = useState({ data: undefined, error: null, loading: true });
    const generation = useRef(0);

    const reload = useCallback((...args) => {
        generation.current += 1;
        const mine = generation.current;
        setState((s) => ({ ...s, error: null, loading: true }));
        return load(...args).then(
            (data) => mine === generation.current && setState({ data, error: null, loading: false }),
            (error) => mine === generation.current && setState({ data: undefined, error, loading: false })
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, deps);

    useEffect(() => {
        reload();
    }, [reload]);

    const setData = useCallback((update) => {
        setState((s) => ({ ...s, data: typeof update === 'function' ? update(s.data) : update }));
    }, []);

    return { ...state, reload, setData };
}

// State kept in localStorage, for layout preferences that should survive a reload.
export function useStoredState(key, initial) {
    const [value, setValue] = useState(() => {
        try {
            const stored = window.localStorage.getItem(key);
            return stored === null ? initial : JSON.parse(stored);
        } catch (e) {
            return initial;
        }
    });
    useEffect(() => {
        try {
            window.localStorage.setItem(key, JSON.stringify(value));
        } catch (e) {
            // Storage can be full or disabled; the preference then lasts until the page is closed.
        }
    }, [key, value]);
    return [value, setValue];
}
