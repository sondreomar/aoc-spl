import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled, { createGlobalStyle } from 'styled-components';
import { downloadInput, getAnswers, getEvents, getExamples, getInput, getPuzzle, getSession, getSolutions, getStars } from './api';
import { AOC, AocFonts, MONO } from './aoc';
import { daysInYear, FIRST_YEAR, isUnlocked, latestDay, latestYear } from './dates';
import { useLoad, useStoredState, useUrlState } from './hooks';
import { cleanArticle } from './puzzle';
import Header from './components/Header';
import PuzzlePanel from './components/PuzzlePanel';
import RunsPanel, { useExampleDrafts } from './components/RunsPanel';
import SolutionPanel from './components/SolutionPanel';
import Split from './components/Split';
import { ColumnScroll } from './components/layout';
import { useRunner, useSolution } from './solution';

// react-page's fixed layout makes the nav container fill the body, which only works when the body is
// a full-height flex column (the modern nav doesn't make it one).
const FixedBody = createGlobalStyle`
    body {
        display: flex;
        flex-direction: column;
        height: 100vh;
        overflow: hidden;
    }
    /* Pickers (year, day, variant) as green text like the site's header links, without a box. */
    /* Repeated attributes outweigh the toolkit's own button classes. */
    button[data-select-appearance='subtle'][role='combobox'][aria-haspopup] {
        font-family: ${MONO};
        font-weight: 300;
        font-size: 16px;
        color: ${AOC.link};
        padding-left: 4px;
        padding-right: 4px;
        &:hover,
        &[aria-expanded='true'] {
            color: ${AOC.linkHover};
            background: none;
        }
        /* No blue focus ring (focus comes back here when the menu closes); keyboard focus is
           shown like the site's links instead. */
        &:focus {
            box-shadow: none;
        }
        &:focus-visible {
            color: ${AOC.linkHover};
            text-decoration: underline;
        }
        * {
            color: inherit;
            font-size: inherit;
        }
    }
    /* Dropdown menus (they open in a layer on <body>) in the site's colours. */
    [data-test='popover'] [class*='PopoverStyles__StyledContent'],
    [data-test='popover'] [data-test='results-menu'],
    [data-test='popover'] [data-test='menu'] {
        background: ${AOC.panel};
    }
    [data-test='popover'] [class*='PopoverStyles__StyledContent'] {
        border: 1px solid ${AOC.border};
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
    }
    [data-test='popover'] [data-test='menu'] {
        font-family: ${MONO};
        color: ${AOC.text};
        [role='option'],
        [role='menuitem'] {
            color: ${AOC.text};
            font-family: ${MONO};
            font-weight: 300;
            box-shadow: none;
            outline: none;
            &:hover,
            &:focus,
            &:focus-visible {
                background: ${AOC.code};
                color: ${AOC.linkHover};
                box-shadow: none;
                outline: none;
            }
            &[aria-selected='true'] {
                color: ${AOC.green};
            }
            svg {
                color: ${AOC.green};
            }
        }
    }
    /* The year and day pickers without a caret, so the day sits centred between [<] and [>]. */
    [aria-label='Day'][data-select-appearance='subtle'] svg,
    [aria-label='Year'][data-select-appearance='subtle'] svg {
        display: none;
    }
    /* Scrollbars in the site's colours, thin. */
    * {
        scrollbar-width: thin;
        scrollbar-color: ${AOC.border} transparent;
    }
    *::-webkit-scrollbar {
        width: 10px;
        height: 10px;
    }
    *::-webkit-scrollbar-track,
    *::-webkit-scrollbar-corner {
        background: transparent;
    }
    *::-webkit-scrollbar-thumb {
        background: ${AOC.border};
        border: 2px solid transparent;
        border-radius: 5px;
        background-clip: padding-box;
        &:hover {
            background-color: #555570;
        }
    }
    *::-webkit-scrollbar-button {
        display: none;
    }
    /* A flex item grows to fit its content by default, so a long line in the editor would widen
       the whole page instead of scrolling. */
    [data-test='react-page-body'] {
        min-width: 0;
    }
`;

const Page = styled.div`
    display: flex;
    flex-direction: column;
    height: 100%;
    min-width: 0;
    background: ${AOC.background};
    color: ${AOC.text};
`;

const DEFAULT_YEAR = String(latestYear());
const isYear = (v) => /^\d{4}$/.test(v) && Number(v) >= FIRST_YEAR && Number(v) <= latestYear();
const isPart = (v) => v === '1' || v === '2';
const isVariant = (v) => /^[a-z0-9]+$/.test(v);

