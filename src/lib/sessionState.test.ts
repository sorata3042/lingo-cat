import { describe, expect, it } from 'vitest';

import type { PhraseSegment, UserPairProgress } from '@/types/card';

import type { PairCard } from './pair';
import { buildQuestion, buildQuiz, buildRetry, type ChoiceQuestion, type QuizQuestion, type Rng } from './quiz';
import {
    clearPersistedSession,
    loadPersistedSession,
    quizFirstTryTotal,
    refreshQuizState,
    savePersistedSession,
    SESSION_STORAGE_KEY,
    type GradedAnswer,
    type PersistedSession,
    type QuizProgressState,
    type SessionStorageLike,
} from './sessionState';
import { Grade, reviewProgress } from './srs';

function seeded(seed: number): Rng {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function makeCard(
    id: string,
    source: string,
    target: string,
    reading: string | null = null,
    segments?: PhraseSegment[],
): PairCard {
    return {
        id,
        level: 1,
        imageUrl: `/cats/${id}.jpg`,
        sourceLang: 'en',
        targetLang: 'ja',
        source: { text: source },
        target: {
            text: target,
            readingText: reading,
            readingDistractors: reading ? ['おなかがすいた'] : undefined,
            ...(segments ? { segments } : {}),
        },
    };
}

const POOL: PairCard[] = [
    makeCard('hello-cat-01', 'Hello', 'こんにちは'),
    makeCard('thank-you-cat-01', 'Thank you', 'ありがとう'),
    makeCard('hungry-cat-01', "I'm hungry", 'お腹が空きました', 'おなかがすきました', [
        { text: 'お' },
        { text: '腹', reading: 'なか' },
        { text: 'が' },
        { text: '空', reading: 'す' },
        { text: 'きました' },
    ]),
    makeCard('water-cat-01', 'Water please', '水をください', 'みずをください', [
        { text: '水', reading: 'みず' },
        { text: 'をください' },
    ]),
    makeCard('yes-cat-01', 'Yes', 'はい'),
];
const VALID_IDS: ReadonlySet<string> = new Set(POOL.map((c) => c.id));

function choice(question: QuizQuestion): ChoiceQuestion {
    if (question.mode === 'recall' || question.mode === 'tiles') throw new Error('not a multiple-choice question');
    return question;
}

class MemoryStorage implements SessionStorageLike {
    readonly data = new Map<string, string>();
    getItem(key: string): string | null {
        return this.data.get(key) ?? null;
    }
    setItem(key: string, value: string): void {
        this.data.set(key, value);
    }
    removeItem(key: string): void {
        this.data.delete(key);
    }
}

const THROWING: SessionStorageLike = {
    getItem: () => {
        throw new Error('blocked');
    },
    setItem: () => {
        throw new Error('quota');
    },
    removeItem: () => {
        throw new Error('blocked');
    },
};

function quizState(): QuizProgressState {
    const queue = buildQuiz(POOL.slice(0, 4), POOL, seeded(7));
    const missed = queue[0];
    return {
        queue: [...queue, buildRetry(missed, POOL, seeded(8))],
        index: 1,
        selected: 2,
        results: [
            {
                card: missed.card,
                correct: false,
                nextDue: '2026-11-26T10:00:00.000Z',
                reviewedAt: '2026-11-25T10:00:00.000Z',
            },
        ],
    };
}

function quizSession(): PersistedSession {
    return {
        id: 'abc123',
        url: '/?view=quiz&level=greetings&pair=en-ja',
        pairKey: 'en->ja',
        kind: 'quiz',
        status: 'active',
        quiz: quizState(),
    };
}

function learnSession(): PersistedSession {
    return {
        id: 'def456',
        url: '/?view=learn&level=greetings&pair=en-ja',
        pairKey: 'en->ja',
        kind: 'learn',
        status: 'active',
        learn: { index: 3, finished: false },
    };
}

function roundTrip(value: unknown): PersistedSession | null {
    const storage = new MemoryStorage();
    storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(value));
    return loadPersistedSession(storage, VALID_IDS);
}

type Plain = Record<string, unknown> & {
    quiz: Record<string, unknown> & {
        queue: (Record<string, unknown> & { card: Record<string, unknown>; options: Record<string, unknown>[] })[];
        results: (Record<string, unknown> & { card: Record<string, unknown> })[];
    };
};

function plainQuiz(): Plain {
    return JSON.parse(JSON.stringify(quizSession())) as Plain;
}

