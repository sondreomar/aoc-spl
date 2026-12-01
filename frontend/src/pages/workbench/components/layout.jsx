import React from 'react';
import styled from 'styled-components';
import Heading from '@splunk/react-ui/Heading';
import { variables } from '@splunk/themes';
import { AOC, MONO } from '../aoc';

export const Panel = styled.section`
    background: ${AOC.panel};
    border: 1px solid ${AOC.border};
    border-radius: 4px;
    padding: ${variables.spacingMedium};
    margin-bottom: ${variables.spacingMedium};
    min-width: 0;
`;

export const Toolbar = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: ${variables.spacingSmall};
`;

const HeaderRow = styled(Toolbar)`
    justify-content: space-between;
    margin-bottom: ${variables.spacingSmall};
`;

export function PanelHeader({ title, children }) {
    return (
        <HeaderRow>
            <Heading level={3} style={{ margin: 0 }}>
                {title}
            </Heading>
            {children}
        </HeaderRow>
    );
}

export const Mono = styled.code`
    font-family: ${MONO};
`;

export const Muted = styled.span`
    color: ${variables.contentColorMuted};
`;

export const ErrorText = styled.pre`
    margin: 0;
    white-space: pre-wrap;
    color: ${variables.contentColorNegative};
    font-family: ${MONO};
    font-size: 12px;
`;

// A column (see Split) is a bar on top, with tabs and actions, and the content below it, which
// scrolls on its own. Split sets the horizontal padding, so the scrollbar sits at the column's edge.
const NARROW = '@media (max-width: 1100px)';

export const ColumnBar = styled.div`
    flex: none;
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: ${variables.spacingSmall};
    padding: ${variables.spacingMedium} var(--pad-right) 0 var(--pad-left);
    border-bottom: 1px solid ${AOC.border};
`;

// Buttons in a ColumnBar: tabs sit on its bottom border, buttons keep some space above it. They
// stay on the right, also when they wrap.
export const BarActions = styled(Toolbar)`
    margin-left: auto;
    flex-wrap: wrap;
    justify-content: flex-end;
    padding-bottom: ${variables.spacingSmall};
`;

export const ColumnScroll = styled.div`
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: ${variables.spacingMedium} var(--pad-right) ${variables.spacingMedium} var(--pad-left);
    ${NARROW} {
        overflow: visible;
    }
`;

const Gold = styled.span`
    color: ${AOC.gold};
    text-shadow: 0 0 5px ${AOC.gold};
    letter-spacing: 1px;
`;

// Gold stars, as on adventofcode.com: one per solved part.
export function Stars({ n }) {
    return n ? <Gold aria-label={n === 1 ? '1 star' : `${n} stars`}>{'*'.repeat(n)}</Gold> : null;
}

const Bracketed = styled.button`
    padding: 0 2px;
    border: none;
    background: none;
    font-family: ${MONO};
    font-size: inherit;
    color: ${AOC.link};
    font-weight: 300;
    cursor: pointer;
    white-space: nowrap;
    &:hover:not(:disabled),
    &:focus-visible {
        color: ${AOC.linkHover};
        outline: none;
    }
    &:disabled {
        opacity: 0.4;
        cursor: default;
    }
    ${(p) =>
        p.$primary &&
        `
        color: ${AOC.green};
        text-shadow: 0 0 2px ${AOC.green}, 0 0 5px ${AOC.green};
        &:hover:not(:disabled), &:focus-visible { color: ${AOC.linkHover}; text-shadow: 0 0 5px ${AOC.linkHover}; }
    `}
    ${(p) =>
        p.$danger &&
        `
        color: ${AOC.red};
        &:hover:not(:disabled), &:focus-visible { color: ${AOC.redHover}; }
    `}
    ${(p) =>
        p.$quiet &&
        `
        &, &:disabled { color: ${AOC.text}; opacity: 0.5; }
    `}
    ${(p) =>
        p.$solid &&
        `
        padding: 2px 6px;
        background: ${AOC.code};
    `}
`;

/**
 * An action as on adventofcode.com: green text in brackets, like its [Calendar] links.
 * `primary` glows (the main action), `danger` is red, `quiet` is grey, `solid` gets a background (to sit on top of text).
 * Forwards its ref, so it can be a Dropdown toggle.
 */
export const TextButton = React.forwardRef(({ label, primary, danger, quiet, solid, isMenu, ...props }, ref) => (
    <Bracketed type="button" ref={ref} $primary={primary} $danger={danger} $quiet={quiet} $solid={solid} {...props}>
        [{label}
        {isMenu && ' ▾'}]
    </Bracketed>
));
TextButton.displayName = 'TextButton';
