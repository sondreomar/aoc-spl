import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import Input from '@splunk/react-search/components/Input';
import fetchSearchBNFs from '@splunk/react-search/utils/searchBNFs';

// The server's searchbnf.conf, parsed once per page, so custom commands such as inputaoc are known.
let syntaxPromise;
const loadSyntax = () => {
    syntaxPromise = syntaxPromise || fetchSearchBNFs(true).catch(() => undefined);
    return syntaxPromise;
};

const Frame = styled.div`
    .ace_editor {
        font-size: 13px;
    }
`;

/**
 * Splunk's search bar editor (Ace with SPL highlighting and autocomplete), set up for multi-line
 * solutions: Enter inserts a newline instead of submitting, Ctrl/Cmd+S calls onSave and
 * Ctrl/Cmd+Enter calls onRun.
 */
export default function SplEditor({ value, onChange, onSave, onRun, enabled = true }) {
    const [syntax, setSyntax] = useState();
    const frame = useRef(null);
    const editor = useRef(null);
    const actions = useRef({ onSave, onRun });
    actions.current = { onSave, onRun };
    const current = useRef(value);
    current.current = value;

    useEffect(() => {
        let active = true;
        loadSyntax().then((s) => active && setSyntax(s));
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        // Ace keeps the editor on its container element.
        const ace = frame.current?.querySelector('.ace_editor')?.env?.editor;
        if (!ace) {
            return undefined;
        }
        editor.current = ace;
        ace.commands.addCommand({
            name: 'aocSave',
            bindKey: { win: 'Ctrl-S', mac: 'Command-S' },
            exec: () => actions.current.onSave?.(),
        });
        ace.commands.addCommand({
            name: 'aocRun',
            bindKey: { win: 'Ctrl-Enter', mac: 'Command-Enter' },
            exec: () => actions.current.onRun?.(),
        });
        return () => {
            ace.commands.removeCommands(['aocSave', 'aocRun']);
        };
    }, []);

    // Setting `value` fires change events too (Ace removes the old text, then inserts the new), so
    // the text is read once the update is done and only passed on if it differs: an edit.
    const handleChange = useCallback(() => {
        queueMicrotask(() => {
            const text = editor.current?.getValue();
            if (text !== undefined && text !== current.current) {
                onChange(text);
            }
        });
    }, [onChange]);
    const newline = useCallback(() => editor.current?.insert('\n'), []);

    return (
        <Frame ref={frame}>
            <Input
                value={value}
                onChange={handleChange}
                onEnter={newline}
                syntax={syntax}
                enabled={enabled}
                minLines={14}
                maxLines={40}
                showLineNumbers
                searchAssistant
                autoFormatPipes={false}
                ariaLabel="SPL solution"
                placeholder="| inputaoc YYYY-DD.txt ..."
            />
        </Frame>
    );
}