describe('save / load / clear', () => {
    it('round-trips a quiz session', () => {
        const storage = new MemoryStorage();
        const session = quizSession();
        savePersistedSession(storage, session);
        expect(loadPersistedSession(storage, VALID_IDS)).toEqual(session);
    });

    it('round-trips a learn session', () => {
        const storage = new MemoryStorage();
        const session = learnSession();
        savePersistedSession(storage, session);
        expect(loadPersistedSession(storage, VALID_IDS)).toEqual(session);
    });

    const withCardIds = (cardIds: unknown) => ({ ...learnSession(), learn: { index: 0, finished: false, cardIds } });

    it('round-trips the cards of a learn batch', () => {
        const session = withCardIds([POOL[1].id, POOL[2].id]);
        expect(roundTrip(session)).toEqual(session);
    });

    it.each([
        ['empty', []],
        ['repeated', [POOL[0].id, POOL[0].id]],
        ['unknown', [POOL[0].id, 'gone-cat-01']],
        ['not strings', [1]],
        ['not a list', POOL[0].id],
        ['null', null],
    ])('rejects learn batch cards that are %s', (_, cardIds) => {
        expect(roundTrip(withCardIds(cardIds))).toBeNull();
    });

    it('round-trips a done session and a finished quiz', () => {
        const quiz = quizState();
        const finished: PersistedSession = {
            ...quizSession(),
            status: 'done',
            quiz: { ...quiz, index: quiz.queue.length, selected: null },
        };
        expect(roundTrip(finished)).toEqual(finished);
    });

    it('round-trips ungraded (cram) results, which have no review dates', () => {
        const quiz = quizState();
        const cram: PersistedSession = {
            ...quizSession(),
            url: '/?view=tough&pair=en-ja',
            quiz: { ...quiz, results: quiz.results.map((r) => ({ ...r, nextDue: null, reviewedAt: null })) },
        };
        const restored = roundTrip(cram);
        expect(restored).toEqual(cram);
        const refreshed = restored?.quiz ? refreshQuizState(restored.quiz, POOL) : null;
        expect(refreshed).toEqual(cram.quiz);
    });

    it.each([true, false])('round-trips and refreshes a result with newlyMastered: %s', (newlyMastered) => {
        const quiz = quizState();
        const session: PersistedSession = {
            ...quizSession(),
            quiz: { ...quiz, results: quiz.results.map((r) => ({ ...r, correct: true, newlyMastered })) },
        };
        const restored = roundTrip(session);
        expect(restored).toEqual(session);
        const refreshed = restored?.quiz ? refreshQuizState(restored.quiz, POOL) : null;
        expect(refreshed?.results[0].newlyMastered).toBe(newlyMastered);
    });

    it('restores a result stored without newlyMastered, without adding it', () => {
        const restored = roundTrip(quizSession());
        expect(restored?.quiz?.results).toHaveLength(1);
        expect(restored?.quiz?.results[0]).not.toHaveProperty('newlyMastered');
    });

    it('accepts newlyMastered: false on wrong and ungraded results', () => {
        const wrong = plainQuiz();
        wrong.quiz.results[0].newlyMastered = false;
        expect(roundTrip(wrong)).not.toBeNull();
        const ungraded = plainQuiz();
        Object.assign(ungraded.quiz.results[0], { nextDue: null, reviewedAt: null, newlyMastered: false });
        expect(roundTrip(ungraded)).not.toBeNull();
    });

    it('clears the stored session', () => {
        const storage = new MemoryStorage();
        savePersistedSession(storage, learnSession());
        clearPersistedSession(storage);
        expect(storage.data.has(SESSION_STORAGE_KEY)).toBe(false);
        expect(loadPersistedSession(storage, VALID_IDS)).toBeNull();
    });

    it('returns null when nothing is stored', () => {
        expect(loadPersistedSession(new MemoryStorage(), VALID_IDS)).toBeNull();
    });

    it('treats null storage as empty and never throws', () => {
        expect(loadPersistedSession(null, VALID_IDS)).toBeNull();
        expect(() => savePersistedSession(null, learnSession())).not.toThrow();
        expect(() => clearPersistedSession(null)).not.toThrow();
    });

    it('swallows storage errors', () => {
        expect(loadPersistedSession(THROWING, VALID_IDS)).toBeNull();
        expect(() => savePersistedSession(THROWING, learnSession())).not.toThrow();
        expect(() => clearPersistedSession(THROWING)).not.toThrow();
    });

    it('returns null for malformed JSON', () => {
        const storage = new MemoryStorage();
        storage.setItem(SESSION_STORAGE_KEY, '{not json');
        expect(loadPersistedSession(storage, VALID_IDS)).toBeNull();
    });

    it.each([null, 42, 'session', [], [learnSession()]])('rejects non-object JSON %j', (value) => {
        expect(roundTrip(value)).toBeNull();
    });
});

