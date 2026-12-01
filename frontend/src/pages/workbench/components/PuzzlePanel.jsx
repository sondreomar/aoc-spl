import React, { useRef, useState } from 'react';
import styled, { css } from 'styled-components';
import Message from '@splunk/react-ui/Message';
import WaitSpinner from '@splunk/react-ui/WaitSpinner';
import { variables } from '@splunk/themes';
import { createExample, deleteExample } from '../api';
import FoldCard from './FoldCard';
import { PUZZLE_ATTR } from './RunsPanel';
import { AOC, MONO, glow } from '../aoc';
import { Stars, TextButton } from './layout';

// The site's inline code: a small dark box behind the text.
const inlineCode = css`
    code {
        position: relative;
        display: inline-block;
        z-index: 0;
        font-family: ${MONO};
        font-weight: 300;
    }
    code::before {
        z-index: -1;
        content: '';
        position: absolute;
        left: -2px;
        right: -2px;
        top: 3px;
        bottom: 0;
        border: 1px solid ${AOC.border};
        background: ${AOC.code};
    }
`;

// As on adventofcode.com (its style.css): light monospace text, white glowing emphasis, green
// links, inline code in small dark boxes, white part headings.
const Article = styled.article`
    font-family: ${MONO};
    font-weight: 300;
    line-height: 1.45;
    color: ${AOC.text};
    &:first-child > h2:first-child {
        display: none; /* the card's title already says it */
    }
    h2 {
        font-size: 1em;
        font-weight: normal;
        color: ${AOC.white};
        margin: ${variables.spacingMedium} 0;
    }
    & + & h2,
    p + & h2 {
        margin-top: 2.4em;
    }
    p,
    ul {
        margin: 0 0 ${variables.spacingMedium};
    }
    a {
        color: ${AOC.link};
        text-decoration: none;
        &:hover,
        &:focus {
            color: ${AOC.linkHover};
        }
    }
    em {
        font-style: normal;
        color: ${AOC.white};
        text-shadow: ${glow(AOC.white)};
    }
    ${inlineCode}
    pre {
        font-family: ${MONO};
        background: ${AOC.code};
        border: 1px solid ${AOC.border};
        padding: ${variables.spacingSmall};
        overflow-x: auto;
        line-height: 1.3;
    }
    pre code::before {
        display: none;
    }
    span[title] {
        text-decoration: underline dotted;
    }
    .quiet {
        opacity: 0.5;
    }
    em.star {
        color: ${AOC.gold};
        text-shadow: ${glow(AOC.gold)};
    }
`;

// The site leaves a blank line before answers and before part two.
const Answer = styled.p`
    margin-top: 2.4em;
    font-family: ${MONO};
    font-weight: 300;
    color: ${AOC.text};
    ${inlineCode}
`;

// The card's title is the puzzle's, glowing green like the site's header.
const PuzzleTitle = styled.span`
    font-family: ${MONO};
    font-weight: 400;
    color: ${AOC.green};
    text-shadow: 0 0 2px ${AOC.green}, ${glow(AOC.green)};
`;

const Complete = styled.p`
    font-family: ${MONO};
    font-weight: 300;
    color: ${AOC.gold};
    text-shadow: ${glow(AOC.gold)};
`;

const Wrapper = styled.div`
    position: relative;
`;

const BlockButton = styled.div`
    position: absolute;
    z-index: 1;
`;

const trimEnd = (text) => text.replace(/\n+$/, '');

/**
 * While the pointer is over a code block, a button on its top right adds the block as an example,
 * or, if an example already has that text, names it and removes it.
 */
