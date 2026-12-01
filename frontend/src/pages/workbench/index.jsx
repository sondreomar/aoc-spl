import React from 'react';
import layout from '@splunk/react-page/18';
import { getUserTheme } from '@splunk/splunk-utils/themes';
import App from './App';
import './jqueryShim';

// navLayout 'auto' loads Splunk's modern navigation when it's enabled, and themes the page to match.
getUserTheme()
    .catch(() => 'dark')
    .then((theme) => {
        layout(<App />, {
            theme: theme === 'light' ? 'light' : 'dark',
            navLayout: 'auto',
            layout: 'fixed',
            pageTitle: 'Advent of Code',
            hideFooter: true,
        });
    });