describe('loadPersistedSession validation', () => {
    it.each<[string, (s: Record<string, unknown>) => void]>([
        ['missing id', (s) => delete s.id],
        ['empty id', (s) => (s.id = '')],
        ['non-string url', (s) => (s.url = 5)],
        ['unknown language in pairKey', (s) => (s.pairKey = 'en->xx')],
        ['same-language pairKey', (s) => (s.pairKey = 'en->en')],
        ['malformed pairKey', (s) => (s.pairKey = 'en-ja')],
        ['unknown kind', (s) => (s.kind = 'review')],
        ['unknown status', (s) => (s.status = 'paused')],
        ['learn without payload', (s) => delete s.learn],
        ['learn with a quiz payload too', (s) => (s.quiz = quizState())],
        [
            'learn kind with only a quiz payload',
            (s) => {
                s.quiz = quizState();
                delete s.learn;
            },
        ],
        ['negative learn index', (s) => (s.learn = { index: -1, finished: false })],
        ['fractional learn index', (s) => (s.learn = { index: 1.5, finished: false })],
        ['non-boolean finished', (s) => (s.learn = { index: 0, finished: 'yes' })],
    ])('rejects a learn session with %s', (_, mutate) => {
        const session = JSON.parse(JSON.stringify(learnSession())) as Record<string, unknown>;
        mutate(session);
        expect(roundTrip(session)).toBeNull();
    });

    it.each<[string, (s: Plain) => void]>([
        ['quiz without payload', (s) => delete (s as Record<string, unknown>).quiz],
        ['quiz with a learn payload too', (s) => (s.learn = { index: 0, finished: false })],
        ['non-array queue', (s) => (s.quiz.queue = {} as Plain['quiz']['queue'])],
        [
            'empty queue',
            (s) => {
                s.quiz.queue = [];
                s.quiz.index = 0;
                s.quiz.selected = null;
            },
        ],
        ['unknown question card id', (s) => (s.quiz.queue[2].card.id = 'gone-cat-01')],
        ['unknown result card id', (s) => (s.quiz.results[0].card.id = 'gone-cat-01')],
        ['card from another pair', (s) => (s.quiz.queue[0].card.targetLang = 'es')],
        ['card missing its target phrase', (s) => delete s.quiz.queue[0].card.target],
        ['non-string reading text', (s) => (s.quiz.queue[0].card.target = { text: 'はい', readingText: 3 })],
        ...(
            [
                ['non-array', 'お水'],
                ['null', null],
                ['empty', []],
                ['non-object', [null]],
                ['text-less', [{ reading: 'みず' }]],
                ['empty-text', [{ text: '' }]],
                ['non-string reading', [{ text: '水', reading: 3 }]],
                ['null reading', [{ text: '水', reading: null }]],
            ] as [string, unknown][]
        ).flatMap(([name, segments]): [string, (s: Plain) => void][] => [
            [
                `${name} segments on a phrase`,
                (s) => (s.quiz.queue[0].card.target = { text: 'お水', readingText: 'おみず', segments }),
            ],
            [`${name} segments on an option`, (s) => (s.quiz.queue[0].options[0].segments = segments)],
        ]),
        ['unknown quiz mode', (s) => (s.quiz.queue[0].mode = 'audio')],
        ['non-boolean isRetry', (s) => (s.quiz.queue[0].isRetry = 'no')],
        ['no options', (s) => (s.quiz.queue[0].options = [])],
        ['option with unknown language', (s) => (s.quiz.queue[0].options[0].lang = 'fr')],
        ['option with non-string image', (s) => (s.quiz.queue[0].options[0].imageUrl = 1)],
        ['correctIndex past the options', (s) => (s.quiz.queue[0].correctIndex = s.quiz.queue[0].options.length)],
        ['negative correctIndex', (s) => (s.quiz.queue[0].correctIndex = -1)],
        ['index past the end', (s) => (s.quiz.index = s.quiz.queue.length + 1)],
        ['negative index', (s) => (s.quiz.index = -1)],
        ['fractional index', (s) => (s.quiz.index = 0.5)],
        ['selected past the options', (s) => (s.quiz.selected = s.quiz.queue[1].options.length)],
        ['negative selected', (s) => (s.quiz.selected = -1)],
        ['string selected', (s) => (s.quiz.selected = '1')],
        ['selected on a finished quiz', (s) => (s.quiz.index = s.quiz.queue.length)],
        ['non-array results', (s) => (s.quiz.results = null as unknown as Plain['quiz']['results'])],
        ['result with a bad date', (s) => (s.quiz.results[0].nextDue = 'soon')],
        ['result with a bad review date', (s) => (s.quiz.results[0].reviewedAt = 5)],
        ['result with only a next due date', (s) => (s.quiz.results[0].reviewedAt = null)],
        ['result with only a review date', (s) => (s.quiz.results[0].nextDue = null)],
        [
            'result without dates',
            (s) => {
                delete s.quiz.results[0].nextDue;
                delete s.quiz.results[0].reviewedAt;
            },
        ],
        ['result with non-boolean correct', (s) => (s.quiz.results[0].correct = 1)],
        [
            'result with non-boolean newlyMastered',
            (s) => Object.assign(s.quiz.results[0], { correct: true, newlyMastered: 'yes' }),
        ],
        [
            'result with null newlyMastered',
            (s) => Object.assign(s.quiz.results[0], { correct: true, newlyMastered: null }),
        ],
        ['wrong result marked newly mastered', (s) => (s.quiz.results[0].newlyMastered = true)],
        [
            'ungraded result marked newly mastered',
            (s) =>
                Object.assign(s.quiz.results[0], {
                    correct: true,
                    nextDue: null,
                    reviewedAt: null,
                    newlyMastered: true,
                }),
        ],
    ])('rejects a quiz session with %s', (_, mutate) => {
        const session = plainQuiz();
        mutate(session);
        expect(roundTrip(session)).toBeNull();
    });

    it('rejects every card id that is no longer in the content', () => {
        const storage = new MemoryStorage();
        savePersistedSession(storage, quizSession());
        const without = new Set([...VALID_IDS].filter((id) => id !== 'hello-cat-01'));
        expect(loadPersistedSession(storage, without)).toBeNull();
    });
});

