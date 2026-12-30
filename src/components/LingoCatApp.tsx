'use client';

import { Cat, Keyboard, RotateCcw, Sparkles } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { getLanguage, LANGUAGES, languageLabel } from '@/data/languages';
import { useHotkeys } from '@/hooks/useHotkeys';
import { useLingoCat } from '@/hooks/useLingoCat';
import {
    getSessionStorage,
    newSessionId,
    pushSessionEntry,
    pushSessionOverHome,
    readHistoryEntry,
    replaceSessionEntry,
    replaceWithHome,
    useSessionHistory,
} from '@/hooks/useSessionHistory';
import {
    buildPairSyllabus,
    hasPairCards,
    readingAid,
    toPairKey,
    type LanguagePair,
    type PairCard,
    type PairLevel,
    type PairSyllabus,
} from '@/lib/pair';
import {
    buildPairPath,
    closedRouteReason,
    getOpenPath,
    pickCheckpointCards,
    pickTestOutCards,
    type PairSection,
} from '@/lib/path';
import { buildQuiz, type QuizQuestion } from '@/lib/quiz';
import {
    clearPersistedSession,
    loadPersistedSession,
    quizFirstTryTotal,
    refreshQuizState,
    savePersistedSession,
    type LearnProgressState,
    type PersistedSession,
    type QuizProgressState,
} from '@/lib/sessionState';
import { parseSessionUrl, sessionUrl, type SessionRoute } from '@/lib/sessionUrl';
import {
    getDueCardIds,
    getPairProgress,
    getToughCardIds,
    isNewlyMastered,
    REVIEW_BATCH_SIZE,
    summarizeCards,
    takeReviewBatch,
    takeToughBatch,
} from '@/lib/srs';
import { pairFromSettings } from '@/lib/store';
import type { ConceptCard, LanguageCode, PairKey, ProgressMap, SectionInfo, UserPairProgress } from '@/types/card';

import { AppHeader } from './AppHeader';
import { InstallPill } from './InstallPill';
import { Kbd } from './Kbd';
import { LearnSession } from './LearnSession';
import { ComingSoonBadge, LevelPath } from './LevelPath';
import { QuizSession } from './QuizSession';
import { ReadingToggle } from './ReadingToggle';
import { SoundToggle } from './SoundToggle';
import { StatsBar } from './StatsBar';
import { Toast } from './Toast';
import { VocabularyGallery } from './VocabularyGallery';

type PlayRoute = Exclude<SessionRoute, { view: 'home' }>;

/**
 * Identity of a running session. Its pair comes from the session's route and is
 * locked when the session starts, so a pair change in settings (e.g. from another
 * tab) can't switch the session's language or mix schedules.
 */
interface SessionInfo {
    id: string;
    route: PlayRoute;
    url: string;
    pairKey: PairKey;
    readingLabel: string | null;
}

type SessionView =
    | { kind: 'learn'; session: SessionInfo; level: PairLevel; initialState?: LearnProgressState }
    | {
          kind: 'quiz';
          session: SessionInfo;
          /** All cards of the session's pair, used to build retry questions. */
          pool: readonly PairCard[];
          title: string;
          subtitle?: string;
          questions: QuizQuestion[];
          initialState?: QuizProgressState;
          /** Test-outs only: what is tested out of, and every card passing it covers. */
          testOut?: { name: string; cardIds: readonly string[] };
      };

type View = { kind: 'home' } | SessionView;

/** The level whose vocabulary gallery is open on Home, for the pair it was opened in. */
interface OpenVocabulary {
    levelId: string;
    pairKey: PairKey;
}

const HOME: View = { kind: 'home' };
const REVIEW_TITLE = 'Review All Due';
const TOUGH_TITLE = 'Tough Cats';
const NOTHING_DUE = 'Nothing is due for review right now, so we took you home.';
const NO_TOUGH = 'No tough cats right now, so we took you home.';
const NOTHING_TO_PLAY = 'That lesson has nothing to play right now, so we took you home.';
/** How long session starts are ignored while an exit's `history.back()` is pending (fallback if no popstate comes). */
const EXIT_PENDING_MS = 1000;

