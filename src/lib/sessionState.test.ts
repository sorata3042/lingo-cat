import { describe, expect, it } from 'vitest';

import type { PairCard } from './pair';
import { buildQuestion, buildQuiz, type QuizQuestion, type Rng } from './quiz';
import {
    clearPersistedSession,
    loadPersistedSession,
    quizFirstTryTotal,
    refreshQuizState,
    savePersistedSession,
    SESSION_STORAGE_KEY,
    type PersistedSession,
    type QuizProgressState,
    type SessionStorageLike,
} from './sessionState';

/** Deterministic PRNG (mulberry32). */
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

function makeCard(id: string, source: string, target: string, reading: string | null = null): PairCard {
    return {
        id,
        level: 1,
        imageUrl: `/cats/${id}.jpg`,
        sourceLang: 'en',
        targetLang: 'ja',
        source: { text: source },
        target: { text: target, readingText: reading, readingDistractors: reading ? ['おなかがすいた'] : undefined },
    };
}

const POOL: PairCard[] = [
    makeCard('hello-cat-01', 'Hello', 'こんにちは'),
    makeCard('thank-you-cat-01', 'Thank you', 'ありがとう'),
    makeCard('hungry-cat-01', "I'm hungry", 'お腹が空きました', 'おなかがすきました'),
    makeCard('water-cat-01', 'Water please', '水をください', 'みずをください'),
    makeCard('yes-cat-01', 'Yes', 'はい'),
];
const VALID_IDS: ReadonlySet<string> = new Set(POOL.map((c) => c.id));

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
        queue: [...queue, buildQuestion(missed.card, missed.mode, POOL, seeded(8), true)],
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

/** Store an arbitrary (possibly invalid) value as JSON and load it back. */
function roundTrip(value: unknown): PersistedSession | null {
    const storage = new MemoryStorage();
    storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(value));
    return loadPersistedSession(storage, VALID_IDS);
}

/** A JSON-plain copy of a session to mutate in rejection tests. */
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

describe('refreshQuizState', () => {
    const [hello, thanks, hungry] = POOL;

    /** One question per mode, plus a graded result, as plain JSON (like a restored session). */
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

    /** POOL with the card `id` replaced by `edit(card)`. */
    function poolWith(id: string, edit: (card: PairCard) => PairCard): PairCard[] {
        return POOL.map((card) => (card.id === id ? edit(card) : card));
    }

    /** Index of an incorrect option of `question`. */
    function wrong(question: QuizQuestion): number {
        return (question.correctIndex + 1) % question.options.length;
    }

    /** The pool card a distractor of a `match` question was drawn from. */
    function distractorCard(question: QuizQuestion): PairCard {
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
                const card = distractorCard(storedState().queue[0]);
                return poolWith(card.id, (c) => ({ ...c, target: { ...c.target, text: 'ちがう' } }));
            },
        ],
        ['a question card that is gone', () => POOL.filter((c) => c.id !== thanks.id)],
    ])('rejects content with %s', (_, pool) => {
        expect(refreshQuizState(storedState(), pool())).toBeNull();
    });

    it.each<[string, (s: QuizProgressState) => void]>([
        ['a tampered option image', (s) => (s.queue[2].options[wrong(s.queue[2])].imageUrl = '/x.jpg')],
        ['a tampered correct image', (s) => (s.queue[2].options[s.queue[2].correctIndex].imageUrl = '/x.jpg')],
        ['a tampered option text', (s) => (s.queue[0].options[wrong(s.queue[0])].text = 'にせもの')],
        ['a tampered reading option', (s) => (s.queue[1].options[wrong(s.queue[1])].text = 'にせもの')],
        ['a tampered option language', (s) => (s.queue[0].options[0].lang = 'es')],
        ['a wrong correct option', (s) => (s.queue[0].correctIndex = wrong(s.queue[0]))],
        ['a wrong correct reading', (s) => (s.queue[1].correctIndex = wrong(s.queue[1]))],
        ['a mode swapped for another', (s) => (s.queue[0].mode = 'meaning')],
        ['duplicate options', (s) => (s.queue[0].options[1] = { ...s.queue[0].options[0] })],
        ['a question card id that is gone', (s) => (s.queue[0].card.id = 'gone-cat-01')],
        ['a result card id that is gone', (s) => (s.results[0].card.id = 'gone-cat-01')],
    ])('rejects a stored quiz with %s', (_, mutate) => {
        const stored = storedState();
        mutate(stored);
        expect(refreshQuizState(stored, POOL)).toBeNull();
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