describe('Cat Paw hint', () => {
    function hintedState(answer: 'open' | 'correct' | 'wrong' = 'open'): QuizProgressState {
        const [hello, thanks] = POOL;
        const question = buildQuestion(thanks, 'match', POOL, seeded(3));
        expect(question.options).toHaveLength(4);
        const [standing, ...eliminated] = [0, 1, 2, 3].filter((i) => i !== question.correctIndex);
        return {
            queue: [
                buildQuestion(hello, 'match', POOL, seeded(4)),
                question,
                buildQuestion(hello, 'match', POOL, seeded(5), true),
            ],
            index: 1,
            selected: { open: null, correct: question.correctIndex, wrong: standing }[answer],
            results: [],
            hint: { eliminated },
        };
    }

    function load(quiz: unknown): PersistedSession | null {
        return roundTrip({ ...quizSession(), quiz });
    }

    it.each(['open', 'correct', 'wrong'] as const)('survives save, load and refresh (%s)', (answer) => {
        const state = hintedState(answer);
        const restored = load(state)?.quiz;
        expect(restored).toEqual(state);
        expect(restored && refreshQuizState(restored, POOL)).toEqual(state);
    });

    it('accepts a session stored without a hint', () => {
        const state = hintedState();
        delete state.hint;
        const restored = load(state)?.quiz;
        expect(restored).toEqual(state);
        expect(restored).not.toHaveProperty('hint');
        expect(restored && refreshQuizState(restored, POOL)).not.toHaveProperty('hint');
    });

    it('expects one eliminated option when the question has three', () => {
        const state = hintedState();
        const question = choice(state.queue[1]);
        const dropped = question.correctIndex === 3 ? 0 : 3;
        question.options.splice(dropped, 1);
        if (dropped < question.correctIndex) question.correctIndex -= 1;
        const wrong = [0, 1, 2].filter((i) => i !== question.correctIndex);
        expect(load({ ...state, hint: { eliminated: [wrong[0]] } })).not.toBeNull();
        expect(load({ ...state, hint: { eliminated: wrong } })).toBeNull();
    });

    it.each<[string, (s: QuizProgressState, eliminated: number[]) => unknown]>([
        ['a null hint', () => null],
        ['a non-object hint', () => true],
        ['an array hint', (_, eliminated) => eliminated],
        ['no eliminated list', () => ({})],
        ['a non-array eliminated list', () => ({ eliminated: '01' })],
        ['nothing eliminated', () => ({ eliminated: [] })],
        ['too few eliminated', (_, [a]) => ({ eliminated: [a] })],
        [
            'every wrong option eliminated',
            (s) => ({ eliminated: [0, 1, 2, 3].filter((i) => i !== choice(s.queue[1]).correctIndex) }),
        ],
        ['the same option twice', (_, [a]) => ({ eliminated: [a, a] })],
        ['the correct option eliminated', (s, [a]) => ({ eliminated: [a, choice(s.queue[1]).correctIndex] })],
        ['an index past the options', (_, [a]) => ({ eliminated: [a, 4] })],
        ['a negative index', (_, [a]) => ({ eliminated: [-1, a] })],
        ['a fractional index', (_, [a]) => ({ eliminated: [a, 0.5] })],
        ['a string index', (_, [a, b]) => ({ eliminated: [a, String(b)] })],
    ])('rejects %s, open or answered', (_, makeHint) => {
        for (const answer of ['open', 'correct'] as const) {
            const state = hintedState(answer);
            expect(load({ ...state, hint: makeHint(state, state.hint?.eliminated ?? []) })).toBeNull();
        }
    });

    it('rejects an eliminated option as the picked one', () => {
        const state = hintedState();
        expect(load({ ...state, selected: state.hint?.eliminated[0] })).toBeNull();
    });

    it('rejects a hint on a retry', () => {
        const state = hintedState();
        state.queue[1].isRetry = true;
        expect(load(state)).toBeNull();
    });

    it('rejects a hint on a finished quiz', () => {
        const state = hintedState();
        expect(load({ ...state, index: state.queue.length })).toBeNull();
    });

    it('rejects a hint on a question with too few options to eliminate any', () => {
        const state = hintedState();
        const question = choice(state.queue[1]);
        const correct = question.options[question.correctIndex];
        const other = question.options[(question.correctIndex + 1) % 4];
        state.queue[1] = { ...question, options: [correct, other], correctIndex: 0 };
        expect(load({ ...state, hint: undefined })).not.toBeNull();
        expect(load({ ...state, hint: { eliminated: [] } })).toBeNull();
        expect(load({ ...state, hint: { eliminated: [1] } })).toBeNull();
    });
});

