import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import Button from '@splunk/react-ui/Button';
import Link from '@splunk/react-ui/Link';
import Message from '@splunk/react-ui/Message';
import Modal from '@splunk/react-ui/Modal';
import P from '@splunk/react-ui/Paragraph';
import Select from '@splunk/react-ui/Select';
import TabBar from '@splunk/react-ui/TabBar';
import Table from '@splunk/react-ui/Table';
import Text from '@splunk/react-ui/Text';
import WaitSpinner from '@splunk/react-ui/WaitSpinner';
import { variables } from '@splunk/themes';
import { getSolution, saveSolution } from '../api';
import { jobURL, runSearch } from '../jobs';
import { answerOf, countInputCalls, hasExpected, inputName, solutionTemplate, swapInput, verdict } from '../spl';
import SplEditor from './SplEditor';
import { Mono, Panel, PanelHeader, Toolbar } from './layout';

const VARIANT_RE = /^[a-z0-9]+$/;

const Status = styled.span`
    color: ${(p) =>
        p.$ok === true ? variables.contentColorPositive : p.$ok === false ? variables.contentColorNegative : variables.contentColorMuted};
    font-weight: bold;
`;

const Muted = styled.span`
    color: ${variables.contentColorMuted};
`;

const FileName = styled(Muted)`
    margin-left: ${variables.spacingXSmall};
    font-size: ${variables.fontSizeSmall};
`;

const ErrorText = styled.pre`
    margin: 0;
    white-space: pre-wrap;
    color: ${variables.contentColorNegative};
    font-family: ${variables.monoFontFamily};
    font-size: 12px;
`;

const Gap = styled.div`
    height: ${variables.spacingSmall};
`;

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
                <Button appearance="secondary" label="Cancel" onClick={onClose} />
                <Button appearance="primary" label="Create" disabled={!name || !!error} onClick={create} />
            </Modal.Footer>
        </Modal>
    );
}

function Verdict({ ok }) {
    if (ok === null || ok === undefined) {
        return <Status>–</Status>;
    }
    return (
        <Status $ok={ok} aria-label={ok ? 'correct' : 'wrong'}>
            {ok ? '✓' : '✗'}
        </Status>
    );
}

function ResultCell({ result, text }) {
    if (!result) {
        return <Muted>Not run</Muted>;
    }
    if (result.state === 'queued') {
        return <Muted>Queued…</Muted>;
    }
    if (result.state === 'running') {
        return (
            <span>
                <WaitSpinner /> Running…{' '}
                {result.sid && (
                    <Link to={jobURL(result.sid)} openInNewContext>
                        job
                    </Link>
                )}
            </span>
        );
    }
    const stale = result.text !== text ? <Muted> (edited since)</Muted> : null;
    if (result.state === 'error') {
        return (
            <>
                <ErrorText>{result.error}</ErrorText>
                {result.sid && (
                    <Link to={jobURL(result.sid)} openInNewContext>
                        Open job
                    </Link>
                )}
                {stale}
            </>
        );
    }
    return (
        <span>
            {result.answer == null ? (
                <Muted>No results</Muted>
            ) : (
                <>
                    <Mono>{String(result.answer.value)}</Mono> <Muted>({result.answer.field})</Muted>
                </>
            )}
            {result.resultCount > 1 && <Muted> · {result.resultCount} rows</Muted>}{' '}
            <Muted>· {result.runDuration.toFixed(2)} s · </Muted>
            <Link to={jobURL(result.sid)} openInNewContext>
                job
            </Link>
            {stale}
        </span>
    );
}

/**
 * Editor and runner for one part. Unsaved drafts are kept per solution while the page is open,
 * so switching day, part or variant doesn't lose them.
 */
