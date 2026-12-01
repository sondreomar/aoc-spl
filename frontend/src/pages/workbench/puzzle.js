// Puzzle HTML from adventofcode.com, made safe to render.

import DOMPurify from 'dompurify';

const ALLOWED_TAGS = ['h2', 'p', 'em', 'code', 'pre', 'a', 'span', 'ul', 'ol', 'li', 'b', 'i', 'strong', 'br', 's', 'sup', 'sub'];
// `title` holds the hover-text jokes; `class` marks quiet asides and stars (styled like the site).
const ALLOWED_ATTR = ['href', 'title', 'class'];

/**
 * Sanitizes one puzzle article. Links are made absolute (they're relative to the puzzle page on
 * adventofcode.com) and open in a new tab. Returns { html }.
 */
export function cleanArticle(html, pageURL) {
    const fragment = DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR, RETURN_DOM_FRAGMENT: true });
    fragment.querySelectorAll('a[href]').forEach((a) => {
        const url = new URL(a.getAttribute('href'), pageURL);
        if (url.protocol === 'https:' || url.protocol === 'http:') {
            a.setAttribute('href', url.href);
            a.setAttribute('target', '_blank');
            a.setAttribute('rel', 'noopener noreferrer');
        } else {
            a.removeAttribute('href');
        }
    });
    const container = document.createElement('div');
    container.appendChild(fragment);
    return { html: container.innerHTML };
}
