import React from 'react';
import styled from 'styled-components';
import { variables } from '@splunk/themes';
import { useStoredState } from '../hooks';
import { Panel, Toolbar } from './layout';

// The header row: everything aligns to the top and the title row is as tall as a button, so the
// title stays put whatever the other controls are.
const Header = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: ${variables.spacingSmall};
    margin-bottom: ${(p) => (p.$open ? variables.spacingSmall : 0)};
    cursor: pointer;
`;

const Left = styled(Toolbar)`
    flex: 1;
    min-width: 0;
    min-height: 32px;
`;

const Title = styled.button`
    display: inline-flex;
    align-items: center;
    gap: ${variables.spacingXSmall};
    padding: 0;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
    text-align: left;
    ${Header}:hover & strong {
        color: ${variables.contentColorActive};
    }
`;

// Clicks on these in the header do their own thing instead of folding the card.
// (Menus open in a portal, but React still bubbles their clicks through the header.)
const CONTROLS = 'a, input, textarea, select, label, button, [role="combobox"], [role="radio"], [role="menu"], [role="menuitem"]';

const Small = styled.span`
    color: ${variables.contentColorMuted};
    font-size: ${variables.fontSizeSmall};
`;

/**
 * A card that folds to its header: click anywhere on the header but its controls. Folded, `info` shows next to the title; `actions` show
 * only while open, `always` (e.g. Run) both ways. The folded state is kept in the browser per `id`.
 */
export default function FoldCard({ id, title, subtitle, info, actions, always, children, ...rest }) {
    const [folded, setFolded] = useStoredState(`aoc-workbench-folded-${id}`, false);
    return (
        <Panel {...rest}>
            <Header
                $open={!folded}
                onClick={(e) => {
                    const control = e.target.closest(CONTROLS);
                    if (!control || control.dataset.foldTitle !== undefined) {
                        setFolded(!folded);
                    }
                }}
            >
                <Left>
                    <Title type="button" aria-expanded={!folded} data-fold-title>
                        <strong>{title}</strong> {subtitle && <Small>{subtitle}</Small>}
                    </Title>
                    {folded && info}
                </Left>
                {(always || (!folded && actions)) && (
                    <Toolbar>
                        {!folded && actions}
                        {always}
                    </Toolbar>
                )}
            </Header>
            {!folded && children}
        </Panel>
    );
}
