import React, { useRef, useState } from 'react';
import styled from 'styled-components';
import Button from '@splunk/react-ui/Button';
import Chip from '@splunk/react-ui/Chip';
import Link from '@splunk/react-ui/Link';
import Message from '@splunk/react-ui/Message';
import Modal from '@splunk/react-ui/Modal';
import P from '@splunk/react-ui/Paragraph';
import Select from '@splunk/react-ui/Select';
import Text from '@splunk/react-ui/Text';
import { variables } from '@splunk/themes';
import { saveToken } from '../api';
import { daysInYear, isUnlocked, pad, years } from '../dates';

const Bar = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: ${variables.spacingSmall};
    padding: ${variables.spacingSmall} ${variables.spacingMedium};
    border-bottom: 1px solid ${variables.borderColor};
    background: ${variables.backgroundColorSection};
`;

const Title = styled.div`
    flex: 1;
    min-width: 12em;
    font-size: ${variables.fontSizeLarge};
    color: ${variables.contentColorActive};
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
                <Button appearance="secondary" label="Cancel" onClick={onClose} />
                <Button appearance="primary" label="Save" onClick={submit} disabled={!token.trim() || saving} />
            </Modal.Footer>
        </Modal>
    );
}

function SessionStatus({ session, onTokenSaved }) {
    const [open, setOpen] = useState(false);
    const status = session.data?.status;
    let chip;
    if (session.loading && !session.data) {
        chip = <Chip>Checking login…</Chip>;
    } else if (session.error) {
        chip = <Chip appearance="error">{session.error.message}</Chip>;
    } else if (status === 'ok') {
        const { name, stars } = session.data.user;
        chip = <Chip appearance="success">{stars == null ? name : `${name} · ${stars}★`}</Chip>;
    } else if (status === 'expired') {
        chip = <Chip appearance="warning">Session expired</Chip>;
    } else {
        chip = <Chip>Not logged in</Chip>;
    }
    return (
        <>
            {chip}
            <Button
                appearance={status === 'ok' ? 'subtle' : 'secondary'}
                label={status === 'ok' ? 'Change token' : 'Set token'}
                onClick={() => setOpen(true)}
            />
            <TokenModal
                open={open}
                onClose={() => setOpen(false)}
                onSaved={(data) => {
                    setOpen(false);
                    onTokenSaved(data);
                }}
            />
        </>
    );
}

export default function Header({ year, day, onYear, onDay, title, session, onTokenSaved }) {
    const days = daysInYear(year);
    const unlocked = (d) => isUnlocked(year, d);
    return (
        <Bar>
            <Select value={year} onChange={(e, { value }) => onYear(value)} aria-label="Year">
                {years().map((y) => (
                    <Select.Option key={y} label={String(y)} value={y} />
                ))}
            </Select>
            <Button
                appearance="subtle"
                label="‹"
                aria-label="Previous day"
                disabled={day <= 1}
                onClick={() => onDay(day - 1)}
            />
            <Select value={day} onChange={(e, { value }) => onDay(value)} aria-label="Day">
                {Array.from({ length: days }, (_, i) => i + 1).map((d) => (
                    <Select.Option key={d} label={`Day ${pad(d)}`} value={d} disabled={!unlocked(d)} />
                ))}
            </Select>
            <Button
                appearance="subtle"
                label="›"
                aria-label="Next day"
                disabled={day >= days || !unlocked(day + 1)}
                onClick={() => onDay(day + 1)}
            />
            <Title>
                {title ? `--- Day ${day}: ${title} ---` : `Day ${day}`}{' '}
                <Link to={`https://adventofcode.com/${year}/day/${day}`} openInNewContext>
                    adventofcode.com
                </Link>
            </Title>
            <SessionStatus session={session} onTokenSaved={onTokenSaved} />
        </Bar>
    );
}
