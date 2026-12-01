import React from 'react';
import layout from '@splunk/react-page/18';
import SplunkThemeProvider from '@splunk/themes/SplunkThemeProvider';
import { getUserTheme } from '@splunk/splunk-utils/themes';
import App from './App';

getUserTheme()
    .catch(() => 'dark')
    .then((theme) => {
        const colorScheme = theme === 'light' ? 'light' : 'dark';
        layout(
            <SplunkThemeProvider family="enterprise" colorScheme={colorScheme} density="comfortable">
                <App />
            </SplunkThemeProvider>,
            {
                theme: colorScheme,
                pageTitle: 'Workbench',
                hideFooter: true,
            }
        );
    });
