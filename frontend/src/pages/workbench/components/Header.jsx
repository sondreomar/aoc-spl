import React, { useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import Chip from '@splunk/react-ui/Chip';
import Dropdown from '@splunk/react-ui/Dropdown';
import Menu from '@splunk/react-ui/Menu';
import Message from '@splunk/react-ui/Message';
import Modal from '@splunk/react-ui/Modal';
import P from '@splunk/react-ui/Paragraph';
import Select from '@splunk/react-ui/Select';
import Text from '@splunk/react-ui/Text';
import { variables } from '@splunk/themes';
import { deleteToken, saveToken } from '../api';
import { daysInYear, isUnlocked, pad, years } from '../dates';
import { Stars, TextButton } from './layout';
import { AOC, MONO, glow } from '../aoc';

const Bar = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: ${variables.spacingSmall};
    padding: ${variables.spacingSmall} ${variables.spacingMedium};
    border-bottom: 1px solid ${AOC.border};
    background: ${AOC.background};
`;

// Like the site's header: "Advent of Code" over the year, written as a bit of code that changes
// every time (its "{'year':2025}", "/*2025*/", "<y>2025</y>", ...).
const YEAR_CODE = [
    ["{'year':", '}'],
    ['/*', '*/'],
    ['<y>', '</y>'],
    ['0xffff&', ''],
    ['sub y{', '}'],
    ['/^', '$/'],
    ['λy.', ''],
    ['$year=', ';'],
    ['var y=', ';'],
    ['//', ''],
    ['0x0000|', ''],
    ['y(', ')'],
];

// As the site's header (style.css "header h1"): light, glowing green, the year's code dimmed.
const Brand = styled.div`
    display: flex;
    flex-direction: column;
    line-height: 1.15;
    font-family: ${MONO};
    font-weight: 300;
    margin-right: ${variables.spacingSmall};
    white-space: nowrap;
`;

const BrandName = styled.span`
    color: ${AOC.green};
    text-shadow: 0 0 2px ${AOC.green}, ${glow(AOC.green)};
`;

const BrandYear = styled.span`
    padding-left: 1.5em;
    color: ${AOC.green};
    text-shadow: 0 0 2px ${AOC.green}, ${glow(AOC.green)};
    i {
        font-style: normal;
        opacity: 0.33;
    }
`;

// Your name as on the site: plain text, your stars in gold; it opens the account menu.
const User = styled.button`
    padding: 0 2px;
    border: none;
    background: none;
    font-family: ${MONO};
    font-weight: 300;
    font-size: inherit;
    color: ${AOC.text};
    cursor: pointer;
    white-space: nowrap;
    &:hover,
    &:focus-visible {
        color: ${AOC.white};
        outline: none;
    }
`;

const Quiet = styled.span`
    opacity: 0.5;
    font-family: ${MONO};
`;

const Gold = styled.span`
    color: ${AOC.gold};
    font-family: ${MONO};
`;


const SiteLink = styled.a`
    font-family: ${MONO};
    font-weight: 300;
    color: ${AOC.link};
    text-decoration: none;
    white-space: nowrap;
    &:hover,
    &:focus {
        color: ${AOC.linkHover};
    }
`;

const Spacer = styled.div`
    flex: 1;
`;

function TokenModal({ open, onClose, onSaved }) {
    const [token, setToken] = useState('');
    const [error, setError] = useState(null);
    const [saving, setSaving] = useState(false);
    const returnFocus = useRef(null);

    const submit = async () => {
        setSaving(true);
        setError(null);
        try {
            const session = await saveToken(token);
            setToken('');
            onSaved(session);
        } catch (e) {
            setError(e.message);
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal open={open} onRequestClose={onClose} returnFocus={returnFocus} style={{ width: 560 }}>
            <Modal.Header title="Advent of Code session token" onRequestClose={onClose} />
            <Modal.Body>
                <P>
                    Paste the value of the <code>session</code> cookie from a logged-in browser on adventofcode.com
                    (developer tools → Application or Storage → Cookies). It&apos;s saved to{' '}
                    <code>~/.config/aocd/token</code> on the host.
                </P>
                <Text
                    type="password"
                    passwordVisibilityToggle
                    value={token}
                    onChange={(e, { value }) => setToken(value)}
                    placeholder="session cookie"
                    autoComplete="off"
                />
                {error && <Message type="error">{error}</Message>}
            </Modal.Body>
            <Modal.Footer>
                <TextButton label="Cancel" onClick={onClose} />
                <TextButton primary label="Save" onClick={submit} disabled={!token.trim() || saving} />
            </Modal.Footer>
        </Modal>
    );
}

function SignOutModal({ open, onClose, onSignedOut }) {
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const returnFocus = useRef(null);
    const signOut = async () => {
        setBusy(true);
        setError(null);
        try {
            onSignedOut(await deleteToken());
        } catch (e) {
            setError(e.message);
        } finally {
            setBusy(false);
        }
    };
    return (
        <Modal open={open} onRequestClose={onClose} returnFocus={returnFocus} style={{ width: 480 }}>
            <Modal.Header title="Sign out of Advent of Code" onRequestClose={onClose} />
            <Modal.Body>
                <P>
                    This deletes the token file <code>~/.config/aocd/token</code> on the host, so other tools that read it
                    are signed out too. Puzzle text still works; inputs you already have are kept.
                </P>
                {error && <Message type="error">{error}</Message>}
            </Modal.Body>
            <Modal.Footer>
                <TextButton label="Cancel" onClick={onClose} />
                <TextButton danger label={busy ? 'Signing out…' : 'Sign out'} disabled={busy} onClick={signOut} />
            </Modal.Footer>
        </Modal>
    );
}

// Your Advent of Code login: a menu to change the token or sign out, or a button to set one.
function SessionStatus({ session, onTokenSaved, yearStars }) {
    const [modal, setModal] = useState(null); // 'token' | 'signout' | null
    const status = session.data?.status;
    let control;
    if (session.loading && !session.data) {
        control = <Chip>Checking login…</Chip>;
    } else if (session.error) {
        control = <Chip appearance="error">{session.error.message}</Chip>;
    } else if (status === 'ok') {
        // As on the site: the stars of the year you're looking at.
        const { name } = session.data.user;
        const stars = yearStars;
        control = (
            <Dropdown
                toggle={
                    <User type="button" aria-label="Account">
                        {name} {stars != null && <Gold>{stars}*</Gold>}
                    </User>
                }
            >
                <Menu>
                    <Menu.Item onClick={() => setModal('token')}>Change token</Menu.Item>
                    <Menu.Item onClick={() => setModal('signout')}>Sign out</Menu.Item>
                </Menu>
            </Dropdown>
        );
    } else {
        control = (
            <>
                <Chip appearance={status === 'expired' ? 'warning' : undefined}>
                    {status === 'expired' ? 'Session expired' : 'Not logged in'}
                </Chip>
                <TextButton label="Set token" onClick={() => setModal('token')} />
            </>
        );
    }
    const done = (data) => {
        setModal(null);
        onTokenSaved(data);
    };
    return (
        <>
            {control}
            <TokenModal open={modal === 'token'} onClose={() => setModal(null)} onSaved={done} />
            <SignOutModal open={modal === 'signout'} onClose={() => setModal(null)} onSignedOut={done} />
        </>
    );
}

export default function Header({
    year,
    pendingYear,
    day,
    onYear,
    onDay,
    stars = {},
    yearStars = {},
    session,
    onTokenSaved,
}) {
    const days = daysInYear(year);
    const unlocked = (d) => isUnlocked(year, d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const [before, after] = useMemo(() => YEAR_CODE[Math.floor(Math.random() * YEAR_CODE.length)], [year]);
    return (
        <Bar>
            <Brand>
                <BrandName>Advent of Code</BrandName>
                <BrandYear>
                    <i>{before}</i>
                    {year}
                    <i>{after}</i>
                </BrandYear>
            </Brand>
            <Select
                appearance="subtle"
                value={pendingYear ?? year}
                onChange={(e, { value }) => onYear(value)}
                aria-label="Year"
            >
                {years().map((y) => (
                    <Select.Option
                        key={y}
                        label={String(y)}
                        value={y}
                        endAdornment={
                            yearStars[y] ? (
                                <span>
                                    <Gold>{yearStars[y]}*</Gold> <Quiet>/ {daysInYear(y) * 2}*</Quiet>
                                </span>
                            ) : null
                        }
                    />
                ))}
            </Select>
            <TextButton label="<" aria-label="Previous day" disabled={day <= 1} onClick={() => onDay(day - 1)} />
            <Select
                appearance="subtle"
                value={day}
                onChange={(e, { value }) => onDay(value)}
                aria-label="Day"
            >
                {Array.from({ length: days }, (_, i) => i + 1).map((d) => (
                    <Select.Option
                        key={d}
                        label={`Day ${pad(d)}`}
                        value={d}
                        disabled={!unlocked(d)}
                        endAdornment={<Stars n={stars[d]} />}
                    />
                ))}
            </Select>
            <TextButton
                label=">"
                aria-label="Next day"
                disabled={day >= days || !unlocked(day + 1)}
                onClick={() => onDay(day + 1)}
            />
            <Spacer />
            <SiteLink href={`https://adventofcode.com/${year}/day/${day}`} target="_blank" rel="noopener noreferrer">
                [adventofcode.com]
            </SiteLink>
            <SessionStatus session={session} onTokenSaved={onTokenSaved} yearStars={yearStars[year]} />
        </Bar>
    );
}