describe('graded answer', () => {
    const REVIEWED_AT = '2026-11-25T10:00:00.000Z';

    function progressOf(cardId: string, pairKey: UserPairProgress['pairKey'] = 'en->ja'): UserPairProgress {
        return reviewProgress(pairKey, cardId, undefined, Grade.Good, new Date('2026-11-20T10:00:00.000Z'));
    }

    function gradedState(tracked: boolean, selected: number | null): QuizProgressState & { graded: GradedAnswer } {
        const state = quizState();
        const before = tracked ? progressOf(state.queue[state.index].card.id) : null;
        return { ...state, selected, graded: { before, reviewedAt: REVIEWED_AT } };
    }

    function load(quiz: unknown): QuizProgressState | undefined {
        return roundTrip({ ...quizSession(), quiz })?.quiz;
    }

    it.each([
        ['answered, tracked before', true, 2],
        ['answered, untracked before', false, 2],
        ['undone, tracked before', true, null],
        ['undone, untracked before', false, null],
    ])('survives save, load and refresh (%s)', (_, tracked, selected) => {
        const state = gradedState(tracked, selected);
        const restored = load(state);
        expect(restored).toEqual(state);
        expect(restored && refreshQuizState(restored, POOL)).toEqual(state);
    });

    it('accepts an answer stored without it (older build)', () => {
        const restored = load(quizState());
        expect(restored?.selected).toBe(2);
        expect(restored).not.toHaveProperty('graded');
    });

    it.each<[string, (graded: GradedAnswer) => unknown]>([
        ['a null value', () => null],
        ['a non-object', () => true],
        ['an array', (g) => [g]],
        ['no reviewedAt', ({ before }) => ({ before })],
        ['a bad reviewedAt', (g) => ({ ...g, reviewedAt: 'soon' })],
        ['a non-string reviewedAt', (g) => ({ ...g, reviewedAt: 5 })],
        ['no before', ({ reviewedAt }) => ({ reviewedAt })],
        ['an incomplete before', (g) => ({ ...g, before: { ...g.before, fsrs: undefined } })],
        ['a non-numeric repetitions', (g) => ({ ...g, before: { ...g.before, repetitions: '1' } })],
        ['the progress of another card', (g) => ({ ...g, before: progressOf('yes-cat-01') })],
        ['the progress of another pair', (g) => ({ ...g, before: { ...g.before, pairKey: 'vi->ja' } })],
    ])('rejects %s, answered or undone', (_, tamper) => {
        for (const selected of [2, null]) {
            const state = gradedState(true, selected);
            expect(state.queue[state.index].card.id).not.toBe('yes-cat-01');
            expect(load({ ...state, graded: tamper(state.graded) })).toBeUndefined();
        }
    });

    it('rejects it on a retry', () => {
        const state = gradedState(false, null);
        const index = state.queue.findIndex((q) => q.isRetry);
        expect(load({ ...state, index, graded: undefined })).toBeDefined();
        expect(load({ ...state, index })).toBeUndefined();
    });

    it('rejects it on a finished quiz', () => {
        const state = gradedState(false, null);
        expect(load({ ...state, index: state.queue.length })).toBeUndefined();
    });
});