/** Title and subtitle of a Review or Tough Cats round of `count` cards. */
function roundHeading(view: 'review' | 'tough', count: number): { title: string; subtitle: string } {
    if (view === 'tough') return { title: TOUGH_TITLE, subtitle: `${count} tough ${count === 1 ? 'cat' : 'cats'}` };
    return { title: REVIEW_TITLE, subtitle: `${count} card${count === 1 ? '' : 's'} due` };
}

/** The toast for a route that has nothing to play. */
function emptyReason(route: PlayRoute): string {
    if (route.view === 'review') return NOTHING_DUE;
    if (route.view === 'tough') return NO_TOUGH;
    return NOTHING_TO_PLAY;
}

/** The levels a test-out or checkpoint covers and how its quiz is headed; null when the path has no such thing. */
function pathTarget(route: PlayRoute, path: readonly PairSection[]) {
    const prefix = route.view === 'checkpoint' ? 'Checkpoint' : 'Test out';
    if ('sectionId' in route) {
        const section = path.find(({ id }) => id === route.sectionId);
        if (!section) return null;
        const { title: name, levels, examLabel } = section;
        return { name, levels, title: `${prefix} · ${name}`, subtitle: examLabel ?? undefined };
    }
    if (!('levelId' in route)) return null;
    const level = path.flatMap((section) => section.levels).find(({ id }) => id === route.levelId);
    if (!level) return null;
    const name = `Level ${level.level}`;
    return { name, levels: [level], title: `${prefix} · ${level.title}`, subtitle: name };
}

/** The parts of a test-out or checkpoint's view that come from its route (not from the questions picked). */
function pathQuizView(route: PlayRoute, target: NonNullable<ReturnType<typeof pathTarget>>) {
    const { name, levels, title, subtitle } = target;
    const testOut =
        route.view === 'testout'
            ? { name, cardIds: levels.flatMap((level) => level.cards.map((c) => c.id)) }
            : undefined;
    return { title, subtitle, testOut };
}

/** The card ids of the next Review or Tough Cats round for a pair (`cardIds` are the pair's cards, in path order). */
type RoundPicker = (view: 'review' | 'tough', pairKey: PairKey, cardIds: string[]) => string[];

/** Ids of a round's cards (each card's first-try question; retries are skipped). */
const firstTryIds = (questions: readonly QuizQuestion[]): string[] =>
    questions.filter((q) => !q.isRetry).map((q) => q.card.id);

/**
 * Tough cards ranked after the round's last-ranked card (0 once the round reached the end of the list, so the
 * summary offers "Cram again"). Cram never changes the ranking, so this is stable while the round runs.
 */
function toughRemaining(
    progress: Parameters<typeof getToughCardIds>[0],
    pairKey: PairKey,
    pool: readonly PairCard[],
    roundIds: readonly string[],
): number {
    const ranked = getToughCardIds(
        progress,
        pairKey,
        pool.map((c) => c.id),
    );
    const inRound = new Set(roundIds);
    return ranked.length - (ranked.findLastIndex((id) => inRound.has(id)) + 1);
}

/** The reading-aid label (e.g. "Furigana") when any of the cards has one. */
function readingLabelFor(cards: readonly PairCard[], target: LanguageCode): string | null {
    return cards.some((c) => readingAid(c.target) !== null) ? getLanguage(target).readingAidLabel : null;
}

function sessionInfo(id: string, route: PlayRoute, syllabus: PairSyllabus): SessionInfo {
    return {
        id,
        route,
        url: sessionUrl(route),
        pairKey: syllabus.pairKey,
        readingLabel: readingLabelFor(syllabus.cards, route.pair.target),
    };
}