export default function App() {
    const [yearParam, setYearParam] = useUrlState('year', DEFAULT_YEAR, isYear);
    const year = Number(yearParam);
    const defaultDay = String(latestDay(year));
    const [dayParam, setDayParam] = useUrlState('day', defaultDay, (v) => {
        const d = Number(v);
        return /^\d{1,2}$/.test(v) && d >= 1 && d <= daysInYear(year) && isUnlocked(year, d);
    });
    const day = Number(dayParam);
    const [partParam, setPartParam] = useUrlState('part', '1', isPart);
    const part = Number(partParam);
    const [variant, setVariant] = useUrlState('variant', '', isVariant);

    const setDay = useCallback(
        (d) => {
            setDayParam(String(d));
            setVariant('');
        },
        [setDayParam, setVariant]
    );
    const setYear = useCallback(
        (y) => {
            setYearParam(String(y));
            setDayParam(String(latestDay(y)));
            setVariant('');
        },
        [setYearParam, setDayParam, setVariant]
    );
    const setPart = useCallback(
        (p) => {
            setPartParam(String(p));
            setVariant('');
        },
        [setPartParam, setVariant]
    );

    const session = useLoad((force) => getSession(force), []);
    const puzzle = useLoad((force) => getPuzzle(year, day, force), [year, day]);
    const input = useLoad(() => getInput(year, day), [year, day]);
    const examples = useLoad(() => getExamples(year, day), [year, day]);
    const solutions = useLoad(() => getSolutions(year), [year]);
    const answers = useLoad(() => getAnswers(year, day), [year, day]);

    // Fetch your input as soon as it's missing and you're logged in, once per day per page (the
    // backend downloads it at most once anyway; Advent of Code asks tools not to refetch).
    const fetchedInputs = useRef(new Set());
    const [downloading, setDownloading] = useState(null); // `${year}-${day}` while its input downloads
    const dayRef = useRef(null);
    dayRef.current = `${year}-${day}`;
    useEffect(() => {
        const key = `${year}-${day}`;
        if (input.data?.exists !== false || session.data?.status !== 'ok' || fetchedInputs.current.has(key)) {
            return;
        }
        fetchedInputs.current.add(key);
        setDownloading(key);
        downloadInput(year, day)
            .then(
                // Only if the day is still the one shown.
                (info) => dayRef.current === key && input.setData(info),
                () => {} // the input card still offers Fetch input, and shows the error then
            )
            .finally(() => setDownloading((k) => (k === key ? null : k)));
    }, [input.data, session.data, year, day, input]);
    // The backend spaces requests to adventofcode.com 3 s apart, so the day's puzzle and input go
    // first; stars wait until they're in (a load that never resolves keeps the last data).
    const dayLoaded = !puzzle.loading && !input.loading && downloading === null;
    // A refresh asked for while waiting is kept for when the load runs.
    const refreshLater = useRef(false);
    const later = (load) => (force) => {
        if (!dayLoaded) {
            refreshLater.current = refreshLater.current || !!force;
            return new Promise(() => {});
        }
        const refresh = force || refreshLater.current;
        return load(refresh);
    };
    useEffect(() => {
        if (dayLoaded) {
            refreshLater.current = false;
        }
    });
    const starsLoad = useLoad(
        later((force) => getStars(year, force)),
        [year, dayLoaded]
    );
    const events = useLoad(
        later((force) => getEvents(force)),
        [dayLoaded]
    );
    // The calendar is cached for a while; the puzzle's answers are fresher for the current day.
    const stars = useMemo(() => {
        const byDay = { ...(starsLoad.data?.stars || {}) };
        const answered = (puzzle.data?.answers || []).length;
        byDay[day] = Math.max(byDay[day] || 0, answered);
        return byDay;
    }, [starsLoad.data, puzzle.data, day]);

    const articles = useMemo(() => {
        const pageURL = `https://adventofcode.com/${year}/day/${day}`;
        return (puzzle.data?.parts || []).map((html) => cleanArticle(html, pageURL));
    }, [puzzle.data, year, day]);

    const solution = useSolution({ year, day, part, variant, onSaved: solutions.reload });
    const runner = useRunner({
        year,
        day,
        part,
        solution,
        input,
        examples,
        answers: puzzle.data?.answers || [],
    });

    const [width, setWidth] = useStoredState('aoc-workbench-side-width', null);
    const drafts = useExampleDrafts(year, day);

    const onTokenSaved = (data) => {
        session.setData(data);
        puzzle.reload(true);
        input.reload();
        starsLoad.reload(true);
        events.reload(true);
    };

    return (
        <Page>
            <FixedBody />
            <AocFonts />
            <Header
                year={year}
                day={day}
                onYear={setYear}
                onDay={setDay}
                stars={stars}
                yearStars={events.data?.stars}
                session={session}
                onTokenSaved={onTokenSaved}
            />
            <Split
                width={width}
                onWidth={setWidth}
                side={
                    <>
                        <ColumnScroll>
                            <PuzzlePanel
                                year={year}
                                day={day}
                                puzzle={puzzle}
                                articles={articles}
                                onRefresh={() => {
                                    puzzle.reload(true);
                                    starsLoad.reload(true);
                                    events.reload(true);
                                }}
                                examples={examples}
                            />
                            <RunsPanel
                                year={year}
                                day={day}
                                part={part}
                                runner={runner}
                                text={solution.text}
                                input={input}
                                onInput={input.setData}
                                examples={examples}
                                drafts={drafts}
                                answers={answers.data}
                                onSubmitted={(reply) => {
                                    answers.setData(reply.answers);
                                    // The backend dropped its cached pages, so these fetch the new answer.
                                    if (reply.outcome === 'correct' || reply.outcome === 'wrong_level') {
                                        puzzle.reload();
                                        starsLoad.reload();
                                        events.reload();
                                    }
                                }}
                            />
                        </ColumnScroll>
                    </>
                }
                main={
                    <SolutionPanel
                        year={year}
                        day={day}
                        part={part}
                        variant={variant}
                        onPart={setPart}
                        onVariant={setVariant}
                        solutions={solutions}
                        solution={solution}
                        runner={runner}
                    />
                }
            />
        </Page>
    );
}
