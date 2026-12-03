import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled, { createGlobalStyle } from 'styled-components';
import { variables } from '@splunk/themes';
import { AOC, MONO } from '../aoc';
import Input from '@splunk/react-search/components/Input';
import fetchSearchBNFs from '@splunk/react-search/utils/searchBNFs';
import { toggleLineComments } from '../spl';

// The server's searchbnf.conf, parsed once per page, so custom commands such as inputaoc are known.
let syntaxPromise;
const loadSyntax = () => {
    syntaxPromise = syntaxPromise || fetchSearchBNFs(true).catch(() => undefined);
    return syntaxPromise;
};

const Frame = styled.div`
    .ace_editor {
        font-size: 13px;
        font-family: ${MONO} !important;
        background: ${AOC.code};
    }
    .ace_gutter {
        background: ${AOC.background};
        color: #4a4a66;
    }
    .ace_gutter-active-line {
        background: ${AOC.code};
        color: ${AOC.text};
    }
    .ace_comment {
        color: ${variables.contentColorMuted};
        font-style: italic;
    }
`;

// Ace adds the autocomplete popup and its tooltips to <body>, light by default.
const PopupStyle = createGlobalStyle`
    .ace_editor.ace_autocomplete,
    .ace_tooltip {
        background: ${variables.backgroundColorPopup};
        color: ${variables.contentColorDefault};
        border: 1px solid ${variables.borderColor};
        box-shadow: ${variables.overlayShadow};
    }
    .ace_editor.ace_autocomplete .ace_marker-layer .ace_active-line,
    .ace_editor.ace_autocomplete .ace_line-hover {
        background: ${variables.backgroundColorHover};
        border: none;
    }
    .ace_editor.ace_autocomplete .ace_completion-highlight {
        color: ${variables.accentColorPositive};
    }
`;

/**
 * Highlights ``` comments, which react-search's SPL mode doesn't: a ``` outside a string starts a
 * comment and the next ``` ends it, across lines too. Rebuilds the mode's tokenizer from its rules.
 */
function addCommentRule(session) {
    const mode = session.getMode();
    const rules = mode.$highlightRules?.getRules?.();
    const Tokenizer = mode.$tokenizer?.constructor ?? mode.getTokenizer().constructor;
    if (!rules || rules.aocComment) {
        return;
    }
    const enter = (state, stack) => {
        if (state !== 'start' || stack.length) {
            stack.unshift('aocComment', state);
        }
        return 'aocComment';
    };
    const leave = (state, stack) => {
        stack.shift();
        return stack.shift() || 'start';
    };
    Object.entries(rules)
        .filter(([state]) => !/quote/i.test(state)) // inside a string, ``` is just text
        .forEach(([, list]) => list.unshift({ token: 'comment', regex: '```', next: enter }));
    rules.aocComment = [
        { token: 'comment', regex: '```', next: leave },
        { token: 'comment', regex: '[^`]+|`' },
    ];
    mode.$tokenizer = new Tokenizer(rules);
    session.bgTokenizer.setTokenizer(mode.$tokenizer);
    session.bgTokenizer.start(0);
}

/**
 * Splunk's search bar editor (Ace with SPL highlighting, autocomplete on Ctrl+Space), set up for multi-line
 * solutions: Enter inserts a newline instead of submitting, `|` and `[` don't start new lines, Ctrl/Cmd+S
 * calls onSave, Ctrl/Cmd+Enter calls onRun, Shift+Enter calls onRunExamples and Ctrl/Cmd+/ comments
 * out the selected lines, as in Splunk's search bar (Ace matches the key's position, so it's Ctrl+' on
 * Nordic keyboards). When `doc` changes (another solution is shown), the undo history starts over, so
 * Ctrl+Z doesn't bring back the previous text.
 */
export default function SplEditor({ value, doc, onChange, onSave, onRun, onRunExamples, enabled = true }) {
    const [syntax, setSyntax] = useState();
    const frame = useRef(null);
    const editor = useRef(null);
    const actions = useRef({ onSave, onRun, onRunExamples });
    actions.current = { onSave, onRun, onRunExamples };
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
        ace.commands.addCommand({
            name: 'aocRunExamples',
            bindKey: { win: 'Shift-Enter', mac: 'Shift-Enter' },
            exec: () => actions.current.onRunExamples?.(),
        });
        ace.commands.addCommand({
            name: 'aocComment',
            bindKey: { win: 'Ctrl-/', mac: 'Command-/' },
            exec: (ed) => {
                const { session } = ed;
                const { start, end } = ed.getSelectionRange();
                const lines = session.getLines(start.row, end.row);
                toggleLineComments(lines).forEach((line, i) => {
                    const row = start.row + i;
                    session.replace({ start: { row, column: 0 }, end: { row, column: lines[i].length } }, line);
                });
            },
        });
        return () => {
            ace.commands.removeCommands(['aocSave', 'aocRun', 'aocRunExamples', 'aocComment']);
        };
    }, []);

    // Input sets the new value in its own effect, which runs before this one.
    useEffect(() => {
        editor.current?.session.getUndoManager().reset();
    }, [doc]);

    // react-search rebuilds the mode and turns autocomplete back on when the syntax loads, so this
    // runs after its effects (a child's run first). Autocomplete stays on Ctrl+Space only.
    useEffect(() => {
        const ace = editor.current;
        if (!ace) {
            return undefined;
        }
        const patch = () => addCommentRule(ace.session);
        patch();
        ace.session.on('changeMode', patch);
        const start = ace.commands.byName.startSplAutocomplete;
        if (start) {
            ace.setOptions({ enableSplLiveAutocompletion: false });
            ace.commands.addCommand(start);
        }
        return () => ace.session.off('changeMode', patch);
    }, [syntax]);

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
            <PopupStyle />
            <Input
                value={value}
                onChange={handleChange}
                onEnter={newline}
                syntax={syntax}
                enabled={enabled}
                minLines={14}
                showLineNumbers
                searchAssistant
                autoFormat={false}
                autoFormatPipes={false}
                ariaLabel="SPL solution"
                placeholder="| inputaoc YYYY-DD.txt ..."
            />
        </Frame>
    );
}