function useCodeBlockButton({ year, day, examples }) {
    const wrapper = useRef(null);
    const [hovered, setHovered] = useState(null); // { text, top, right }
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    const onMouseOver = (e) => {
        if (e.target.closest('[data-block-button]')) {
            return;
        }
        const pre = e.target.closest('pre');
        if (!pre || !wrapper.current) {
            setHovered(null);
            return;
        }
        const outer = wrapper.current.getBoundingClientRect();
        const box = pre.getBoundingClientRect();
        setHovered({ text: trimEnd(pre.textContent), top: box.top - outer.top + 4, right: outer.right - box.right + 4 });
    };

    const existing = hovered && (examples.data || []).find((x) => trimEnd(x.input) === hovered.text);
    const toggle = async () => {
        setBusy(true);
        setError(null);
        try {
            if (existing) {
                await deleteExample(year, day, existing.n);
                examples.setData((list) => (list || []).filter((x) => x.n !== existing.n));
            } else {
                const example = await createExample(year, day, { input: hovered.text, part1: null, part2: null });
                examples.setData((list) => [...(list || []), example].sort((a, b) => a.n - b.n));
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    const button = hovered && examples.data && (
        <BlockButton data-block-button style={{ top: hovered.top, right: hovered.right }}>
            <TextButton
                solid primary={!existing}
                label={existing ? `Example ${existing.n} ✕` : '+ Add as example'}
                title={existing ? `Remove Example ${existing.n} from the examples` : 'Add this code block as an example'}
                disabled={busy}
                onClick={toggle}
            />
        </BlockButton>
    );
    return { wrapper, onMouseOver, onMouseLeave: () => setHovered(null), button, error };
}

/**
 * The puzzle text and your answers, in a card that folds to its answers. `articles`: the puzzle's
 * parts, sanitized by cleanArticle (puzzle.js).
 */
export default function PuzzlePanel({ year, day, puzzle, articles, onRefresh, examples }) {
    const answers = puzzle.data?.answers || [];
    const blocks = useCodeBlockButton({ year, day, examples });

    // As on the site: after the first answer while part two is open, after the second once both are.
    const complete = (i) => {
        if (i === 0 && answers.length === 1) {
            return <Complete>The first half of this puzzle is complete! It provides one gold star: *</Complete>;
        }
        if (i === 1 && answers.length === 2) {
            return <Complete>Both parts of this puzzle are complete! They provide two gold stars: **</Complete>;
        }
        return null;
    };

    let body;
    if (puzzle.loading && !puzzle.data) {
        body = <WaitSpinner size="medium" />;
    } else if (puzzle.error) {
        body = <Message type={puzzle.error.code === 'locked' ? 'info' : 'error'}>{puzzle.error.message}</Message>;
    } else {
        body = articles.map((article, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <React.Fragment key={i}>
                <Article dangerouslySetInnerHTML={{ __html: article.html }} />
                {answers[i] != null && (
                    <Answer>
                        Your puzzle answer was <code>{answers[i]}</code>.
                    </Answer>
                )}
                {complete(i)}
            </React.Fragment>
        ));
    }

    return (
        <FoldCard
            id="puzzle"
            title={
                <PuzzleTitle>
                    {puzzle.data?.title ? `--- Day ${day}: ${puzzle.data.title} ---` : `Day ${day}`}{' '}
                    <Stars n={answers.length} />
                </PuzzleTitle>
            }
            aria-label="Puzzle"
            actions={
                <TextButton
                    label={puzzle.loading && puzzle.data ? 'Refreshing…' : 'Refresh'}
                    disabled={puzzle.loading}
                    onClick={onRefresh}
                />
            }
            {...{ [PUZZLE_ATTR]: true }}
        >
            <Wrapper ref={blocks.wrapper} onMouseOver={blocks.onMouseOver} onMouseLeave={blocks.onMouseLeave}>
                {body}
                {blocks.button}
            </Wrapper>
            {blocks.error && <Message type="error">{blocks.error}</Message>}
            {puzzle.data && answers.length === 1 && articles.length === 1 && (
                <Message type="info">Part 2 appears after you solve part 1. Refresh to load it.</Message>
            )}
        </FoldCard>
    );
}
