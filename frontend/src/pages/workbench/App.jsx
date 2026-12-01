import React, { useCallback, useMemo } from 'react';
import styled from 'styled-components';
import { variables } from '@splunk/themes';
import { getExamples, getInput, getPuzzle, getSession, getSolutions } from './api';
import { daysInYear, FIRST_YEAR, isUnlocked, latestDay, latestYear } from './dates';
import { useLoad, useUrlState } from './hooks';
import { cleanArticle } from './puzzle';
import ExamplesPanel from './components/ExamplesPanel';
import Header from './components/Header';
import PuzzlePanel from './components/PuzzlePanel';
import SolutionPanel from './components/SolutionPanel';

const Columns = styled.div`
    display: grid;
    grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
    gap: ${variables.spacingMedium};
    padding: ${variables.spacingMedium};
    align-items: start;
    @media (max-width: 1100px) {
        grid-template-columns: minmax(0, 1fr);
    }
`;

// The puzzle stays in view while the solution column scrolls.
const Sticky = styled.div`
    position: sticky;
    top: ${variables.spacingSmall};
    max-height: calc(100vh - 2 * ${variables.spacingSmall});
    overflow-y: auto;
    @media (max-width: 1100px) {
        position: static;
        max-height: none;
    }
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

    const articles = useMemo(() => {
        const pageURL = `https://adventofcode.com/${year}/day/${day}`;
        return (puzzle.data?.parts || []).map((html) => cleanArticle(html, pageURL));
    }, [puzzle.data, year, day]);
    const blocks = useMemo(() => articles.flatMap((a) => a.blocks), [articles]);

    const onTokenSaved = (data) => {
        session.setData(data);
        puzzle.reload(true);
        input.reload();
    };

    return (
        <>
            <Header
                year={year}
                day={day}
                onYear={setYear}
                onDay={setDay}
                title={puzzle.data?.title}
                session={session}
                onTokenSaved={onTokenSaved}
            />
            <Columns>
                <Sticky>
                    <PuzzlePanel
                        year={year}
                        day={day}
                        puzzle={puzzle}
                        articles={articles}
                        onRefresh={() => puzzle.reload(true)}
                        input={input}
                        onInput={input.setData}
                    />
                </Sticky>
                <div>
                    <SolutionPanel
                        year={year}
                        day={day}
                        part={part}
                        variant={variant}
                        onPart={setPart}
                        onVariant={setVariant}
                        solutions={solutions}
                        examples={examples}
                        input={input}
                        answers={puzzle.data?.answers || []}
                    />
                    <ExamplesPanel year={year} day={day} examples={examples} blocks={blocks} />
                </div>
            </Columns>
        </>
    );
}