/** A new session for `route`, or null when it has nothing to play (e.g. no cards due). */
function createSessionView(
    concepts: readonly ConceptCard[],
    sections: readonly SectionInfo[],
    progress: ProgressMap,
    route: PlayRoute,
    id: string,
    random: () => number,
    pickRound: RoundPicker,
): SessionView | null {
    const syllabus = buildPairSyllabus(concepts, route.pair);
    const session = sessionInfo(id, route, syllabus);

    if (route.view === 'review' || route.view === 'tough') {
        // One bite-sized round (at most REVIEW_BATCH_SIZE cards); distractors come from the whole pair.
        const byId = new Map(syllabus.cards.map((c) => [c.id, c]));
        const cards = pickRound(
            route.view,
            syllabus.pairKey,
            syllabus.cards.map((c) => c.id),
        )
            .map((cardId) => byId.get(cardId))
            .filter((c): c is PairCard => c !== undefined);
        if (cards.length === 0) return null;
        return {
            kind: 'quiz',
            session,
            pool: syllabus.cards,
            ...roundHeading(route.view, cards.length),
            questions: buildQuiz(cards, syllabus.cards, random),
        };
    }

    if (route.view === 'testout' || route.view === 'checkpoint') {
        const target = pathTarget(route, buildPairPath(sections, syllabus));
        if (!target) return null;
        const cards =
            route.view === 'checkpoint'
                ? pickCheckpointCards(target, random)
                : pickTestOutCards(target.levels, progress, syllabus.pairKey, random);
        if (cards.length === 0) return null;
        return {
            kind: 'quiz',
            session,
            pool: syllabus.cards,
            ...pathQuizView(route, target),
            questions: buildQuiz(cards, syllabus.cards, random),
        };
    }

    if (!('levelId' in route)) return null;
    const level = syllabus.levels.find((l) => l.id === route.levelId);
    if (!level || level.cards.length === 0) return null;
    if (route.view === 'learn') return { kind: 'learn', session, level };
    return {
        kind: 'quiz',
        session,
        pool: syllabus.cards,
        title: `Quiz · ${level.title}`,
        subtitle: `Level ${level.level}`,
        questions: buildQuiz(level.cards, syllabus.cards, random),
    };
}

/** The session view for a stored session, or null when it doesn't fit `route` and the current content. */
function restoreSessionView(
    concepts: readonly ConceptCard[],
    sections: readonly SectionInfo[],
    route: PlayRoute,
    stored: PersistedSession,
): SessionView | null {
    const syllabus = buildPairSyllabus(concepts, route.pair);
    const session = sessionInfo(stored.id, route, syllabus);

    // A stored quiz is untrusted and may predate a content change: rebind it to the current cards.
    const quiz = stored.kind === 'quiz' && stored.quiz ? refreshQuizState(stored.quiz, syllabus.cards) : null;

    if (route.view === 'review' || route.view === 'tough') {
        if (!quiz) return null;
        return {
            kind: 'quiz',
            session,
            pool: syllabus.cards,
            ...roundHeading(route.view, quizFirstTryTotal(quiz)),
            questions: quiz.queue,
            initialState: quiz,
        };
    }

    if (route.view === 'testout' || route.view === 'checkpoint') {
        const target = pathTarget(route, buildPairPath(sections, syllabus));
        if (!target || !quiz) return null;
        return {
            kind: 'quiz',
            session,
            pool: syllabus.cards,
            ...pathQuizView(route, target),
            questions: quiz.queue,
            initialState: quiz,
        };
    }

    if (!('levelId' in route)) return null;
    const level = syllabus.levels.find((l) => l.id === route.levelId);
    if (!level) return null;
    if (route.view === 'learn') {
        if (stored.kind !== 'learn' || !stored.learn) return null;
        return { kind: 'learn', session, level, initialState: stored.learn };
    }
    if (!quiz) return null;
    return {
        kind: 'quiz',
        session,
        pool: syllabus.cards,
        title: `Quiz · ${level.title}`,
        subtitle: `Level ${level.level}`,
        questions: quiz.queue,
        initialState: quiz,
    };
}

function persistLearn(session: SessionInfo, learn: LearnProgressState): void {
    const { id, url, pairKey } = session;
    savePersistedSession(getSessionStorage(), { id, url, pairKey, kind: 'learn', status: 'active', learn });
}

/** A quiz whose summary is showing is saved as done, so Back/Forward or a reload never resurrects it. */
function persistQuiz(session: SessionInfo, quiz: QuizProgressState): void {
    const { id, url, pairKey } = session;
    const status = quiz.index >= quiz.queue.length ? 'done' : 'active';
    savePersistedSession(getSessionStorage(), { id, url, pairKey, kind: 'quiz', status, quiz });
}

