import React, { useEffect, useRef, useState } from 'react';
import Message from '@splunk/react-ui/Message';
import Modal from '@splunk/react-ui/Modal';
import P from '@splunk/react-ui/Paragraph';
import Select from '@splunk/react-ui/Select';
import Text from '@splunk/react-ui/Text';
import WaitSpinner from '@splunk/react-ui/WaitSpinner';
import { variables } from '@splunk/themes';
import styled from 'styled-components';
import { AOC, MONO, glow } from '../aoc';
import { partsOn } from '../dates';
import SplEditor from './SplEditor';
import { BarActions, ColumnBar, ColumnScroll, Mono, Muted, TextButton } from './layout';

// The parts as the site heads them ("--- Part Two ---"), as the editor's title: the open one
// bright, the other dimmed.
// The part tabs, with the variant picker on the right.
const PartHeader = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: ${variables.spacingSmall} ${variables.spacingLarge};
    margin-bottom: ${variables.spacingMedium};
`;

const PartTabs = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: ${variables.spacingLarge};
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
// Select values no variant name can have.
const NEW_VARIANT = '\u0000new';
const RENAME_VARIANT = '\u0000rename';
const DELETE_VARIANT = '\u0000delete';

const errorText = (e) => e?.message || String(e);

// Asks for a variant name, to create one (no `initial`) or rename one.
function VariantNameModal({ open, initial = '', existing, onClose, onSubmit }) {
    const [name, setName] = useState(initial);
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState(null);
    const returnFocus = useRef(null);
    useEffect(() => {
        if (open) {
            setName(initial);
            setFailure(null);
        }
    }, [open, initial]);
    const renaming = !!initial;
    let error = null;
    if (name && !VARIANT_RE.test(name)) {
        error = 'Lowercase letters and digits only';
    } else if (name && name !== initial && existing.includes(name)) {
        error = 'Already exists';
    }
    const disabled = !name || name === initial || !!error || busy;
    const submit = async () => {
        if (disabled) {
            return;
        }
        setBusy(true);
        setFailure(null);
        try {
            await onSubmit(name);
        } catch (e) {
            setFailure(errorText(e));
        } finally {
            setBusy(false);
        }
    };
    return (
        <Modal open={open} onRequestClose={onClose} returnFocus={returnFocus} style={{ width: 420 }}>
            <Modal.Header title={renaming ? `Rename variant ${initial}` : 'New variant'} onRequestClose={onClose} />
            <Modal.Body>
                <P>
                    A variant is an alternative solution, saved as <Mono>DD-P-name.spl</Mono>.
                </P>
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        submit();
                    }}
                >
                    <Text
                        value={name}
                        onChange={(e, { value }) => setName(value.trim())}
                        placeholder="e.g. alt"
                        error={!!error}
                    />
                </form>
                {error && <Muted>{error}</Muted>}
                {failure && <Message type="error">{failure}</Message>}
            </Modal.Body>
            <Modal.Footer>
                <TextButton label="Cancel" onClick={onClose} />
                <TextButton
                    primary
                    label={renaming ? (busy ? 'Renaming…' : 'Rename') : 'Create'}
                    disabled={disabled}
                    onClick={submit}
                />
            </Modal.Footer>
        </Modal>
    );
}

function DeleteVariantModal({ open, variant, file, onDisk, onClose, onDelete }) {
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState(null);
    const returnFocus = useRef(null);
    useEffect(() => {
        if (open) {
            setFailure(null);
        }
    }, [open]);
    const remove = async () => {
        setBusy(true);
        setFailure(null);
        try {
            await onDelete();
        } catch (e) {
            setFailure(errorText(e));
        } finally {
            setBusy(false);
        }
    };
    return (
        <Modal open={open} onRequestClose={onClose} returnFocus={returnFocus} style={{ width: 420 }}>
            <Modal.Header title={`Delete variant ${variant}`} onRequestClose={onClose} />
            <Modal.Body>
                <P>
                    {onDisk ? (
                        <>
                            This deletes <Mono>{file}</Mono> and any unsaved changes to it.
                        </>
                    ) : (
                        'This variant was never saved: its unsaved text is discarded.'
                    )}
                </P>
                {failure && <Message type="error">{failure}</Message>}
            </Modal.Body>
            <Modal.Footer>
                <TextButton label="Cancel" onClick={onClose} />
                <TextButton primary label={busy ? 'Deleting…' : 'Delete'} disabled={busy} onClick={remove} />
            </Modal.Footer>
        </Modal>
    );
}

/** The editor for one part: actions on top, then the part tabs and the SPL. */
export default function SolutionPanel({ year, day, part, variant, onPart, onVariant, solutions, solution, runner }) {
    const [dialog, setDialog] = useState(null); // 'new', 'rename' or 'delete'
    const closeDialog = () => setDialog(null);
    const { key, text, setText, loaded, loadError, onDisk, dirty, edited, revert, save, saving, saveError } = solution;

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
                    {edited && <TextButton label="Revert" onClick={revert} />}
                    <TextButton
                        label={saving ? 'Saving…' : 'Save'}
                        disabled={!dirty || saving}
                        onClick={save}
                        title={`Save ${file} (Ctrl+S)`}
                    />
                    {runner.busy.length > 0 && (
                        <TextButton label={`Cancel all (${runner.busy.length})`} onClick={runner.cancelAll} />
                    )}
                    <TextButton
                        label={`Run examples (${runner.exampleTargets.length})`}
                        disabled={!runner.exampleTargets.length}
                        onClick={runner.runExamples}
                        title="Shift+Enter"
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
                <PartHeader>
                    <PartTabs role="tablist" aria-label="Part">
                        {[1, 2].slice(0, partsOn(year, day)).map((p) => (
                            <PartTab key={p} type="button" role="tab" aria-selected={p === part} onClick={() => onPart(p)}>
                                --- Part {p === 1 ? 'One' : 'Two'} ---
                            </PartTab>
                        ))}
                    </PartTabs>
                        <Select
                            appearance="subtle"
                            value={variant}
                            onChange={(e, { value }) => {
                                if (value === NEW_VARIANT) {
                                    setDialog('new');
                                } else if (value === RENAME_VARIANT) {
                                    setDialog('rename');
                                } else if (value === DELETE_VARIANT) {
                                    setDialog('delete');
                                } else {
                                    onVariant(value);
                                }
                            }}
                            aria-label="Variant"
                        >
                            {variants.map((v) => (
                                <Select.Option key={v} value={v} label={v || 'Main'} />
                            ))}
                            <Select.Divider />
                            <Select.Option value={NEW_VARIANT} label="New variant…" />
                            {variant && <Select.Option value={RENAME_VARIANT} label={`Rename ${variant}…`} />}
                            {variant && <Select.Option value={DELETE_VARIANT} label={`Delete ${variant}…`} />}
                        </Select>
                </PartHeader>
                {loadError && <Message type="error">{loadError}</Message>}
                {saveError && <Message type="error">{saveError}</Message>}
                {runner.calls === 0 && (
                    <Message type="warning">
                        No <Mono>inputaoc {runner.realInput}</Mono> in this solution, so examples can&apos;t be swapped in.
                    </Message>
                )}
                {loaded ? (
                    <SplEditor
                        value={text}
                        doc={key}
                        onChange={setText}
                        onSave={save}
                        onRun={runner.runAll}
                        onRunExamples={runner.runExamples}
                    />
                ) : (
                    !loadError && <WaitSpinner size="medium" />
                )}
            </ColumnScroll>
            <VariantNameModal
                open={dialog === 'new'}
                existing={variants}
                onClose={closeDialog}
                onSubmit={async (name) => {
                    closeDialog();
                    onVariant(name);
                }}
            />
            <VariantNameModal
                open={dialog === 'rename'}
                initial={variant}
                existing={variants}
                onClose={closeDialog}
                onSubmit={async (name) => {
                    await solution.renameVariant(name);
                    closeDialog();
                }}
            />
            <DeleteVariantModal
                open={dialog === 'delete'}
                variant={variant}
                file={file}
                onDisk={onDisk != null}
                onClose={closeDialog}
                onDelete={async () => {
                    await solution.removeVariant();
                    closeDialog();
                }}
            />
        </>
    );
}