describe('recall question', () => {
    const [hello] = POOL;
    const REVIEWED_AT = '2026-11-25T10:00:00.000Z';
    const graded: GradedAnswer = {
        before: reviewProgress('en->ja', hello.id, undefined, Grade.Good, new Date('2026-11-20T10:00:00.000Z')),
        reviewedAt: REVIEWED_AT,
    };
    const base: QuizProgressState = {
        queue: buildQuiz([hello], POOL, seeded(1), new Set([hello.id])),
        index: 0,
        selected: null,
        results: [],
    };
    const result = { card: hello, correct: true, nextDue: '2026-12-25T10:00:00.000Z', reviewedAt: REVIEWED_AT };

    function load(quiz: unknown): QuizProgressState | undefined {
        return roundTrip({ ...quizSession(), quiz })?.quiz;
    }

    it.each<[string, QuizProgressState]>([
        ['before reveal', base],
        ['revealed', { ...base, revealed: true }],
        ['graded', { ...base, revealed: true, selected: 3, graded, results: [result] }],
        ['undone', { ...base, revealed: true, graded }],
    ])('survives save, load and refresh (%s)', (_, state) => {
        expect(state.queue[0].mode).toBe('recall');
        const restored = load(state);
        expect(restored).toEqual(state);
        expect(restored && refreshQuizState(restored, POOL)).toEqual(state);
    });

    it('takes the current content of its card', () => {
        const changed = { ...hello, target: { text: 'やあ' } };
        const refreshed = refreshQuizState(base, [changed, ...POOL.slice(1)]);
        expect(refreshed?.queue[0].card).toBe(changed);
        expect(refreshQuizState(base, POOL.slice(1))).toBeNull();
    });

    it.each<[string, unknown]>([
        ['a grade without the answer shown', { ...base, selected: 2, graded }],
        ['a stored grade without the answer shown', { ...base, graded }],
        ['a picked grade that was never stored', { ...base, revealed: true, selected: 2 }],
        ['a grade past Easy', { ...base, revealed: true, selected: 4, graded }],
        ['a negative grade', { ...base, revealed: true, selected: -1, graded }],
        ['revealed: false', { ...base, revealed: false }],
        ['a non-boolean revealed', { ...base, revealed: 'yes' }],
        ['a hint', { ...base, hint: { eliminated: [1, 2] } }],
        ['a retry', { ...base, queue: [{ ...base.queue[0], isRetry: true }] }],
        ['options', { ...base, queue: [{ ...base.queue[0], options: [] }] }],
        ['a correctIndex', { ...base, queue: [{ ...base.queue[0], correctIndex: 0 }] }],
        ['an answer shown past the end', { ...base, index: 1, revealed: true }],
    ])('rejects %s', (_, state) => {
        expect(load(state)).toBeUndefined();
    });

    it('rejects a shown answer on a multiple-choice question', () => {
        const queue = [buildQuestion(hello, 'match', POOL, seeded(1))];
        expect(load({ ...base, queue })).toBeDefined();
        expect(load({ ...base, queue, revealed: true })).toBeUndefined();
    });
});

describe('tiles question', () => {
    const hungry: PairCard = { ...POOL[2], target: { ...POOL[2].target, tiles: ['お腹', 'が', '空きました'] } };
    const water: PairCard = { ...POOL[3], target: { ...POOL[3].target, tiles: ['水', 'を', 'ください'] } };
    const pool = [hungry, water, POOL[0]];
    const REVIEWED_AT = '2026-11-25T10:00:00.000Z';
    const graded: GradedAnswer = { before: null, reviewedAt: REVIEWED_AT };
    const queue = buildQuiz([hungry], pool, () => 0.99, new Set([hungry.id]));
    const [question] = queue;
    if (question.mode !== 'tiles') throw new Error('not a tiles question');
    const right = ['お腹', 'が', '空きました'].map((tile) => question.bank.indexOf(tile));
    const base: QuizProgressState = { queue, index: 0, selected: null, results: [] };
    const result = { card: hungry, correct: true, nextDue: '2026-12-25T10:00:00.000Z', reviewedAt: REVIEWED_AT };
    const checked: QuizProgressState = { ...base, tray: right, selected: 0, graded, results: [result] };
    const missed: QuizProgressState = {
        ...checked,
        tray: [right[1]],
        results: [{ ...result, correct: false }],
    };

    function load(quiz: unknown): QuizProgressState | undefined {
        return roundTrip({ ...quizSession(), quiz })?.quiz;
    }

    it.each<[string, QuizProgressState]>([
        ['untouched', base],
        ['partly filled', { ...base, tray: [right[1], right[0]] }],
        ['emptied', { ...base, tray: [] }],
        ['checked right', checked],
        ['checked wrong', missed],
        ['undone', { ...base, tray: right, graded }],
    ])('survives save, load and refresh (%s)', (_, state) => {
        const restored = load(state);
        expect(restored).toEqual(state);
        expect(restored && refreshQuizState(restored, pool)).toEqual(state);
    });

    it.each<[string, unknown]>([
        ['a tray that is not a list', { ...base, tray: 1 }],
        ['a repeated chip', { ...base, tray: [0, 0] }],
        ['a chip past the bank', { ...base, tray: [question.bank.length] }],
        ['a negative chip', { ...base, tray: [-1] }],
        ['a fractional chip', { ...base, tray: [0.5] }],
        ['a check without a tray', { ...checked, tray: undefined }],
        ['a check of an empty tray', { ...checked, tray: [], results: [{ ...result, correct: false }] }],
        ['a check without its grade', { ...checked, graded: undefined }],
        ['a check without its result', { ...checked, results: [] }],
        ['a right result for a wrong tray', { ...checked, tray: [right[1]] }],
        ['a wrong result for a right tray', { ...checked, results: [{ ...result, correct: false }] }],
        ['another selected value', { ...checked, selected: 1 }],
        ['a hint', { ...base, hint: { eliminated: [1, 2] } }],
        ['a revealed answer', { ...base, revealed: true }],
        ['a retry', { ...base, queue: [{ ...question, isRetry: true }] }],
        ['options', { ...base, queue: [{ ...question, options: [] }] }],
        ['an empty chip', { ...base, queue: [{ ...question, bank: [...question.bank, ''] }] }],
        ['a tray past the end', { ...base, index: 1, tray: [] }],
        [
            'a tray on a recall question',
            { ...base, queue: buildQuiz([POOL[0]], pool, () => 0, new Set([POOL[0].id])), tray: [] },
        ],
    ])('rejects %s', (_, state) => {
        expect(load(state)).toBeUndefined();
    });

    it.each<[string, string[]]>([
        ['a missing tile', question.bank.filter((tile) => tile !== 'が')],
        ['a chip from nowhere', [...question.bank, 'にせもの']],
    ])('is dropped on refresh for %s', (_, bank) => {
        expect(refreshQuizState({ ...base, queue: [{ ...question, bank }] }, pool)).toBeNull();
    });

    it('is dropped on refresh once its card lost its tiles', () => {
        expect(refreshQuizState(base, [POOL[2], water, POOL[0]])).toBeNull();
    });
});

