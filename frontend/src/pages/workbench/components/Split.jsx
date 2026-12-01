import React, { useRef } from 'react';
import styled from 'styled-components';
import { variables } from '@splunk/themes';

const NARROW = '@media (max-width: 1100px)';
const MIN_SIDE = 280;
const MIN_MAIN = 480;
const STEP = 32;

// The page doesn't scroll: each column scrolls on its own. Narrow screens get one column and one
// scroll, without the handle.
const Grid = styled.div`
    flex: 1;
    min-height: 0;
    min-width: 0;
    display: grid;
    grid-template-columns: clamp(${MIN_SIDE}px, var(--side), calc(100% - ${MIN_MAIN}px)) auto minmax(0, 1fr);
    ${NARROW} {
        grid-template-columns: minmax(0, 1fr);
        grid-auto-rows: max-content; /* rows fit their content instead of sharing the height */
        overflow-y: auto;
    }
`;

// A column holds a ColumnBar and a ColumnScroll (layout.jsx), which pad themselves with these.
const Column = styled.div`
    min-height: 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    --pad-left: ${(p) => (p.$main ? variables.spacingSmall : variables.spacingMedium)};
    --pad-right: ${(p) => (p.$main ? variables.spacingMedium : variables.spacingSmall)};
    ${NARROW} {
        --pad-left: ${variables.spacingMedium};
        --pad-right: ${variables.spacingMedium};
    }
`;

const Handle = styled.div`
    width: ${variables.spacingSmall};
    cursor: col-resize;
    touch-action: none;
    display: flex;
    justify-content: center;
    &::after {
        content: '';
        width: 2px;
        margin: ${variables.spacingMedium} 0;
        border-radius: 1px;
    }
    &:hover::after,
    &:focus-visible::after {
        background: ${variables.accentColor};
    }
    &:focus {
        outline: none;
    }
    ${NARROW} {
        display: none;
    }
`;

/** Two columns side by side; drag the handle between them (or use the arrow keys) to resize. */
export default function Split({ side, main, width, onWidth }) {
    const grid = useRef(null);

    const drag = (e) => {
        const { left, width: total } = grid.current.getBoundingClientRect();
        onWidth(Math.round(Math.min(Math.max(e.clientX - left, MIN_SIDE), total - MIN_MAIN)));
    };
    const keys = (e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            const current = e.currentTarget.previousElementSibling?.offsetWidth ?? MIN_SIDE;
            onWidth(Math.max(MIN_SIDE, current + (e.key === 'ArrowLeft' ? -STEP : STEP)));
        }
    };

    return (
        <Grid ref={grid} style={{ '--side': width ? `${width}px` : '45%' }}>
            <Column>{side}</Column>
            <Handle
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize"
                tabIndex={0}
                onPointerDown={(e) => {
                    e.preventDefault();
                    e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && drag(e)}
                onKeyDown={keys}
            />
            <Column $main>{main}</Column>
        </Grid>
    );
}