/** Save a just-created session (with its starting progress) so a reload before the first step restores it. */
function persistNewSession(view: SessionView): void {
    if (view.kind === 'learn') {
        persistLearn(view.session, view.initialState ?? { index: 0, finished: false });
    } else {
        persistQuiz(
            view.session,
            view.initialState ?? { queue: view.questions, index: 0, selected: null, results: [] },
        );
    }
}

/** `concepts` and `sections` come from the server (src/data/cards.ts reads content/ from disk). */
export function LingoCatApp({
    concepts,
    sections,
}: {
    concepts: readonly ConceptCard[];
    sections: readonly SectionInfo[];
}) {
    const app = useLingoCat();
    const { store } = app;
    const [view, setView] = useState<View>(HOME);
    // False until the URL has been resolved once after hydration. Until then the app renders
    // exactly what the prerender did (the server snapshot), so a session restored from the URL
    // replaces that shell directly, never a Home filled with this device's data.
    const [resolved, setResolved] = useState(false);
    const ready = app.hydrated && resolved;
    const { progress, settings, now } = ready ? app : store.getServerSnapshot();
    const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
    const [confirmReset, setConfirmReset] = useState(false);
    const [vocabulary, setVocabulary] = useState<OpenVocabulary | null>(null);
    // The Vocabulary button that opened the gallery, refocused when it closes.
    const vocabularyTrigger = useRef<HTMLElement | null>(null);
    // Level id of the gallery on screen at the last commit, to notice it closing.
    const shownGalleryLevelId = useRef<string | null>(null);
    // Id of the session on screen, updated synchronously so re-resolving the same
    // history entry (StrictMode, rapid Back/Forward) never remounts or restarts it.
    const shownSessionId = useRef<string | null>(null);
    const toastCount = useRef(0);
    // Until when session starts are ignored: an exit's `history.back()` is still pending, and a
    // push before its popstate would be undone by it. Cleared by the popstate's resolution.
    const exitPendingUntil = useRef(0);

    const isPairAvailable = (candidate: LanguagePair) => hasPairCards(concepts, candidate);
    const pair = pairFromSettings(settings);
    const syllabus = buildPairSyllabus(concepts, pair);
    const { pairKey, cards: pairCards } = syllabus;
    const cardIds = pairCards.map((c) => c.id);
    const clock = new Date(now);

    const overall = ready ? summarizeCards(progress, pairKey, cardIds, clock) : null;
    const readingLabel = readingLabelFor(pairCards, pair.target);

    // The open gallery's level for the current pair. A gallery whose level vanished (e.g. the pair changed in
    // another tab) counts as closed, and is forgotten so it never reopens by itself.
    const vocabularyLevel =
        vocabulary !== null && vocabulary.pairKey === pairKey
            ? syllabus.levels.find((l) => l.id === vocabulary.levelId && l.cards.length > 0)
            : undefined;
    if (vocabulary !== null && ready && !vocabularyLevel) setVocabulary(null);
    const galleryLevelId = vocabularyLevel?.id ?? null;

    // --- Navigation (randomness, the clock, history and storage are only touched in handlers/effects) ---

    const show = (next: View) => {
        shownSessionId.current = next.kind === 'home' ? null : next.session.id;
        if (next.kind !== 'home') {
            setToast(null);
            setVocabulary(null);
        }
        setView(next);
    };

    const showHome = (message?: string) => {
        show(HOME);
        if (message) {
            toastCount.current += 1;
            setToast({ id: toastCount.current, message });
        }
    };

    /** Leave for Home through the URL too, dropping the current entry's session. */
    const redirectHome = (message?: string) => {
        clearPersistedSession(getSessionStorage());
        replaceWithHome();
        showHome(message);
    };

    /** Why a new session for `route` may not start: what it needs is still locked (or, to test out, open). */
    const closedReason = (route: PlayRoute): string | null =>
        closedRouteReason(
            route,
            buildPairPath(sections, buildPairSyllabus(concepts, route.pair)),
            store.getSnapshot().progress,
        );

    /**
     * Start a new session for `route`: persist it, write its history entry with
     * `writeEntry(id, url)` and show it. Returns false when there's nothing to play.
     */
    const startSession = (
        route: PlayRoute,
        writeEntry: (id: string, url: string) => void,
        previousToughIds?: readonly string[],
    ): boolean => {
        const pickRound: RoundPicker = (roundView, key, ids) => {
            const { progress: current } = store.getSnapshot();
            return roundView === 'tough'
                ? takeToughBatch(getToughCardIds(current, key, ids), previousToughIds).cardIds
                : takeReviewBatch(getDueCardIds(current, key, ids, new Date()));
        };
        const next = createSessionView(
            concepts,
            sections,
            store.getSnapshot().progress,
            route,
            newSessionId(),
            Math.random,
            pickRound,
        );
        if (!next) return false;
        persistNewSession(next);
        writeEntry(next.session.id, next.session.url);
        show(next);
        return true;
    };

    /** The session buttons on Home: a new history entry, so Back returns Home. */
    const startFromHome = (route: PlayRoute) => {
        if (!ready || Date.now() < exitPendingUntil.current) return;
        const closed = closedReason(route);
        if (closed) {
            showHome(closed);
            return;
        }
        if (!startSession(route, pushSessionEntry)) {
            showHome(emptyReason(route));
        }
    };

    /** Esc, the session header's exit and "Back to path". */
    const exitSession = (message?: string) => {
        clearPersistedSession(getSessionStorage());
        const { fromHome } = readHistoryEntry();
        showHome(message);
        // Return to the Home entry below (the popstate that follows re-resolves to Home); an
        // unknown or older entry may have no Home entry behind it, so swap it for one.
        if (fromHome) {
            exitPendingUntil.current = Date.now() + EXIT_PENDING_MS;
            window.history.back();
        } else {
            replaceWithHome();
        }
    };

    /** "Take the Quiz", "Quiz again" and "Keep going" (next Review round): a new session replacing the current entry. */
    const continueWith = (route: PlayRoute, finishedRoundIds?: readonly string[]) => {
        const closed = closedReason(route);
        if (closed) {
            exitSession(closed);
            return;
        }
        const { fromHome } = readHistoryEntry();
        if (!startSession(route, (id, url) => replaceSessionEntry(id, url, fromHome), finishedRoundIds)) {
            exitSession(emptyReason(route));
        }
    };

    /**
     * Sync the view with the address bar: once after hydration and on every
     * Back/Forward. Reads the location, history state and stored session afresh
     * each time, so it is idempotent. It never grades: answers are only graded
     * in QuizSession's answer handler.
     */
    const resolveLocation = () => {
        setResolved(true);
        exitPendingUntil.current = 0;
        const parsed = parseSessionUrl(window.location.search, concepts, sections);
        if (!parsed.ok) {
            redirectHome(parsed.reason);
            return;
        }
        const { route } = parsed;
        if (route.view === 'home') {
            clearPersistedSession(getSessionStorage());
            show(HOME);
            return;
        }

        const { sessionId } = readHistoryEntry();
        if (sessionId === null) {
            // A fresh deep link (typed, bookmarked or shared): put Home under it, so Back stays on
            // the site, and start it on top at its canonical URL.
            const closed = closedReason(route);
            if (closed) {
                redirectHome(closed);
                return;
            }
            if (!startSession(route, pushSessionOverHome)) {
                redirectHome(emptyReason(route));
            }
            return;
        }
        if (sessionId === shownSessionId.current) return;

        // Reload, or Back/Forward onto one of our entries: resume it only if it's still the active session.
        const validCardIds = new Set(buildPairSyllabus(concepts, route.pair).cards.map((c) => c.id));
        const stored = loadPersistedSession(getSessionStorage(), validCardIds);
        const restored =
            stored &&
            stored.id === sessionId &&
            stored.status === 'active' &&
            stored.url === sessionUrl(route) &&
            stored.pairKey === toPairKey(route.pair)
                ? restoreSessionView(concepts, sections, route, stored)
                : null;
        if (restored) show(restored);
        else redirectHome(); // Finished or exited session (e.g. Forward after leaving it): no toast.
    };

    useSessionHistory(app.hydrated, resolveLocation);

    useHotkeys({ f: store.toggleShowReading });

    // Put focus back on Home whenever the gallery goes away, however it closed: on the Vocabulary button that
    // opened it (or its re-rendered copy), else on the path heading when that level is gone (the gallery
    // closed by itself after a pair change in another tab). Otherwise focus would fall to <body>.
    useLayoutEffect(() => {
        const closedLevelId = shownGalleryLevelId.current;
        shownGalleryLevelId.current = galleryLevelId;
        if (galleryLevelId !== null || closedLevelId === null) return;
        const trigger = vocabularyTrigger.current;
        vocabularyTrigger.current = null;
        const target =
            (trigger?.isConnected ? trigger : null) ??
            document.querySelector<HTMLElement>(`[data-vocabulary-level="${CSS.escape(closedLevelId)}"]`) ??
            document.getElementById('path-heading');
        target?.focus();
    }, [galleryLevelId]);

    // --- Views ----------------------------------------------------------------

    if (view.kind === 'learn') {
        const { session, level } = view;
        return (
            <Shell session>
                <LearnSession
                    key={session.id}
                    level={level}
                    showReading={settings.showReading}
                    readingLabel={session.readingLabel}
                    onToggleReading={store.toggleShowReading}
                    soundEffects={settings.soundEffects}
                    onCardsSeen={(ids) => store.introduceCards(session.pairKey, ids)}
                    onStartQuiz={() => continueWith({ view: 'quiz', levelId: level.id, pair: session.route.pair })}
                    onExit={() => exitSession()}
                    initialState={view.initialState}
                    onStateChange={(state) => persistLearn(session, state)}
                />
            </Shell>
        );
    }

    if (view.kind === 'quiz') {
        const { session, testOut } = view;
        // Cards still due after this round (by the snapshot's clock), shown on a Review summary.
        const reviewRemaining =
            session.route.view === 'review'
                ? getDueCardIds(
                      progress,
                      session.pairKey,
                      view.pool.map((c) => c.id),
                      clock,
                  ).length
                : undefined;
        // Tough Cats: the round's own cards (first tries only), and how many tough cards rank after its last one.
        const cram =
            session.route.view === 'tough'
                ? { remaining: toughRemaining(progress, session.pairKey, view.pool, firstTryIds(view.questions)) }
                : undefined;
        return (
            <Shell session>
                <QuizSession
                    key={session.id}
                    title={view.title}
                    subtitle={view.subtitle}
                    questions={view.questions}
                    pool={view.pool}
                    showReading={settings.showReading}
                    readingLabel={session.readingLabel}
                    onToggleReading={store.toggleShowReading}
                    soundEffects={settings.soundEffects}
                    onGrade={(cardId, grade, undone) => {
                        let before: UserPairProgress | null;
                        let progress: UserPairProgress;
                        if (undone) {
                            ({ before, progress } = store.replaceReview(session.pairKey, cardId, undone, grade));
                        } else {
                            before = getPairProgress(store.getSnapshot().progress, session.pairKey, cardId) ?? null;
                            progress = store.recordReview(session.pairKey, cardId, grade);
                        }
                        return { before, progress, newlyMastered: isNewlyMastered(before ?? undefined, progress) };
                    }}
                    onRestart={() => continueWith(session.route, firstTryIds(view.questions))}
                    onExit={() => exitSession()}
                    reviewRemaining={reviewRemaining}
                    cram={cram}
                    testOut={
                        testOut && {
                            name: testOut.name,
                            onPass: (correctIds) => store.passTestOut(session.pairKey, correctIds, testOut.cardIds),
                        }
                    }
                    initialState={view.initialState}
                    onStateChange={(state) => persistQuiz(session, state)}
                />
            </Shell>
        );
    }

    const path = buildPairPath(sections, syllabus);
    const summaryFor = (level: PairLevel) =>
        summarizeCards(
            progress,
            pairKey,
            level.cards.map((c) => c.id),
            clock,
        );
    const openVocabulary = (level: PairLevel, trigger: HTMLElement) => {
        if (!ready) return;
        vocabularyTrigger.current = trigger;
        setVocabulary({ levelId: level.id, pairKey });
    };

    // Focus is restored by the layout effect above once the gallery unmounts.
    const closeVocabulary = () => setVocabulary(null);

    const dueCount = overall?.due ?? 0;
    const toughCount = ready ? getToughCardIds(progress, pairKey, cardIds).length : 0;
    const reviewLabel =
        dueCount === 0
            ? 'Nothing due right now'
            : dueCount > REVIEW_BATCH_SIZE
              ? `Review next ${REVIEW_BATCH_SIZE} (${dueCount} due)`
              : `Review All Due (${dueCount})`;

    return (
        <Shell>
            <AppHeader
                pair={pair}
                onChangeSource={store.setSourceLang}
                onChangeTarget={store.setTargetLang}
                onSwap={store.swapLanguages}
                isPairAvailable={isPairAvailable}
            />

            {pairCards.length === 0 ? (
                <EmptyPair pair={pair} isPairAvailable={isPairAvailable} onPickTarget={store.setTargetLang} />
            ) : (
                <>
                    <StatsBar
                        due={overall?.due ?? null}
                        mastered={overall?.mastered ?? null}
                        totalCards={pairCards.length}
                    />

                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                        <button
                            type="button"
                            onClick={() => startFromHome({ view: 'review', pair })}
                            disabled={dueCount === 0}
                            className="inline-flex items-center justify-center gap-2 rounded-md border-b-4 border-blue-800 bg-blue-600 px-6 py-3 font-semibold text-white transition hover:bg-blue-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 disabled:cursor-not-allowed disabled:border-ink/10 disabled:bg-ink/10 disabled:text-ink/40 dark:disabled:text-ink/60"
                        >
                            <Sparkles size={18} aria-hidden />
                            {reviewLabel}
                        </button>
                        <button
                            type="button"
                            onClick={() => startFromHome({ view: 'tough', pair })}
                            disabled={toughCount === 0}
                            className="inline-flex items-center justify-center gap-2 rounded-md border-2 border-blue-500 bg-surface px-5 py-2.5 font-semibold text-blue-600 transition hover:border-blue-600 hover:bg-blue-50 active:scale-[0.98] dark:border-blue-400 dark:text-blue-400 dark:hover:border-blue-300 dark:hover:bg-blue-950/40 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 disabled:cursor-not-allowed disabled:border-ink/10 disabled:bg-transparent disabled:text-ink/40 disabled:hover:bg-transparent dark:disabled:border-ink/10 dark:disabled:text-ink/60"
                        >
                            <Cat size={18} aria-hidden />
                            {toughCount === 0 ? 'No tough cats!' : `Tough Cats (${toughCount})`}
                        </button>
                        {readingLabel && (
                            <div className="self-start sm:ml-auto sm:self-auto">
                                <ReadingToggle
                                    showReading={settings.showReading}
                                    label={readingLabel}
                                    onToggle={store.toggleShowReading}
                                />
                            </div>
                        )}
                    </div>

                    <section aria-labelledby="path-heading" className="flex flex-col gap-3">
                        {/* Always as tall as the install pill, so the pill arriving late shifts nothing. */}
                        <div className="flex min-h-8 items-center justify-between gap-3 pointer-coarse:min-h-11">
                            <h2
                                id="path-heading"
                                tabIndex={-1}
                                className="text-sm font-bold uppercase tracking-wider text-ink/50 focus:outline-none dark:text-ink/70"
                            >
                                Your path
                            </h2>
                            <InstallPill />
                        </div>
                        <LevelPath
                            sections={path}
                            open={ready ? getOpenPath(path, progress, pairKey) : null}
                            summaryFor={summaryFor}
                            targetLang={pair.target}
                            onLearn={(level) => startFromHome({ view: 'learn', levelId: level.id, pair })}
                            onQuiz={(level) => startFromHome({ view: 'quiz', levelId: level.id, pair })}
                            onVocabulary={openVocabulary}
                            onTestOutLevel={(level) => startFromHome({ view: 'testout', levelId: level.id, pair })}
                            onTestOutSection={({ id }) => startFromHome({ view: 'testout', sectionId: id, pair })}
                            onCheckpoint={({ id }) => startFromHome({ view: 'checkpoint', sectionId: id, pair })}
                        />
                    </section>

                    {vocabularyLevel && (
                        <VocabularyGallery
                            key={`${pairKey}:${vocabularyLevel.id}`}
                            level={vocabularyLevel}
                            progress={progress}
                            pairKey={pairKey}
                            now={clock}
                            pool={pairCards}
                            showReading={settings.showReading}
                            readingLabel={readingLabel}
                            onToggleReading={store.toggleShowReading}
                            onClose={closeVocabulary}
                        />
                    )}
                </>
            )}

            <footer className="mt-4 flex flex-col gap-3 border-t border-ink/10 pt-5 text-xs text-ink/55 dark:text-ink/70 sm:flex-row sm:items-center sm:justify-between">
                <p className="hidden flex-wrap items-center gap-x-3 gap-y-1 sm:flex">
                    <Keyboard size={14} aria-hidden />
                    <span>
                        <Kbd>1</Kbd>–<Kbd>4</Kbd> answer
                    </span>
                    <span>
                        <Kbd>Enter</Kbd> next
                    </span>
                    <span>
                        <Kbd>Z</Kbd> undo
                    </span>
                    <span>
                        <Kbd>F</Kbd> reading
                    </span>
                    <span>
                        <Kbd>Esc</Kbd> exit
                    </span>
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <SoundToggle enabled={settings.soundEffects} onToggle={store.toggleSoundEffects} />
                    {confirmReset ? (
                        <span className="flex flex-wrap items-center gap-2">
                            Erase progress for all pairs?
                            <button
                                type="button"
                                onClick={() => {
                                    store.resetProgress();
                                    setConfirmReset(false);
                                }}
                                className="rounded-full bg-rose-500 px-3 py-1 font-semibold text-white hover:bg-rose-600"
                            >
                                Yes, reset
                            </button>
                            <button
                                type="button"
                                onClick={() => setConfirmReset(false)}
                                className="rounded-full px-3 py-1 font-semibold hover:bg-ink/5"
                            >
                                Cancel
                            </button>
                        </span>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setConfirmReset(true)}
                            className="inline-flex items-center gap-1.5 self-start rounded-full px-2 py-1 pointer-coarse:min-h-11 pointer-coarse:px-3 hover:bg-ink/5 hover:text-ink sm:self-auto"
                        >
                            <RotateCcw size={13} aria-hidden /> Reset progress
                        </button>
                    )}
                </div>
            </footer>

            {toast && <Toast key={toast.id} message={toast.message} onDismiss={() => setToast(null)} />}
        </Shell>
    );
}