export default function SolutionPanel({ year, day, part, variant, onPart, onVariant, solutions, examples, input, answers }) {
    const key = `${year}/${day}/${part}/${variant}`;
    const [saved, setSaved] = useState({}); // key -> SPL on disk, or null when there's no file
    const [drafts, setDrafts] = useState({}); // key -> unsaved SPL
    const [loadError, setLoadError] = useState(null);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState(null);
    const [results, setResults] = useState({}); // `${key}|${target}` -> result
    const [newVariant, setNewVariant] = useState(false);

    useEffect(() => {
        if (key in saved) {
            return undefined;
        }
        let active = true;
        setLoadError(null);
        getSolution(year, day, part, variant).then(
            (spl) => active && setSaved((s) => ({ ...s, [key]: spl })),
            (e) => active && setLoadError(e.message)
        );
        return () => {
            active = false;
        };
    }, [key, saved, year, day, part, variant]);

    const loaded = key in saved;
    const onDisk = saved[key];
    const text = drafts[key] ?? onDisk ?? solutionTemplate(year, day);
    const dirty = loaded && (onDisk === null || (drafts[key] !== undefined && drafts[key] !== onDisk));
    const anyDirty = Object.entries(drafts).some(([k, spl]) => spl !== saved[k]);

    useEffect(() => {
        if (!anyDirty) {
            return undefined;
        }
        const warn = (e) => {
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [anyDirty]);

    const setText = useCallback((spl) => setDrafts((d) => ({ ...d, [key]: spl })), [key]);

    const save = useCallback(async () => {
        if (!loaded || saving) {
            return;
        }
        setSaving(true);
        setSaveError(null);
        try {
            await saveSolution(year, day, part, variant, text);
            setSaved((s) => ({ ...s, [key]: text.endsWith('\n') ? text : `${text}\n` }));
            setDrafts(({ [key]: _, ...rest }) => rest);
            solutions.reload();
        } catch (e) {
            setSaveError(e.message);
        } finally {
            setSaving(false);
        }
    }, [loaded, saving, year, day, part, variant, text, key, solutions]);

    const calls = countInputCalls(text, year, day);
    const realInput = inputName(year, day);
    const targets = [
        {
            id: 'input',
            label: 'Your input',
            file: realInput,
            expected: answers[part - 1],
            available: !!input.data?.exists,
            why: 'Fetch the input first',
        },
        ...(examples.data || []).map((example) => ({
            id: `example-${example.n}`,
            label: `Example ${example.n}`,
            file: inputName(year, day, example.n),
            expected: example[`part${part}`],
            available: calls > 0,
            why: `No inputaoc ${realInput} to swap`,
        })),
    ];

    const setResult = (target, update) =>
        setResults((r) => ({ ...r, [`${key}|${target}`]: { ...r[`${key}|${target}`], ...update } }));

    const run = async (target) => {
        const spl = target.id === 'input' ? text : swapInput(text, year, day, target.file).spl;
        setResult(target.id, { state: 'queued', text, sid: null, error: null });
        try {
            const job = await runSearch(spl, {
                onStart: (sid) => setResult(target.id, { state: 'running', sid }),
            });
            const answer = answerOf(job);
            setResult(target.id, {
                state: 'done',
                sid: job.sid,
                answer,
                resultCount: job.resultCount,
                runDuration: job.runDuration,
                ok: verdict(target.expected, answer?.value),
            });
        } catch (e) {
            setResult(target.id, { state: 'error', error: e.message, sid: e.sid || null, ok: false });
        }
    };

    const runnable = targets.filter((t) => t.available && (t.id === 'input' || hasExpected(t.expected)));
    const runAll = () => runnable.forEach(run);
    const runAllRef = useRef(runAll);
    runAllRef.current = runAll;
    const onRun = useCallback(() => runAllRef.current(), []);

    const variants = [
        ...new Set([
            '',
            ...(solutions.data || []).filter((s) => s.day === day && s.part === part && s.variant).map((s) => s.variant),
            variant,
        ]),
    ];

    return (
        <Panel>
            <PanelHeader title="Solution">
                <Toolbar>
                    <Select value={variant} onChange={(e, { value }) => onVariant(value)} aria-label="Variant">
                        {variants.map((v) => (
                            <Select.Option key={v} value={v} label={v ? `Variant: ${v}` : 'Main solution'} />
                        ))}
                    </Select>
                    <Button appearance="subtle" label="New variant" onClick={() => setNewVariant(true)} />
                </Toolbar>
            </PanelHeader>
            <TabBar activeTabId={String(part)} onChange={(e, { selectedTabId }) => onPart(Number(selectedTabId))}>
                <TabBar.Tab label="Part 1" tabId="1" />
                <TabBar.Tab label="Part 2" tabId="2" />
            </TabBar>
            <Gap />
            {loadError && <Message type="error">{loadError}</Message>}
            {loaded ? (
                <SplEditor value={text} onChange={setText} onSave={save} onRun={onRun} />
            ) : (
                !loadError && <WaitSpinner size="medium" />
            )}
            <Gap />
            <Toolbar>
                <Button
                    appearance="primary"
                    label={saving ? 'Saving…' : 'Save'}
                    disabled={!dirty || saving}
                    onClick={save}
                />
                <Button
                    appearance="secondary"
                    label={`Run all (${runnable.length})`}
                    disabled={!runnable.length}
                    onClick={runAll}
                />
                {drafts[key] !== undefined && onDisk != null && drafts[key] !== onDisk && (
                    <Button appearance="subtle" label="Revert" onClick={() => setDrafts(({ [key]: _, ...rest }) => rest)} />
                )}
                <Muted>
                    <Mono>{`solutions/${year}/${String(day).padStart(2, '0')}-${part}${variant ? `-${variant}` : ''}.spl`}</Mono>
                    {onDisk === null ? ' · new file' : dirty ? ' · unsaved' : ''} · Ctrl+S saves, Ctrl+Enter runs all
                </Muted>
            </Toolbar>
            {saveError && <Message type="error">{saveError}</Message>}
            {calls === 0 && (
                <Message type="warning">
                    No <Mono>inputaoc {realInput}</Mono> in this solution, so examples can&apos;t be swapped in.
                </Message>
            )}
            <Gap />
            <Table stripeRows>
                <Table.Head>
                    <Table.HeadCell>Input</Table.HeadCell>
                    <Table.HeadCell>Expected</Table.HeadCell>
                    <Table.HeadCell>Result</Table.HeadCell>
                    <Table.HeadCell />
                    <Table.HeadCell />
                </Table.Head>
                <Table.Body>
                    {targets.map((target) => {
                        const result = results[`${key}|${target.id}`];
                        const busy = result?.state === 'queued' || result?.state === 'running';
                        return (
                            <Table.Row key={target.id}>
                                <Table.Cell>
                                    {target.label}
                                    <FileName>{target.file}</FileName>
                                </Table.Cell>
                                <Table.Cell>
                                    {!hasExpected(target.expected) ? <Muted>–</Muted> : <Mono>{target.expected}</Mono>}
                                </Table.Cell>
                                <Table.Cell>
                                    <ResultCell result={result} text={text} />
                                </Table.Cell>
                                <Table.Cell>{result?.state === 'done' || result?.state === 'error' ? <Verdict ok={result.ok} /> : null}</Table.Cell>
                                <Table.Cell>
                                    <Button
                                        appearance="subtle"
                                        label="Run"
                                        disabled={!target.available || busy}
                                        title={target.available ? undefined : target.why}
                                        onClick={() => run(target)}
                                    />
                                </Table.Cell>
                            </Table.Row>
                        );
                    })}
                </Table.Body>
            </Table>
            <NewVariantModal
                open={newVariant}
                existing={variants}
                onClose={() => setNewVariant(false)}
                onCreate={(name) => {
                    setNewVariant(false);
                    onVariant(name);
                }}
            />
        </Panel>
    );
}
