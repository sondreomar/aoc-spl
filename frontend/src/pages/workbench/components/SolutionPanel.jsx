import React, { useRef, useState } from 'react';
import Message from '@splunk/react-ui/Message';
import Modal from '@splunk/react-ui/Modal';
import P from '@splunk/react-ui/Paragraph';
import Select from '@splunk/react-ui/Select';
import Text from '@splunk/react-ui/Text';
import WaitSpinner from '@splunk/react-ui/WaitSpinner';
import { variables } from '@splunk/themes';
import styled from 'styled-components';
import { AOC, MONO, glow } from '../aoc';
import SplEditor from './SplEditor';
import { BarActions, ColumnBar, ColumnScroll, Mono, Muted, TextButton } from './layout';

// The parts as the site heads them ("--- Part Two ---"), as the editor's title: the open one
// bright, the other dimmed.
const PartTabs = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: ${variables.spacingLarge};
    margin-bottom: ${variables.spacingMedium};
`;

const PartTab = styled.button`
    padding: 0;
    border: none;
    background: none;
    font-family: ${MONO};
    font-weight: 300;
    font-size: inherit;
    white-space: nowrap;
    cursor: pointer;
    color: ${AOC.text};
    opacity: 0.45;
    &:hover {
        opacity: 0.8;
    }
    &[aria-selected='true'] {
        opacity: 1;
        color: ${AOC.white};
        text-shadow: ${glow(AOC.white)};
    }
`;

const VARIANT_RE = /^[a-z0-9]+$/;
const NEW_VARIANT = '\u0000new'; // a Select value no variant name can have

function NewVariantModal({ open, existing, onClose, onCreate }) {
    const [name, setName] = useState('');
    const returnFocus = useRef(null);
    const error = name && !VARIANT_RE.test(name) ? 'Lowercase letters and digits only' : existing.includes(name) ? 'Already exists' : null;
    const create = () => {
        onCreate(name);
        setName('');
    };
    return (
        <Modal open={open} onRequestClose={onClose} returnFocus={returnFocus} style={{ width: 420 }}>
            <Modal.Header title="New variant" onRequestClose={onClose} />
            <Modal.Body>
                <P>
                    A variant is an alternative solution, saved as <Mono>DD-P-name.spl</Mono>.
                </P>
                <Text value={name} onChange={(e, { value }) => setName(value.trim())} placeholder="e.g. alt" error={!!error} />
                {error && <Muted>{error}</Muted>}
            </Modal.Body>
            <Modal.Footer>
                <TextButton label="Cancel" onClick={onClose} />
                <TextButton primary label="Create" disabled={!name || !!error} onClick={create} />
            </Modal.Footer>
        </Modal>
    );
}

/** The editor for one part: actions on top, then the part tabs and the SPL. */
export default function SolutionPanel({ year, day, part, variant, onPart, onVariant, solutions, solution, runner }) {
    const [newVariant, setNewVariant] = useState(false);
    const { key, text, setText, loaded, loadError, dirty, edited, revert, save, saving, saveError } = solution;

    const variants = [
        ...new Set([
            '',
            ...(solutions.data || []).filter((s) => s.day === day && s.part === part && s.variant).map((s) => s.variant),
            variant,
        ]),
    ];
    const file = `solutions/${year}/${String(day).padStart(2, '0')}-${part}${variant ? `-${variant}` : ''}.spl`;

    return (
        <>
            <ColumnBar>
                <BarActions>
                    <Select
                        appearance="subtle"
                        value={variant}
                        onChange={(e, { value }) => (value === NEW_VARIANT ? setNewVariant(true) : onVariant(value))}
                        aria-label="Variant"
                    >
                        {variants.map((v) => (
                            <Select.Option key={v} value={v} label={v ? `Variant: ${v}` : 'Main solution'} />
                        ))}
                        <Select.Divider />
                        <Select.Option value={NEW_VARIANT} label="New variant…" />
                    </Select>
                    {edited && <TextButton label="Revert" onClick={revert} />}
                    <TextButton
                        label={saving ? 'Saving…' : 'Save'}
                        disabled={!dirty || saving}
                        onClick={save}
                        title={`Save ${file} (Ctrl+S)`}
                    />
                    <TextButton
                        label={`Run examples (${runner.exampleTargets.length})`}
                        disabled={!runner.exampleTargets.length}
                        onClick={runner.runExamples}
                    />
                    <TextButton
                        primary
                        label={`Run all (${runner.runnable.length})`}
                        disabled={!runner.runnable.length}
                        onClick={runner.runAll}
                        title="Ctrl+Enter"
                    />
                </BarActions>
            </ColumnBar>
            <ColumnScroll>
                <PartTabs role="tablist" aria-label="Part">
                    {[1, 2].map((p) => (
                        <PartTab key={p} type="button" role="tab" aria-selected={p === part} onClick={() => onPart(p)}>
                            --- Part {p === 1 ? 'One' : 'Two'} ---
                        </PartTab>
                    ))}
                </PartTabs>
                {loadError && <Message type="error">{loadError}</Message>}
                {saveError && <Message type="error">{saveError}</Message>}
                {runner.calls === 0 && (
                    <Message type="warning">
                        No <Mono>inputaoc {runner.realInput}</Mono> in this solution, so examples can&apos;t be swapped in.
                    </Message>
                )}
                {loaded ? (
                    <SplEditor value={text} doc={key} onChange={setText} onSave={save} onRun={runner.runAll} />
                ) : (
                    !loadError && <WaitSpinner size="medium" />
                )}
            </ColumnScroll>
            <NewVariantModal
                open={newVariant}
                existing={variants}
                onClose={() => setNewVariant(false)}
                onCreate={(name) => {
                    setNewVariant(false);
                    onVariant(name);
                }}
            />
        </>
    );
}
