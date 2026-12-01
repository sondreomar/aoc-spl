import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import Button from '@splunk/react-ui/Button';
import Dropdown from '@splunk/react-ui/Dropdown';
import Menu from '@splunk/react-ui/Menu';
import Message from '@splunk/react-ui/Message';
import Text from '@splunk/react-ui/Text';
import TextArea from '@splunk/react-ui/TextArea';
import WaitSpinner from '@splunk/react-ui/WaitSpinner';
import { variables } from '@splunk/themes';
import { createExample, deleteExample, saveExample } from '../api';
import { Panel, PanelHeader, Toolbar } from './layout';

export const PUZZLE_ATTR = 'data-aoc-puzzle';

const Card = styled.div`
    border-top: 1px solid ${variables.borderColorWeak};
    padding: ${variables.spacingSmall} 0;
    textarea {
        font-family: ${variables.monoFontFamily};
        font-size: 12px;
        line-height: 1.3;
    }
`;

const Answers = styled(Toolbar)`
    margin-bottom: ${variables.spacingXSmall};
    label {
        color: ${variables.contentColorMuted};
    }
`;

const preview = (text) => {
    const first = text.split('\n')[0];
    return first.length > 30 ? `${first.slice(0, 30)}…` : first;
};

// The last text selected inside the puzzle: clicking the menu may clear the selection.
function usePuzzleSelection() {
    const [text, setText] = useState('');
    useEffect(() => {
        const onChange = () => {
            const selection = document.getSelection();
            const node = selection?.anchorNode;
            const element = node?.nodeType === 1 ? node : node?.parentElement;
            const selected = selection?.toString() || '';
            if (selected.trim() && element?.closest(`[${PUZZLE_ATTR}]`)) {
                setText(selected.replace(/\n+$/, ''));
            }
        };
        document.addEventListener('selectionchange', onChange);
        return () => document.removeEventListener('selectionchange', onChange);
    }, []);
    return text;
}

function ExampleCard({ year, day, example, onSaved, onDeleted, onDiscard }) {
    const [draft, setDraft] = useState(example);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const isNew = example.n == null;
    const dirty =
        isNew ||
        draft.input !== example.input ||
        (draft.part1 || '') !== (example.part1 || '') ||
        (draft.part2 || '') !== (example.part2 || '');

    // Reset the draft when the saved example changes, not on every render (the object is rebuilt).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => setDraft(example), [example.n, example.input, example.part1, example.part2]);

    const act = async (action) => {
        setBusy(true);
        setError(null);
        try {
            await action();
        } catch (e) {
            setError(e.message);
        } finally {
            setBusy(false);
        }
    };
    const body = { input: draft.input, part1: draft.part1 || null, part2: draft.part2 || null };
    const save = () =>
        act(async () => onSaved(isNew ? await createExample(year, day, body) : await saveExample(year, day, example.n, body)));
    const remove = () =>
        isNew
            ? onDiscard()
            : act(async () => {
                  await deleteExample(year, day, example.n);
                  onDeleted();
              });
    const field = (key) => (e, { value }) => setDraft((d) => ({ ...d, [key]: value }));

    return (
        <Card>
            <Answers>
                <strong>{isNew ? 'New example' : `Example ${example.n}`}</strong>
                <label htmlFor={`ex-${example.key}-1`}>Part 1</label>
                <Text inputId={`ex-${example.key}-1`} inline value={draft.part1 || ''} onChange={field('part1')} style={{ width: 130 }} />
                <label htmlFor={`ex-${example.key}-2`}>Part 2</label>
                <Text inputId={`ex-${example.key}-2`} inline value={draft.part2 || ''} onChange={field('part2')} style={{ width: 130 }} />
                <Button
                    appearance="primary"
                    label={busy ? 'Saving…' : 'Save'}
                    disabled={!dirty || busy || !draft.input.trim()}
                    onClick={save}
                />
                <Button appearance="subtle" label={isNew ? 'Discard' : 'Delete'} disabled={busy} onClick={remove} />
            </Answers>
            <TextArea value={draft.input} onChange={field('input')} rowsMin={3} rowsMax={12} aria-label="Example input" />
            {error && <Message type="error">{error}</Message>}
        </Card>
    );
}

let nextKey = 0;

export default function ExamplesPanel({ year, day, examples, blocks }) {
    const [drafts, setDrafts] = useState([]);
    const selection = usePuzzleSelection();
    const lastDay = useRef(`${year}-${day}`);
    if (lastDay.current !== `${year}-${day}`) {
        lastDay.current = `${year}-${day}`;
        if (drafts.length) {
            setDrafts([]);
        }
    }

    const add = (input) => {
        nextKey += 1;
        setDrafts((d) => [...d, { key: `new-${nextKey}`, n: null, input, part1: null, part2: null }]);
    };
    const saved = (draftKey) => (example) => {
        setDrafts((d) => d.filter((x) => x.key !== draftKey));
        examples.setData((list) =>
            [...(list || []).filter((x) => x.n !== example.n), example].sort((a, b) => a.n - b.n)
        );
    };
    const deleted = (n) => () => examples.setData((list) => (list || []).filter((x) => x.n !== n));

    const toggle = <Button label="Add example" isMenu />;
    let body;
    if (examples.loading && !examples.data) {
        body = <WaitSpinner />;
    } else if (examples.error) {
        body = <Message type={examples.error.code === 'locked' ? 'info' : 'error'}>{examples.error.message}</Message>;
    } else {
        const items = [...(examples.data || []).map((e) => ({ ...e, key: `n-${e.n}` })), ...drafts];
        body = items.length ? (
            items.map((example) => (
                <ExampleCard
                    key={example.key}
                    year={year}
                    day={day}
                    example={example}
                    onSaved={example.n == null ? saved(example.key) : saved(null)}
                    onDeleted={deleted(example.n)}
                    onDiscard={() => setDrafts((d) => d.filter((x) => x.key !== example.key))}
                />
            ))
        ) : (
            <Message type="info">
                No examples yet. Add one from a code block or selected text in the puzzle, with the answers the puzzle
                gives for it.
            </Message>
        );
    }

    return (
        <Panel>
            <PanelHeader title="Examples">
                <Dropdown toggle={toggle}>
                    <Menu>
                        <Menu.Item onClick={() => add('')}>Empty</Menu.Item>
                        <Menu.Item disabled={!selection} onClick={() => add(selection)}>
                            {selection ? `Selected text: ${preview(selection)}` : 'Selected text (select some in the puzzle)'}
                        </Menu.Item>
                        {blocks.map((block, i) => (
                            // eslint-disable-next-line react/no-array-index-key
                            <Menu.Item key={i} onClick={() => add(block)}>
                                {`Code block ${i + 1}: ${preview(block)}`}
                            </Menu.Item>
                        ))}
                    </Menu>
                </Dropdown>
            </PanelHeader>
            {body}
        </Panel>
    );
}
