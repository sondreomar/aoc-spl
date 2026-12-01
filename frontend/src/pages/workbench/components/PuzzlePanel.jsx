import React, { useState } from 'react';
import styled from 'styled-components';
import Button from '@splunk/react-ui/Button';
import Message from '@splunk/react-ui/Message';
import WaitSpinner from '@splunk/react-ui/WaitSpinner';
import { variables } from '@splunk/themes';
import { downloadInput } from '../api';
import { PUZZLE_ATTR } from './ExamplesPanel';
import { Panel, PanelHeader, Toolbar } from './layout';

// Close to adventofcode.com: emphasis stands out, code is monospace.
const Article = styled.article`
    line-height: 1.5;
    color: ${variables.contentColorDefault};
    h2 {
        font-size: ${variables.fontSizeLarge};
        color: ${variables.contentColorActive};
        margin: ${variables.spacingMedium} 0 ${variables.spacingSmall};
    }
    p,
    ul {
        margin: 0 0 ${variables.spacingSmall};
    }
    em {
        font-style: normal;
        font-weight: bold;
        color: ${variables.contentColorActive};
    }
    code {
        font-family: ${variables.monoFontFamily};
        font-size: 0.95em;
    }
    pre {
        font-family: ${variables.monoFontFamily};
        background: ${variables.backgroundColorPage};
        border: 1px solid ${variables.borderColorWeak};
        padding: ${variables.spacingSmall};
        overflow-x: auto;
        line-height: 1.3;
    }
    span[title] {
        text-decoration: underline dotted;
    }
`;

const Answer = styled.p`
    color: ${variables.contentColorPositive};
    code {
        font-family: ${variables.monoFontFamily};
        font-weight: bold;
    }
`;

function InputStatus({ year, day, input, onChange }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    if (input.loading && !input.data) {
        return <WaitSpinner />;
    }
    if (input.error) {
        return <Message type="error">{input.error.message}</Message>;
    }
    const fetchInput = async () => {
        setBusy(true);
        setError(null);
        try {
            onChange(await downloadInput(year, day));
        } catch (e) {
            setError(e.message);
        } finally {
            setBusy(false);
        }
    };
    const info = input.data;
    return (
        <>
            {info.exists ? (
                <span>
                    Input <code>{info.name}</code>: {info.lines.toLocaleString()} lines
                </span>
            ) : (
                <Button appearance="primary" label={busy ? 'Fetching…' : 'Fetch input'} disabled={busy} onClick={fetchInput} />
            )}
            {error && <Message type="error">{error}</Message>}
        </>
    );
}

// `articles`: the puzzle's parts, sanitized by cleanArticle (puzzle.js).
export default function PuzzlePanel({ year, day, puzzle, articles, onRefresh, input, onInput }) {
    const answers = puzzle.data?.answers || [];

    let body;
    if (puzzle.loading && !puzzle.data) {
        body = <WaitSpinner size="medium" />;
    } else if (puzzle.error) {
        body = <Message type={puzzle.error.code === 'locked' ? 'info' : 'error'}>{puzzle.error.message}</Message>;
    } else {
        body = articles.map((article, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <React.Fragment key={i}>
                <Article dangerouslySetInnerHTML={{ __html: article.html }} />
                {answers[i] != null && (
                    <Answer>
                        Your puzzle answer was <code>{answers[i]}</code>.
                    </Answer>
                )}
            </React.Fragment>
        ));
    }

    return (
        <Panel {...{ [PUZZLE_ATTR]: true }}>
            <PanelHeader title="Puzzle">
                <Toolbar>
                    <InputStatus year={year} day={day} input={input} onChange={onInput} />
                    <Button
                        appearance="subtle"
                        label={puzzle.loading && puzzle.data ? 'Refreshing…' : 'Refresh'}
                        disabled={puzzle.loading}
                        onClick={onRefresh}
                    />
                </Toolbar>
            </PanelHeader>
            {body}
            {puzzle.data && answers.length === 1 && articles.length === 1 && (
                <Message type="info">Part 2 appears after you solve part 1. Refresh to load it.</Message>
            )}
        </Panel>
    );
}

