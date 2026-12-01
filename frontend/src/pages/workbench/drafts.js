// Unsaved solution text kept in the browser's localStorage, so it survives reloads.

export const draftKey = (year, day, part, variant) => `aoc-spl:draft:${year}/${day}/${part}/${variant}`;

// localStorage can be disabled, full or missing (reading the property itself may throw).
function defaultStorage() {
    try {
        return window.localStorage;
    } catch (e) {
        return null;
    }
}

// The stored draft, or null when there's none.
export function readDraft(key, storage = defaultStorage()) {
    try {
        return storage?.getItem(key) ?? null;
    } catch (e) {
        return null;
    }
}

// Stores `text` as the draft, or removes the draft when there's no text or it's the saved text.
export function writeDraft(key, text, saved, storage = defaultStorage()) {
    try {
        if (text == null || text === saved) {
            storage?.removeItem(key);
        } else {
            storage?.setItem(key, text);
        }
    } catch (e) {
        // Quota exceeded or storage disabled: the draft is only kept in memory.
    }
}
