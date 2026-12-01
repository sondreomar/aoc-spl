import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import Modal from '@splunk/react-ui/Modal';
import { variables } from '@splunk/themes';
import { submitAnswer } from '../api';
import { AOC, glow } from '../aoc';
import { blockReason, boundsText, formatWait, waitLeft } from '../guesses';
import { Mono, Muted, TextButton } from './layout';

const OUTCOMES = {
    correct: "That's the right answer!",
    wrong: 'Wrong',
    wait: 'Answered too recently',
    wrong_level: 'Already solved',
    unknown: 'Unexpected reply',
};
const HINTS = { high: 'too high', low: 'too low' };

const Reply = styled.p`
    font-weight: bold;
    color: ${(p) => (p.$ok ? AOC.green : variables.contentColorNegative)};
    text-shadow: ${(p) => (p.$ok ? glow(AOC.green) : 'none')};
`;

const Guesses = styled.table`
    border-spacing: ${variables.spacingSmall} 2px;
    margin-left: -${variables.spacingSmall};
`;

const short = (answer) => (answer.length > 24 ? `${answer.slice(0, 24)}…` : answer);

const outcomeText = (g) => `${OUTCOMES[g.outcome] || g.outcome}${g.hint ? `: ${HINTS[g.hint]}` : ''}`;

// Re-renders every second while `active`, for countdowns.
function useTick(active) {
    const [, setTick] = useState(0);
    useEffect(() => {
        if (!active) {
            return undefined;
        }
        const timer = setInterval(() => setTick((t) => t + 1), 1000);
        return () => clearInterval(timer);
    }, [active]);
}

/**
 * [Submit X] for your input's answer: a confirm dialog with your earlier guesses for the part, then
 * Advent of Code's reply. `log` is GET aoc/answers; `onSubmitted` gets the POST's reply. Without
 * `showButton` only the dialog is kept, e.g. while it shows the reply that answered the part.
 */
export default function SubmitAnswer({ year, day, part, answer, log, onSubmitted, showButton = true }) {
    const [open, setOpen] = useState(false);
    const [sending, setSending] = useState(false);
    const [reply, setReply] = useState(null);
    const [error, setError] = useState(null);
    const returnFocus = useRef(null);
    const waiting = waitLeft(log) > 0;
    useTick(waiting);
    const blocked = blockReason(answer, part, log);
    const guesses = (log?.guesses || []).filter((g) => g.part === part);
    const bounds = boundsText(log?.parts?.[part]);

    const close = () => {
        setOpen(false);
        setReply(null);
        setError(null);
    };
    const send = () => {
        setSending(true);
        setError(null);
        submitAnswer(year, day, part, answer)
            .then((r) => {
                setReply(r);
                onSubmitted(r);
            }, setError)
            .finally(() => setSending(false));
    };

    return (
        <>
            {showButton && (
                <TextButton
                    ref={returnFocus}
                    primary
                    label={waiting ? `Submit in ${formatWait(waitLeft(log))}` : `Submit ${short(answer)}`}
                    disabled={!!blocked}
                    title={blocked || `Send ${answer} to adventofcode.com as part ${part}'s answer`}
                    onClick={() => setOpen(true)}
                />
            )}
            <Modal open={open} onRequestClose={close} returnFocus={returnFocus} style={{ width: 480 }}>
                <Modal.Header title={`Submit part ${part === 1 ? 'one' : 'two'}`} onRequestClose={close} />
                <Modal.Body>
                    <p>
                        Answer: <Mono>{answer}</Mono>
                    </p>
                    {bounds && <p>From your guesses, the answer is {bounds}.</p>}
                    {guesses.length > 0 && (
                        <Guesses>
                            <tbody>
                                {guesses.map((g) => (
                                    <tr key={g.time + g.answer}>
                                        <td>
                                            <Mono>{short(g.answer)}</Mono>
                                        </td>
                                        <td>{outcomeText(g)}</td>
                                        <td>
                                            <Muted>{new Date(g.time).toLocaleString()}</Muted>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </Guesses>
                    )}
                    {reply?.outcome === 'correct' && <Reply $ok>{reply.message}</Reply>}
                    {reply && reply.outcome !== 'correct' && (
                        <>
                            <Reply>
                                {outcomeText(reply)}
                                {reply.wait_seconds ? ` · wait ${formatWait(reply.wait_seconds * 1000)}` : ''}
                            </Reply>
                            <Muted>{reply.message}</Muted>
                        </>
                    )}
                    {error && <Reply>{error.message}</Reply>}
                </Modal.Body>
                <Modal.Footer>
                    <TextButton label={reply ? 'Close' : 'Cancel'} onClick={close} />
                    {!reply && (
                        <TextButton
                            primary
                            label={sending ? 'Submitting…' : 'Submit'}
                            disabled={sending || !!blocked}
                            title={blocked || undefined}
                            onClick={send}
                        />
                    )}
                </Modal.Footer>
            </Modal>
        </>
    );
}
