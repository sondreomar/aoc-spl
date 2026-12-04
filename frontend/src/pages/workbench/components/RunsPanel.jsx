import React, { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import styled, { css } from 'styled-components';
import Dropdown from '@splunk/react-ui/Dropdown';
import Menu from '@splunk/react-ui/Menu';
import ChevronRight from '@splunk/react-icons/ChevronRight';
import Link from '@splunk/react-ui/Link';
import Message from '@splunk/react-ui/Message';
import Modal from '@splunk/react-ui/Modal';
import Select from '@splunk/react-ui/Select';
import Text from '@splunk/react-ui/Text';
import WaitSpinner from '@splunk/react-ui/WaitSpinner';
import { variables } from '@splunk/themes';
import { createExample, deleteExample, downloadInput, getInputText, saveExample } from '../api';
import { useStoredState } from '../hooks';
import { jobURL, MAX_ROWS } from '../jobs';
import { SOLUTION_FIELD, answerOf, answerProblem, hasExpected, outputFields, outputText } from '../spl';
import { knownWrong } from '../guesses';
import { isForPart } from '../solution';
import { partsOn } from '../dates';
import FoldCard from './FoldCard';
import SubmitAnswer from './SubmitAnswer';
import { ErrorText, Mono, Muted, Panel, TextButton, Toolbar } from './layout';
import { AOC, MONO, glow } from '../aoc';

export const PUZZLE_ATTR = 'data-aoc-puzzle';

// Submitting your input's answer: { year, day, part, log (GET aoc/answers), onSubmitted }.
const Submit = createContext(null);

// Inputs and outputs share a font and line height, so grids line up side by side.
const grid = css`
    font-family: ${MONO};
    font-size: 13px;
    line-height: 1.2;
`;

const Header = styled(Toolbar)`
    justify-content: space-between;
    margin-bottom: ${variables.spacingSmall};
`;

const Summary = styled(Toolbar)`
    margin-bottom: ${(p) => (p.$inline ? 0 : variables.spacingSmall)};
`;

const Small = styled(Muted)`
    font-size: ${variables.fontSizeSmall};
`;

const Verdict = styled.span`
    font-weight: bold;
    color: ${(p) => (p.$ok ? AOC.green : variables.contentColorNegative)};
    text-shadow: ${(p) => (p.$ok ? glow(AOC.green) : 'none')};
`;

// Input next to output; they stack when the panel is too narrow for both.
const Sides = styled.div`
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: ${variables.spacingSmall};
    align-items: stretch;
`;

// A column of Sides: its box grows so the input's and the output's are as tall as each other.
const Side = styled.div`
    min-width: 0;
    display: flex;
    flex-direction: column;
`;

const SideHeader = styled(Toolbar)`
    min-height: 32px;
    margin-bottom: ${variables.spacingXSmall};
    label {
        color: ${variables.contentColorMuted};
    }
`;

const LINES = 20;
const LINE_HEIGHT = 1.2;

// Input and output text: up to LINES lines tall in a card, scrolling both ways beyond that; in the
// expanded view it fills its half of the screen.
const Box = styled.div`
    ${grid}
    box-sizing: border-box;
    flex: 1 1 auto;
    overflow: auto;
    ${(p) =>
        p.$fill
            ? css`
                  height: 100%;
              `
            : css`
                  max-height: calc(${LINES * LINE_HEIGHT}em + 2 * ${variables.spacingSmall} + 2px);
              `}
    padding: ${(p) => (p.$flush ? 0 : variables.spacingSmall)};
    background: ${AOC.code};
    border: 1px solid ${AOC.border};
    border-radius: 4px;
`;

const Pre = styled.pre`
    ${grid}
    margin: 0;
    white-space: pre;
`;

// An example's input, editable, styled like the Box it sits next to.
const InputArea = styled.textarea`
    ${grid}
    box-sizing: border-box;
    flex: 1 1 auto;
    width: 100%;
    max-height: calc(${LINES * LINE_HEIGHT}em + 2 * ${variables.spacingSmall} + 2px);
    margin: 0;
    padding: ${variables.spacingSmall};
    white-space: pre;
    overflow: auto;
    resize: none;
    color: ${variables.contentColorDefault};
    background: ${AOC.code};
    border: 1px solid ${AOC.border};
    border-radius: 4px;
    &:focus {
        outline: none;
        border-color: ${variables.focusColor};
    }
`;

// Which parts of a run card are open: 'io' (input and output, side by side) and 'table'. Shared
// by the card and its expanded view; without a provider (a new example) everything's open.
const Sections = createContext({ io: true, table: true, toggle: null });

const SectionButton = styled.button`
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 0;
    border: none;
    background: none;
    font: inherit;
    color: ${variables.contentColorMuted};
    cursor: pointer;
    &:hover {
        color: ${variables.contentColorActive};
    }
`;

const SmallChevron = styled.span`
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    font-size: 12px;
    transition: transform 0.1s;
    transform: rotate(${(p) => (p.$open ? 90 : 0)}deg);
`;

/** A box's label; clicking it folds its section ('io' or 'table') of the card. */
function SectionLabel({ section, children }) {
    const sections = useContext(Sections);
    if (!sections.toggle) {
        return <label>{children}</label>;
    }
    const open = sections[section];
    return (
        <SectionButton type="button" aria-expanded={open} onClick={() => sections.toggle(section)}>
            <SmallChevron $open={open}>
                <ChevronRight />
            </SmallChevron>
            {children}
        </SectionButton>
    );
}

const Answer = styled.div`
    width: 110px;
`;

// The expanded view: input and output side by side, filling the screen (or its top half, with the
// table below).
const Expanded = styled.div`
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    grid-auto-flow: column;
    column-gap: ${variables.spacingMedium};
    flex: ${(p) => (p.$open ? '1 1 0' : 'none')};
    min-height: 0;
`;

const ExpandedTable = styled.div`
    flex: ${(p) => (p.$open ? '1 1 0' : 'none')};
    min-height: 0;
    display: flex;
    flex-direction: column;
    margin-top: ${variables.spacingSmall};
`;

const TableArea = styled.div`
    margin-top: ${variables.spacingSmall};
`;

// Results as a table: the header row sticks to the top of the box, rows are numbered, and the
// answer's cell stands out.
const ResultsTable = styled.table`
    border-collapse: separate;
    border-spacing: 0;
    min-width: 100%;
    th,
    td {
        padding: 4px ${variables.spacingSmall};
        text-align: left;
        vertical-align: top;
        border-bottom: 1px solid ${AOC.border};
        white-space: nowrap;
    }
    th {
        position: sticky;
        top: 0;
        z-index: 1;
        background: ${AOC.panel};
        color: ${AOC.white};
        font-weight: bold;
    }
    tbody tr:nth-child(even) td {
        background: ${AOC.panel};
    }
    .row-number {
        color: ${variables.contentColorMuted};
        text-align: right;
        width: 1%;
    }
    tbody tr td.answer {
        background: color-mix(in srgb, ${AOC.green} 14%, transparent);
        color: ${AOC.white};
    }
`;

// Results with several fields also get a table of all of them.
const hasTable = (result) =>
    result?.state === 'done' && result.rows.length > 0 && outputFields(result.fields).length > 1;

// Long values (e.g. a grid) are left to the output.
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

const shorten = (value, max = 40) => (value.length > max ? `${value.slice(0, max)}…` : value);

// Cells show at most this many lines (multivalue values or lines of text) of this many characters
// until clicked, so big multivalue fields don't flood the page.
const CELL_LINES = 10;
const CELL_CHARS = 200;

const full = (value) => (Array.isArray(value) ? value.join('\n') : String(value ?? ''));

// { text, clipped, more }: more is how many lines are left out (null: some, but not counted).
function cell(value) {
    const lines = Array.isArray(value) ? value : String(value ?? '').split('\n', CELL_LINES + 1);
    const kept = lines.slice(0, CELL_LINES).map((line) => String(line ?? ''));
    const shown = kept.map((line) => shorten(line, CELL_CHARS));
    // A split stops early, so a long text's line count is only known as "more".
    const more = Array.isArray(value) ? Math.max(lines.length - CELL_LINES, 0) : lines.length > CELL_LINES ? null : 0;
    const clipped = more !== 0 || kept.some((line) => line.length > CELL_CHARS);
    return { text: shown.join('\n'), clipped, more };
}

const CellToggle = styled(SectionButton)`
    font-size: ${variables.fontSizeSmall};
`;

function Cell({ value }) {
    const [open, setOpen] = useState(false);
    const { text, clipped, more } = cell(value);
    if (!clipped) {
        return <Pre>{text}</Pre>;
    }
    let label = 'show less';
    if (!open) {
        label = more ? `… ${more.toLocaleString()} more` : `… show all`;
    }
    return (
        <>
            <Pre>{open ? full(value) : text}</Pre>
            <CellToggle type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                {label}
            </CellToggle>
        </>
    );
}

/** Why a finished run has no answer (see answerOf in spl.js). */
function NoAnswer({ result }) {
    const problem = answerProblem(result);
    if (!problem || problem.reason === 'none') {
        return <Muted>No results</Muted>;
    }
    const field = <Mono>{SOLUTION_FIELD}</Mono>;
    if (problem.reason === 'ambiguous') {
        return (
            <Verdict $ok={false}>
                Ambiguous: {problem.count.toLocaleString()} different values in {field}
            </Verdict>
        );
    }
    if (problem.reason === 'empty') {
        return <Muted>No answer: {field} is empty in every row</Muted>;
    }
    const fields = outputFields(result.fields).length;
    return (
        <Muted title={`End the search with one value, or name a field ${SOLUTION_FIELD}`}>
            No single answer ({plural(result.resultCount, 'row')} × {plural(fields, 'field')})
        </Muted>
    );
}

/** One line about the latest run: expected answer, verdict, result, time and the job. */
function RunSummary({ target, result, text, showExpected, inline, lead }) {
    const submit = useContext(Submit);
    const answer = result?.state === 'done' && result.answer != null ? String(result.answer.value) : null;
    const unanswered = target.id === 'input' && !hasExpected(target.expected);
    // Without an accepted answer, your earlier guesses can still rule an answer out.
    const wrong = unanswered && answer != null && submit ? knownWrong(answer, submit.part, submit.log) : null;
    const job = result?.sid && (
        <Link to={jobURL(result.sid)} openInNewContext>
            job
        </Link>
    );
    let status;
    if (!result) {
        status = <Muted>Not run</Muted>;
    } else if (result.state === 'queued' || result.state === 'running') {
        status = (
            <span>
                <WaitSpinner /> {result.state === 'queued' ? 'Queued…' : 'Running…'}
            </span>
        );
    } else if (result.state === 'error') {
        status = <Verdict $ok={false}>✗ Failed</Verdict>;
    } else if (result.state === 'cancelled') {
        status = <Muted>Cancelled</Muted>;
    } else {
        status = (
            <>
                {result.ok != null && (
                    <Verdict $ok={result.ok} aria-label={result.ok ? 'correct' : 'wrong'}>
                        {result.ok ? '✓' : '✗'}
                    </Verdict>
                )}
                {wrong && (
                    <Verdict $ok={false} aria-label="wrong">
                        ✗
                    </Verdict>
                )}
                {result.answer == null ? (
                    <NoAnswer result={result} />
                ) : (
                    <span>
                        <Mono title={String(result.answer.value)}>{shorten(String(result.answer.value))}</Mono>{' '}
                        <Muted>({result.answer.field})</Muted>
                    </span>
                )}
                {wrong && <Verdict $ok={false}>{wrong}</Verdict>}
                <Muted>
                    · {result.runDuration.toFixed(2)} s{result.resultCount !== 1 && ` · ${result.resultCount} rows`}
                </Muted>
            </>
        );
    }
    return (
        <Summary $inline={inline}>
            {lead && (
                <>
                    {lead}
                    <Muted>·</Muted>
                </>
            )}
            {showExpected && target.id === 'input' && (
                // Your input's expected answer is the one adventofcode.com accepted.
                <>
                    {hasExpected(target.expected) ? (
                        <Verdict $ok>
                            Answered <Mono>{target.expected}</Mono>
                        </Verdict>
                    ) : (
                        <Muted title="Not answered on adventofcode.com yet, so the result can't be checked">
                            Unanswered
                        </Muted>
                    )}
                    {/* Mounted while there's an answer, so its dialog stays open to show the reply. */}
                    {target.id === 'input' && !inline && answer != null && submit && (
                        <SubmitAnswer {...submit} answer={answer} showButton={unanswered && !wrong} />
                    )}
                    <Muted>·</Muted>
                </>
            )}
            {showExpected && target.id !== 'input' && (
                <>
                    <span>
                        <Muted>Expected </Muted>
                        {hasExpected(target.expected) ? <Mono>{target.expected}</Mono> : <Muted>–</Muted>}
                    </span>
                    <Muted>·</Muted>
                </>
            )}
            {status}
            {job && !inline && <Muted>·</Muted>}
            {!inline && job}
            {result && result.text !== text && <Muted>· edited since</Muted>}
        </Summary>
    );
}

/** A run's results as monospace text, one field at a time (grids show as they are). */
function Output({ result, field: chosen, onField, fill, boxRef, onScroll }) {
    const done = result?.state === 'done';
    const fields = done ? outputFields(result.fields) : [];
    const field = fields.includes(chosen) ? chosen : done ? (answerOf(result)?.field ?? fields[0]) : null;
    const text = useMemo(() => (done ? outputText(result, field) : ''), [done, result, field]);
    let controls = null;
    let body;
    if (!result) {
        body = <Muted>Not run</Muted>;
    } else if (result.state === 'queued' || result.state === 'running') {
        body = <WaitSpinner />;
    } else if (result.state === 'error') {
        body = <ErrorText>{result.error}</ErrorText>;
    } else if (result.state === 'cancelled') {
        body = <Muted>Cancelled</Muted>;
    } else {
        controls = (
            <>
                {fields.length > 1 && (
                    <Select
                        value={field}
                        onChange={(e, { value }) => onField(value)}
                        aria-label="Field"
                        prefixLabel="Field"
                    >
                        {fields.map((name) => (
                            <Select.Option key={name} value={name} label={name} />
                        ))}
                    </Select>
                )}
                {fields.length === 1 && <Small>{field}</Small>}
                {result.resultCount > result.rows.length && <Small>first {MAX_ROWS} rows</Small>}
            </>
        );
        body = !result.rows.length || !fields.length ? <Muted>No results</Muted> : <Pre>{text}</Pre>;
    }
    const { io } = useContext(Sections);
    const header = (
        <SideHeader>
            <SectionLabel section="io">Output</SectionLabel>
            {io && controls}
        </SideHeader>
    );
    const box = io && (
        <Box $fill={fill} ref={boxRef} onScroll={onScroll}>
            {body}
        </Box>
    );
    // Expanded, the header and box are cells of the Expanded grid, so both halves line up.
    return fill ? (
        <>
            {header}
            {box}
        </>
    ) : (
        <Side>
            {header}
            {box}
        </Side>
    );
}

/**
 * Every field of a run's results: rows are numbered, the header row sticks to the top of the box
 * and the cells the answer comes from stand out.
 */
const Results = memo(function Results({ result, fill }) {
    const fields = outputFields(result.fields);
    const names = (result.fields || []).map((f) => (typeof f === 'string' ? f : f.name));
    const shown = fields.map((name) => names.indexOf(name));
    const answer = answerOf(result);
    const isAnswer = (i, name) => answer?.field === name && answer.rows.includes(i);
    const { table } = useContext(Sections);
    return (
        <>
            <SideHeader>
                <SectionLabel section="table">Table</SectionLabel>
                <Small>
                    {plural(result.resultCount, 'row')} × {plural(fields.length, 'field')}
                    {result.resultCount > result.rows.length && `, first ${MAX_ROWS} shown`}
                </Small>
            </SideHeader>
            {table && (
                <Box $fill={fill} $flush>
                    <ResultsTable>
                        <thead>
                            <tr>
                                <th className="row-number">#</th>
                                {fields.map((name) => (
                                    <th key={name}>{name}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody key={result.sid}>
                            {result.rows.map((row, i) => (
                                // eslint-disable-next-line react/no-array-index-key
                                <tr key={i}>
                                    <td className="row-number">
                                        <Pre>{i + 1}</Pre>
                                    </td>
                                    {shown.map((index, j) => (
                                        <td
                                            key={index}
                                            className={isAnswer(i, fields[j]) ? 'answer' : undefined}
                                            title={isAnswer(i, fields[j]) ? 'The answer' : undefined}
                                        >
                                            <Cell value={row[index]} />
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </ResultsTable>
                </Box>
            )}
        </>
    );
});

// Two boxes that scroll together, so a grid in the input and the same grid in the output stay aligned.
function useLinkedScroll() {
    const a = useRef(null);
    const b = useRef(null);
    const busy = useRef(false);
    const link = useCallback(
        (from, to) => () => {
            if (busy.current || !from.current || !to.current) {
                return;
            }
            busy.current = true;
            to.current.scrollTop = from.current.scrollTop;
            to.current.scrollLeft = from.current.scrollLeft;
            requestAnimationFrame(() => {
                busy.current = false;
            });
        },
        [],
    );
    return { a, b, onScrollA: link(a, b), onScrollB: link(b, a) };
}

function ExpandedModal({ open, onClose, title, summary, inputText, result, field, onField }) {
    const returnFocus = useRef(null);
    const sections = useContext(Sections);
    const { a, b, onScrollA, onScrollB } = useLinkedScroll();
    return (
        <Modal
            open={open}
            onRequestClose={onClose}
            returnFocus={returnFocus}
            style={{ width: '96vw', maxWidth: 'none', height: '92vh', display: 'flex', flexDirection: 'column' }}
        >
            <Modal.Header title={title} onRequestClose={onClose} />
            {/* The body fills the rest of the modal; only the boxes scroll. */}
            <Modal.Body style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                {summary}
                <Expanded $open={sections.io}>
                    <SideHeader>
                        <SectionLabel section="io">Input</SectionLabel>
                    </SideHeader>
                    {sections.io && (
                        <Box $fill ref={a} onScroll={onScrollA}>
                            {inputText == null ? <WaitSpinner /> : <Pre>{inputText}</Pre>}
                        </Box>
                    )}
                    <Output result={result} field={field} onField={onField} fill boxRef={b} onScroll={onScrollB} />
                </Expanded>
                {hasTable(result) && (
                    <ExpandedTable $open={sections.table}>
                        <Results result={result} fill />
                    </ExpandedTable>
                )}
            </Modal.Body>
        </Modal>
    );
}

/**
 * A card for one input: its name and Run, the latest run, the input next to its output, and a
 * table of all fields when there are several.
 * Folded, it's one line with the latest result; Expand shows input and output large, on top of
 * everything.
 */
function RunCard({
    target,
    result,
    text,
    onRun,
    onCancel,
    input,
    inputText,
    actions,
    more,
    lead,
    showExpected = true,
    field: sharedField,
    onField,
}) {
    const [ownField, setOwnField] = useState(null); // shown as text; null: the answer's, else the first
    // Given a field and onField, the choice is shared with other cards (the examples).
    const field = onField ? sharedField : ownField;
    const setField = onField || setOwnField;
    const [expanded, setExpanded] = useState(false);
    const busy = result?.state === 'queued' || result?.state === 'running';
    const summary = <RunSummary target={target} result={result} text={text} showExpected={showExpected} lead={lead} />;
    const [folded, setFolded] = useStoredState(`aoc-workbench-sections-${target.id}`, {});
    const sections = useMemo(
        () => ({
            io: !folded.io,
            table: !folded.table,
            toggle: (section) => setFolded((f) => ({ ...f, [section]: !f[section] })),
        }),
        [folded, setFolded],
    );
    return (
        <Sections.Provider value={sections}>
            <FoldCard
                id={target.id}
                aria-label={target.label}
                title={target.label}
                info={<RunSummary target={target} result={result} text={text} showExpected inline />}
                actions={
                    <>
                        {actions}
                        {more}
                        <TextButton label="Expand" onClick={() => setExpanded(true)} />
                    </>
                }
                always={
                    busy ? (
                        <TextButton label="Cancel" onClick={() => onCancel(target)} />
                    ) : (
                        <TextButton
                            label="Run"
                            disabled={!target.available}
                            title={target.available ? undefined : target.why}
                            onClick={() => onRun(target)}
                        />
                    )
                }
            >
                {summary}
                <Sides>
                    {input}
                    <Output result={result} field={field} onField={setField} />
                </Sides>
                {hasTable(result) && (
                    <TableArea>
                        <Results result={result} />
                    </TableArea>
                )}
                <ExpandedModal
                    open={expanded}
                    onClose={() => setExpanded(false)}
                    title={`${target.label} · ${target.file}`}
                    summary={summary}
                    inputText={inputText}
                    result={result}
                    field={field}
                    onField={setField}
                />
            </FoldCard>
        </Sections.Provider>
    );
}

/** Your input: fetch it once (Advent of Code asks for that), then see it. */
function InputSide({ year, day, input, onInput, text, textError }) {
    const { io } = useContext(Sections);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const info = input.data;

    const fetchInput = async () => {
        setBusy(true);
        setError(null);
        try {
            onInput(await downloadInput(year, day));
        } catch (e) {
            setError(e.message);
        } finally {
            setBusy(false);
        }
    };

    let body = null;
    if (input.loading && !info) {
        body = <WaitSpinner />;
    } else if (input.error) {
        body = <Message type="error">{input.error.message}</Message>;
    } else if (!info.exists) {
        body = (
            <div>
                <TextButton
                    primary
                    label={busy ? 'Fetching…' : 'Fetch input'}
                    disabled={busy}
                    onClick={fetchInput}
                />
            </div>
        );
    } else if (!io) {
        body = null;
    } else if (text == null) {
        body = !textError && <WaitSpinner />;
    } else {
        body = (
            <Box>
                <Pre>{text}</Pre>
            </Box>
        );
    }
    return (
        <Side>
            <SideHeader>
                <SectionLabel section="io">Input</SectionLabel>
                {info?.exists && <Small>{info.lines.toLocaleString()} lines</Small>}
            </SideHeader>
            {body}
            {(error || textError) && <Message type="error">{error || textError}</Message>}
        </Side>
    );
}

// The text of your input, once it exists (api.js keeps it for the rest of the page's life).
function useInputText(year, day, exists) {
    const [texts, setTexts] = useState({}); // `${year}-${day}` -> text
    const [error, setError] = useState(null);
    const id = `${year}-${day}`;
    useEffect(() => {
        if (!exists || texts[id] !== undefined) {
            return undefined;
        }
        let active = true;
        setError(null);
        let timer;
        const load = (attempt) =>
            getInputText(year, day).then(
                (value) => active && setTexts((t) => ({ ...t, [id]: value })),
                (e) => {
                    // The download may still be finishing; try again a few times before giving up.
                    if (active && attempt < 5) {
                        timer = setTimeout(() => load(attempt + 1), 1000);
                    } else if (active) {
                        setError(e.message);
                    }
                }
            );
        load(0);
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [exists, id, year, day, texts]);
    return { text: texts[id], error };
}

/** An example's input, editable; rendered inside its RunCard, so it folds with the output. */
function ExampleInput({ value, onChange, error }) {
    const { io } = useContext(Sections);
    const lines = value.split('\n').length;
    return (
        <Side>
            <SideHeader>
                <SectionLabel section="io">Input</SectionLabel>
            </SideHeader>
            {io && (
                <InputArea
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    rows={Math.min(Math.max(lines, 3), LINES)}
                    spellCheck={false}
                    aria-label="Example input"
                />
            )}
            {error && <Message type="error">{error}</Message>}
        </Side>
    );
}

/**
 * An example: its answers and input are editable, next to the latest run's output. A new one
 * isn't saved (or runnable) until Save.
 */
function ExampleCard({
    year,
    day,
    part,
    example,
    target,
    result,
    text,
    onRun,
    onCancel,
    onSaved,
    onDeleted,
    onDiscard,
    outputField,
    onOutputField,
}) {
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
    const { parts } = example;
    const body = { input: draft.input, part1: draft.part1 || null, part2: draft.part2 || null, parts };
    const save = () =>
        act(async () =>
            onSaved(isNew ? await createExample(year, day, body) : await saveExample(year, day, example.n, body)),
        );
    // Saves the parts alone, leaving unsaved edits to the input and answers as they are.
    const setParts = (next) =>
        act(async () =>
            onSaved(
                await saveExample(year, day, example.n, {
                    input: example.input,
                    part1: example.part1,
                    part2: example.part2,
                    parts: next,
                }),
            ),
        );
    const other = 3 - part;
    const remove = () =>
        isNew
            ? onDiscard()
            : act(async () => {
                  await deleteExample(year, day, example.n);
                  onDeleted();
              });
    const field =
        (key) =>
        (e, { value }) =>
            setDraft((d) => ({ ...d, [key]: value }));
    const expectedKey = `part${part}`;
    const id = `ex-${example.key}-expected`;

    // Expected answer for the part being solved; Save appears only once something changed.
    const lead = (
        <>
            <Muted as="label" htmlFor={id}>
                Expected
            </Muted>
            <Answer>
                <Text
                    inputId={id}
                    value={draft[expectedKey] || ''}
                    onChange={field(expectedKey)}
                    placeholder={`part ${part}`}
                />
            </Answer>
            {dirty && (
                <TextButton
                    primary
                    label={busy ? 'Saving…' : 'Save'}
                    disabled={busy || !draft.input.trim()}
                    onClick={save}
                />
            )}
            {isNew && <TextButton label="Discard" disabled={busy} onClick={remove} />}
        </>
    );
    const more = (
        <Dropdown toggle={<TextButton label="..." aria-label="More actions" />}>
            <Menu>
                {partsOn(year, day) === 1 ? null : parts.includes(other) ? (
                    <Menu.Item onClick={() => setParts([other])} disabled={busy}>
                        Use for part {other} only
                    </Menu.Item>
                ) : (
                    <Menu.Item onClick={() => setParts([1, 2])} disabled={busy}>
                        Use for part {other} too
                    </Menu.Item>
                )}
                <Menu.Item onClick={remove} disabled={busy}>
                    <span style={{ color: AOC.red }}>Delete example</span>
                </Menu.Item>
            </Menu>
        </Dropdown>
    );
    const input = (
        <ExampleInput
            value={draft.input}
            onChange={(value) => setDraft((d) => ({ ...d, input: value }))}
            error={error}
        />
    );

    if (isNew) {
        return (
            <Panel aria-label="New example">
                <Header>
                    <strong>New example</strong>
                </Header>
                <Summary>{lead}</Summary>
                <Sides>{input}</Sides>
            </Panel>
        );
    }
    return (
        <RunCard
            target={target}
            result={result}
            text={text}
            onRun={onRun}
            onCancel={onCancel}
            lead={lead}
            more={more}
            input={input}
            inputText={draft.input}
            showExpected={false}
            field={outputField}
            onField={onOutputField}
        />
    );
}

let nextKey = 0;

/** New, unsaved examples for the day; they're dropped when the day changes. */
export function useExampleDrafts(year, day) {
    const [drafts, setDrafts] = useState([]);
    const lastDay = useRef(`${year}-${day}`);
    if (lastDay.current !== `${year}-${day}`) {
        lastDay.current = `${year}-${day}`;
        if (drafts.length) {
            setDrafts([]);
        }
    }
    const add = useCallback((value, parts) => {
        nextKey += 1;
        setDrafts((d) => [...d, { key: `new-${nextKey}`, n: null, input: value, part1: null, part2: null, parts }]);
    }, []);
    const discard = useCallback((key) => setDrafts((d) => d.filter((x) => x.key !== key)), []);
    return { drafts, add, discard };
}

/** The other part's examples, hidden from this part; a click uses one for this part too. */
function OtherExamples({ year, day, part, examples, onSaved }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const others = (examples.data || []).filter((x) => !isForPart(x, part));
    if (!others.length || partsOn(year, day) === 1) {
        return null;
    }
    const use = async (example) => {
        setBusy(true);
        setError(null);
        try {
            const { input, part1, part2 } = example;
            onSaved(await saveExample(year, day, example.n, { input, part1, part2, parts: [1, 2] }));
        } catch (e) {
            setError(e.message);
        } finally {
            setBusy(false);
        }
    };
    return (
        <Toolbar style={{ marginBottom: variables.spacingMedium }}>
            <Muted>Part {3 - part} only:</Muted>
            {others.map((x) => (
                <TextButton
                    key={x.n}
                    label={`+ Example ${x.n}`}
                    title={`Use for part ${part} too:\n${x.input.split('\n', 3).join('\n')}`}
                    disabled={busy}
                    onClick={() => use(x)}
                />
            ))}
            {error && <ErrorText>{error}</ErrorText>}
        </Toolbar>
    );
}

/** Your input and each example, with the latest run's result and output next to each input. */
export default function RunsPanel({ year, day, part, runner, text, input, onInput, examples, drafts, answers, onSubmitted }) {
    const saved = (draftKey) => (example) => {
        if (draftKey) {
            drafts.discard(draftKey);
        }
        examples.setData((list) =>
            [...(list || []).filter((x) => x.n !== example.n), example].sort((a, b) => a.n - b.n),
        );
    };
    const deleted = (n) => () => examples.setData((list) => (list || []).filter((x) => x.n !== n));

    const [own, ...exampleTargets] = runner.targets;
    const ownText = useInputText(year, day, !!input.data?.exists);
    // The output field picked on one example is shown on all of them.
    const [exampleField, setExampleField] = useState(null);

    return (
        <Submit.Provider value={{ year, day, part, log: answers, onSubmitted }}>
            <RunCard
                target={own}
                result={runner.resultOf(own)}
                text={text}
                onRun={runner.run}
                onCancel={runner.cancel}
                inputText={ownText.text}
                input={
                    <InputSide
                        year={year}
                        day={day}
                        input={input}
                        onInput={onInput}
                        text={ownText.text}
                        textError={ownText.error}
                    />
                }
            />
            {examples.loading && !examples.data && <WaitSpinner />}
            {examples.error && (
                <Message type={examples.error.code === 'locked' ? 'info' : 'error'}>{examples.error.message}</Message>
            )}
            {exampleTargets.map((target) => (
                <ExampleCard
                    key={target.id}
                    year={year}
                    day={day}
                    part={part}
                    example={{ ...target.example, key: `n-${target.example.n}` }}
                    target={target}
                    result={runner.resultOf(target)}
                    text={text}
                    onRun={runner.run}
                    onCancel={runner.cancel}
                    onSaved={saved(null)}
                    onDeleted={deleted(target.example.n)}
                    outputField={exampleField}
                    onOutputField={setExampleField}
                />
            ))}
            {drafts.drafts.map((example) => (
                <ExampleCard
                    key={example.key}
                    year={year}
                    day={day}
                    part={part}
                    example={example}
                    onSaved={saved(example.key)}
                    onDiscard={() => drafts.discard(example.key)}
                />
            ))}
            {!exampleTargets.length && !drafts.drafts.length && examples.data && (
                <Message type="info">
                    No examples for part {part} yet. Hover over a code block in the puzzle to add it as one.
                </Message>
            )}
            <OtherExamples year={year} day={day} part={part} examples={examples} onSaved={saved(null)} />
            <div>
                <TextButton label="+ New example" onClick={() => drafts.add('', [part])} />
            </div>
        </Submit.Provider>
    );
}