/** Friendly placeholder for pairs with no translated cards yet (e.g. EN→KO). */
function EmptyPair({
    pair,
    isPairAvailable,
    onPickTarget,
}: {
    pair: LanguagePair;
    isPairAvailable: (pair: LanguagePair) => boolean;
    onPickTarget: (lang: LanguageCode) => void;
}) {
    const suggestions = LANGUAGES.filter(
        (l) => l.code !== pair.source && isPairAvailable({ source: pair.source, target: l.code }),
    );

    return (
        <section className="animate-pop-in flex flex-col items-center gap-4 rounded-md border-2 border-dashed border-ink/10 bg-white/60 p-8 text-center dark:bg-surface/60">
            <ComingSoonBadge />
            <h2 className="text-xl font-extrabold text-ink">
                {languageLabel(pair.source)} → {languageLabel(pair.target)}
            </h2>
            <p className="max-w-sm text-sm text-ink/70">
                Our cats are still learning this pair. Pick another language for now; your progress is saved separately
                for every pair.
            </p>
            {suggestions.length > 0 ? (
                <div className="flex flex-wrap justify-center gap-2">
                    {suggestions.map((l) => (
                        <button
                            key={l.code}
                            type="button"
                            onClick={() => onPickTarget(l.code)}
                            className="rounded-md border-2 border-blue-500 bg-surface px-4 py-2 text-sm font-semibold text-blue-600 transition hover:border-blue-600 hover:bg-blue-50 dark:border-blue-400 dark:text-blue-400 dark:hover:border-blue-300 dark:hover:bg-blue-950/40 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200"
                        >
                            Learn{' '}
                            <span lang={l.code} className={l.fontClass}>
                                {l.nativeName}
                            </span>
                        </button>
                    ))}
                </div>
            ) : (
                <p className="text-sm font-medium text-ink/60">Try a different &ldquo;I speak&rdquo; language above.</p>
            )}
        </section>
    );
}

function Shell({ children, session = false }: { children: ReactNode; session?: boolean }) {
    return (
        <main
            className={`mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 sm:px-6 ${
                session ? 'pt-0 pb-16' : 'pt-0 pb-6 sm:pb-10'
            }`}
        >
            {children}
        </main>
    );
}