describe('refreshQuizState', () => {
    const [hello, thanks, hungry] = POOL;

    function storedState(): QuizProgressState {
        const rng = seeded(11);
        const state: QuizProgressState = {
            queue: [
                buildQuestion(hello, 'match', POOL, rng),
                buildQuestion(hungry, 'reading', POOL, rng),
                buildQuestion(thanks, 'meaning', POOL, rng),
            ],
            index: 1,
            selected: null,
            results: [
                {
                    card: hello,
                    correct: true,
                    nextDue: '2026-11-26T10:00:00.000Z',
                    reviewedAt: '2026-11-25T10:00:00.000Z',
                },
            ],
        };
        return JSON.parse(JSON.stringify(state)) as QuizProgressState;
    }

    function poolWith(id: string, edit: (card: PairCard) => PairCard): PairCard[] {
        return POOL.map((card) => (card.id === id ? edit(card) : card));
    }

    function wrong(question: ChoiceQuestion): number {
        return (question.correctIndex + 1) % question.options.length;
    }

    function distractorCard(question: ChoiceQuestion): PairCard {
        const option = question.options.find((_, i) => i !== question.correctIndex);
        const card = POOL.find((c) => c.target.text === option?.text);
        if (!card) throw new Error('distractor card not found');
        return card;
    }

    it('keeps a quiz built from the current content, with its cards swapped for the current ones', () => {
        const stored = storedState();
        expect(stored.queue.map((q) => q.mode)).toEqual(['match', 'reading', 'meaning']);
        const refreshed = refreshQuizState(stored, POOL);
        expect(refreshed).toEqual(stored);
        expect(refreshed?.queue[0].card).toBe(hello);
        expect(refreshed?.queue[1].card).toBe(hungry);
        expect(refreshed?.queue[2].card).toBe(thanks);
        expect(refreshed?.results[0].card).toBe(hello);
    });

    it('keeps a generated quiz with retries', () => {
        const state = quizState();
        expect(refreshQuizState(JSON.parse(JSON.stringify(state)) as QuizProgressState, POOL)).toEqual(state);
    });

    it.each<[string, () => PairCard[]]>([
        [
            'a question card whose target text changed',
            () => poolWith(hello.id, (c) => ({ ...c, target: { text: 'やあ' } })),
        ],
        [
            'a question card whose source text changed',
            () => poolWith(thanks.id, (c) => ({ ...c, source: { text: 'Thanks' } })),
        ],
        [
            'a question card whose image changed',
            () => poolWith(thanks.id, (c) => ({ ...c, imageUrl: '/cats/other.jpg' })),
        ],
        [
            'a question card whose reading changed',
            () => poolWith(hungry.id, (c) => ({ ...c, target: { ...c.target, readingText: 'おなかがへった' } })),
        ],
        [
            'a reading question card that lost its reading aid',
            () => poolWith(hungry.id, (c) => ({ ...c, target: { text: c.target.text } })),
        ],
        [
            'a distractor card whose text changed',
            () => {
                const card = distractorCard(choice(storedState().queue[0]));
                return poolWith(card.id, (c) => ({ ...c, target: { ...c.target, text: 'ちがう' } }));
            },
        ],
        ['a question card that is gone', () => POOL.filter((c) => c.id !== thanks.id)],
    ])('rejects content with %s', (_, pool) => {
        expect(refreshQuizState(storedState(), pool())).toBeNull();
    });

    it.each<[string, (s: QuizProgressState) => void]>([
        ['a tampered option image', (s) => (choice(s.queue[2]).options[wrong(choice(s.queue[2]))].imageUrl = '/x.jpg')],
        [
            'a tampered correct image',
            (s) => (choice(s.queue[2]).options[choice(s.queue[2]).correctIndex].imageUrl = '/x.jpg'),
        ],
        ['a tampered option text', (s) => (choice(s.queue[0]).options[wrong(choice(s.queue[0]))].text = 'にせもの')],
        ['a tampered reading option', (s) => (choice(s.queue[1]).options[wrong(choice(s.queue[1]))].text = 'にせもの')],
        ['a tampered option language', (s) => (choice(s.queue[0]).options[0].lang = 'es')],
        ['a wrong correct option', (s) => (choice(s.queue[0]).correctIndex = wrong(choice(s.queue[0])))],
        ['a wrong correct reading', (s) => (choice(s.queue[1]).correctIndex = wrong(choice(s.queue[1])))],
        ['a mode swapped for another', (s) => (s.queue[0].mode = 'meaning')],
        ['duplicate options', (s) => (choice(s.queue[0]).options[1] = { ...choice(s.queue[0]).options[0] })],
        ['a question card id that is gone', (s) => (s.queue[0].card.id = 'gone-cat-01')],
        ['a result card id that is gone', (s) => (s.results[0].card.id = 'gone-cat-01')],
    ])('rejects a stored quiz with %s', (_, mutate) => {
        const stored = storedState();
        mutate(stored);
        expect(refreshQuizState(stored, POOL)).toBeNull();
    });
});

