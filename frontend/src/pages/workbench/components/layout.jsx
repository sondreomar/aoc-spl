import React from 'react';
import styled from 'styled-components';
import Heading from '@splunk/react-ui/Heading';
import { variables } from '@splunk/themes';

export const Panel = styled.section`
    background: ${variables.backgroundColorSection};
    border: 1px solid ${variables.borderColorWeak};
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
    font-family: ${variables.monoFontFamily};
`;
