// The look of adventofcode.com: its colours (from its style.css) and Source Code Pro, bundled.

import { createGlobalStyle } from 'styled-components';
import light from '@fontsource/source-code-pro/files/source-code-pro-latin-300-normal.woff2';
import regular from '@fontsource/source-code-pro/files/source-code-pro-latin-400-normal.woff2';
import bold from '@fontsource/source-code-pro/files/source-code-pro-latin-700-normal.woff2';

export const AOC = {
    background: '#0f0f23',
    panel: '#13132b',
    code: '#10101a',
    border: '#333340',
    text: '#cccccc',
    white: '#ffffff',
    link: '#009900',
    linkHover: '#99ff99',
    green: '#00cc00',
    gold: '#ffff66',
    red: '#e05050',
    redHover: '#ff8080',
};

export const MONO = '"Source Code Pro", Menlo, Consolas, monospace';

export const glow = (color) => `0 0 5px ${color}`;

export const AocFonts = createGlobalStyle`
    @font-face {
        font-family: 'Source Code Pro';
        font-weight: 300;
        src: url(${light}) format('woff2');
    }
    @font-face {
        font-family: 'Source Code Pro';
        font-weight: 400;
        src: url(${regular}) format('woff2');
    }
    @font-face {
        font-family: 'Source Code Pro';
        font-weight: 700;
        src: url(${bold}) format('woff2');
    }
`;
