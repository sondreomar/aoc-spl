// @splunk/react-search's autocomplete calls a global jQuery `$` (on Escape and for tooltips). The
// classic navigation loads jQuery, the modern one doesn't, so this covers just those two calls.
if (typeof window !== 'undefined' && !window.$) {
    window.$ = (element) => ({
        one: (type, handler) => element.addEventListener(type, handler, { once: true }),
        focusin: (handler) => element.addEventListener('focusin', handler),
    });
}
