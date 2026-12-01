import React from 'react';
import layout from '@splunk/react-page/18';
import Heading from '@splunk/react-ui/Heading';
import Paragraph from '@splunk/react-ui/Paragraph';
import SplunkThemeProvider from '@splunk/themes/SplunkThemeProvider';
import { getUserTheme } from '@splunk/splunk-utils/themes';

function Workbench({ colorScheme }) {
    return (
        <SplunkThemeProvider family="enterprise" colorScheme={colorScheme} density="comfortable">
            <Heading level={1}>Advent of Code workbench</Heading>
            <Paragraph>Puzzles, inputs, examples and the SPL runner come in the next phases (see PLAN.md).</Paragraph>
        </SplunkThemeProvider>
    );
}

getUserTheme()
    .catch(() => 'dark')
    .then((theme) => {
        const colorScheme = theme === 'light' ? 'light' : 'dark';
        layout(<Workbench colorScheme={colorScheme} />, {
            theme: colorScheme,
            pageTitle: 'Workbench',
            hideFooter: true,
        });
    });