describe('option segments', () => {
    const hungry = POOL[2];

    function restored(): { quiz: QuizProgressState; question: ChoiceQuestion } {
        const question = buildQuestion(hungry, 'match', POOL, seeded(3));
        const quiz: QuizProgressState = { queue: [question], index: 0, selected: null, results: [] };
        const loaded = roundTrip({ ...quizSession(), quiz })?.quiz;
        if (!loaded) throw new Error('session was rejected');
        expect(loaded).toEqual(quiz);
        return { quiz: loaded, question: choice(loaded.queue[0]) };
    }

    it('survive save, load and refresh', () => {
        const { quiz, question } = restored();
        expect(question.options[question.correctIndex].segments).toEqual(hungry.target.segments);
        expect(refreshQuizState(quiz, POOL)).toEqual(quiz);
    });

    it.each<[string, (question: ChoiceQuestion) => void]>([
        [
            'a tampered segment reading',
            (q) =>
                (q.options[q.correctIndex].segments = hungry.target.segments?.map((s) =>
                    s.reading === 'なか' ? { ...s, reading: 'はら' } : s,
                )),
        ],
        [
            'a tampered segment text',
            (q) =>
                (q.options[q.correctIndex].segments = hungry.target.segments?.map((s) =>
                    s.text === 'が' ? { text: 'は' } : s,
                )),
        ],
        ['its segments removed (stored before they existed)', (q) => delete q.options[q.correctIndex].segments],
        [
            'segments added to an option without any',
            (q) => {
                const plain = q.options.find((o) => o.reading === null);
                if (!plain) throw new Error('no kana-only option');
                plain.segments = [{ text: plain.text }];
            },
        ],
    ])('rejects a stored option with %s', (_, mutate) => {
        const { quiz, question } = restored();
        mutate(question);
        expect(refreshQuizState(quiz, POOL)).toBeNull();
    });

    it('rejects segments on a Reading Recognition option', () => {
        const question = buildQuestion(hungry, 'reading', POOL, seeded(3));
        const quiz: QuizProgressState = { queue: [question], index: 0, selected: null, results: [] };
        expect(refreshQuizState(quiz, POOL)).toEqual(quiz);
        question.options[question.correctIndex].segments = hungry.target.segments;
        expect(refreshQuizState(quiz, POOL)).toBeNull();
    });

    it('rejects content whose segments changed since the quiz was stored', () => {
        const pool = POOL.map((c) => (c.id === hungry.id ? { ...c, target: { ...c.target, segments: undefined } } : c));
        expect(refreshQuizState(restored().quiz, pool)).toBeNull();
    });
});

describe('quizFirstTryTotal', () => {
    it('counts only first-try questions, not appended retries', () => {
        const state = quizState();
        expect(state.queue).toHaveLength(5);
        expect(quizFirstTryTotal(state)).toBe(4);
    });

    it('is zero for an empty queue', () => {
        expect(quizFirstTryTotal({ queue: [], index: 0, selected: null, results: [] })).toBe(0);
    });
});
