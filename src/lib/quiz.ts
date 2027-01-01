import type { LanguageCode, PhraseSegment } from '@/types/card';

import { phraseTiles, readingAid, readingSegments, type PairCard } from './pair';
import { Grade, GRADES } from './srs';

export type ChoiceMode = 'match' | 'reading' | 'meaning';
export type QuizMode = ChoiceMode | 'recall' | 'tiles';

export const QUIZ_MODE_LABELS: Record<QuizMode, string> = {
    match: 'Cat-to-Phrase Match',
    reading: 'Reading Recognition',
    meaning: 'Phrase-to-Meaning Match',
    recall: 'Think, Then Reveal',
    tiles: 'Phrase Builder',
};

export interface QuizOption {
    key: string;
    text: string;
    lang: LanguageCode;
    reading: string | null;
    segments?: readonly PhraseSegment[];
    imageUrl: string | null;
}

export interface ChoiceQuestion {
    key: string;
    mode: ChoiceMode;
    card: PairCard;
    options: QuizOption[];
    correctIndex: number;
    isRetry: boolean;
}

interface RecallQuestion {
    key: string;
    mode: 'recall';
    card: PairCard;
    isRetry: false;
}

export interface TilesQuestion {
    key: string;
    mode: 'tiles';
    card: PairCard;
    /** The shuffled chips: the phrase's tiles and the distractors. A chip is its index here, never its text. */
    bank: string[];
    isRetry: false;
}

export type QuizQuestion = ChoiceQuestion | RecallQuestion | TilesQuestion;

export type Rng = () => number;

const OPTION_COUNT = 4;

const MAX_HINT_ELIMINATIONS = 2;

const MIN_DISTRACTOR_TILES = 2;
const MAX_DISTRACTOR_TILES = 3;

const words = (list: string): ReadonlySet<string> => new Set(list.split(' '));

// Words that could slot into a phrase beside its own and still read right. Compared without punctuation.
const FUNCTION_WORDS: Record<LanguageCode, ReadonlySet<string>> = {
    en: words(
        'a an the and or but so of to in on at for from with by as is are am was were be been do does did not no ' +
            'i im me my you your he him his she her it its we us our they them their this that these those',
    ),
    es: words(
        'el la los las un una unos unas al del de a en con por para y e o u ni que no se me te nos le les lo ' +
            'yo tú él ella mi mis tu tus su sus es son está están soy este esta ese esa esto eso',
    ),
    vi: words(
        'là của và hay hoặc ở tại trong trên với cho từ đến về cái con chiếc những các một không thì mà ' +
            'đã đang sẽ bị được này đó kia ấy',
    ),
    ko: words('은 는 이 가 을 를 에 의 도 로 와 과 그 저 안 못 좀 더 및 것 수'),
    ja: words(
        'は が を に へ で と も の や か ね よ な わ ぞ し って から まで より ので のに けど けれど だけ など ' +
            'しか ばかり ぐらい くらい には では とは にも でも への での からは までに それから そして しかし もし 例えば',
    ),
};

const JA_COPULA =
    /^(?:で(?:す|した|しょう)|(?:では|じゃ)(?:ない|ありません|なかった).*|だ(?:った|ろう)?|なん(?:です|だ))[かねよ]*$/;
const JA_KANJI_STEM = /[\p{Script=Han}々]+/u;
const JA_ENDING =
    /(?:ませんでした|ましょう|ました|ません|ます|でした|でしょう|です|だった|かった|くない|ない|だ|た|る)[かねよ]?$/;

// Rough stems that fold politeness, tense and number. Folding too much only costs a candidate distractor.
const STEMMERS: Record<LanguageCode, (word: string) => string> = {
    en: (word) => word.replace(/(?<=..)(?:ing|ed|es|s|e)$/, ''),
    es: (word) => word.replace(/(?<=..)(?:os|as|es|o|a|e|s)$/, ''),
    vi: (word) => word,
    ko: (word) => word.replace(/(?<=.)(?:습니다|입니다|이에요|예요|어요|아요|요|다)$/, ''),
    ja: (word) => JA_KANJI_STEM.exec(word)?.[0] ?? word.replace(/^[おご](?=..)/, '').replace(JA_ENDING, ''),
};

export function supportsReadingQuiz(card: PairCard): boolean {
    return readingAid(card.target) !== null;
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}

function* neighbours(card: PairCard, pool: readonly PairCard[], rng: Rng): Generator<PairCard> {
    yield* shuffle(
        pool.filter((c) => c.level === card.level && c.id !== card.id),
        rng,
    );
    yield* shuffle(
        pool.filter((c) => c.level !== card.level),
        rng,
    );
}

function targetOption(card: PairCard): QuizOption {
    const segments = readingSegments(card.target);
    return {
        key: card.id,
        text: card.target.text,
        lang: card.targetLang,
        reading: readingAid(card.target),
        ...(segments ? { segments } : {}),
        imageUrl: null,
    };
}

function meaningOption(card: PairCard): QuizOption {
    return { key: card.id, text: card.source.text, lang: card.sourceLang, reading: null, imageUrl: card.imageUrl };
}

function readingOption(text: string, lang: LanguageCode): QuizOption {
    return { key: `reading:${text}`, text, lang, reading: null, imageUrl: null };
}

function* readingCandidates(
    distractors: readonly string[],
    others: Iterable<PairCard>,
    lang: LanguageCode,
): Generator<QuizOption> {
    for (const text of distractors) yield readingOption(text, lang);
    for (const { target } of others) {
        const reading = readingAid(target);
        if (reading) yield readingOption(reading, lang);
    }
}

function* mapLazily<T, U>(items: Iterable<T>, transform: (item: T) => U): Generator<U> {
    for (const item of items) yield transform(item);
}

function assemble(
    card: PairCard,
    mode: ChoiceMode,
    correct: QuizOption,
    candidates: Iterable<QuizOption>,
    rng: Rng,
    isRetry: boolean,
): ChoiceQuestion {
    const seen = new Set([correct.text]);
    const distractors: QuizOption[] = [];
    for (const option of candidates) {
        if (distractors.length >= OPTION_COUNT - 1) break;
        if (seen.has(option.text)) continue;
        seen.add(option.text);
        distractors.push({ ...option, key: `d${distractors.length}` });
    }

    const options = shuffle([{ ...correct, key: 'correct' }, ...distractors], rng);
    return {
        key: `${mode}:${card.id}:${isRetry ? 'retry' : 'first'}`,
        mode,
        card,
        options,
        correctIndex: options.findIndex((o) => o.key === 'correct'),
        isRetry,
    };
}

export function buildQuestion(
    card: PairCard,
    mode: ChoiceMode,
    pool: readonly PairCard[],
    rng: Rng,
    isRetry = false,
): ChoiceQuestion {
    const others = neighbours(card, pool, rng);
    const reading = readingAid(card.target);

    if (mode === 'reading' && reading) {
        const lang = card.targetLang;
        const distractors = shuffle(card.target.readingDistractors ?? [], rng);
        const candidates = readingCandidates(distractors, others, lang);
        return assemble(card, 'reading', readingOption(reading, lang), candidates, rng, isRetry);
    }

    if (mode === 'reading' || mode === 'meaning') {
        return assemble(card, 'meaning', meaningOption(card), mapLazily(others, meaningOption), rng, isRetry);
    }

    return assemble(card, 'match', targetOption(card), mapLazily(others, targetOption), rng, isRetry);
}

const bareWord = (tile: string) =>
    tile
        .normalize('NFC')
        .toLowerCase()
        .replace(/[\p{P}\p{S}\s]/gu, '');

function wordKey(tile: string, lang: LanguageCode): string {
    const word = bareWord(tile);
    return STEMMERS[lang](word) || word;
}

function isFunctionWord(tile: string, lang: LanguageCode): boolean {
    const word = bareWord(tile);
    return word === '' || FUNCTION_WORDS[lang].has(word) || (lang === 'ja' && JA_COPULA.test(word));
}

// Japanese words that can take each other's place in a sentence.
const JA_SYNONYMS: readonly (readonly string[])[] = [
    'おいしい 美味しい',
    '気持ち 気分',
    '使用します 利用します',
    '今晩 今夜 夕方',
    '昼 昼間 午後',
    '仕事 職業',
    '考え 意見',
    '規則 法律',
    '市民 国民',
    '家 お宅',
    '所 ところ',
    'どこ どちら どれ',
    'それ あれ',
    'ここ この辺',
    'しかし でも',
    'それから そして',
    'いい 結構',
    '忙しい 大変',
    '休み 夏休み 連休',
    '恋人 彼 彼女',
    '話します 言います',
    '聞きます 質問します',
    '通います 行きます',
    'もう一度 また',
    'すぐに もうすぐ',
    'ご飯 食べ物',
    '旅行 観光',
    '小さい 少ない',
    '寒い 冷たい',
    '暑い 暖かい',
    '全然 あまり',
    'どうも ありがとう',
].map((group) => group.split(' '));

/** The word keys of the phrase's tiles, and of every word that could stand in for one of them. */
function takenWords(tiles: readonly string[], lang: LanguageCode): ReadonlySet<string> {
    const own = new Set(tiles.map((tile) => wordKey(tile, lang)));
    if (lang !== 'ja') return own;
    const synonyms = JA_SYNONYMS.map((group) => group.map((word) => wordKey(word, lang))).filter((keys) =>
        keys.some((key) => own.has(key)),
    );
    return new Set([...own, ...synonyms.flat()]);
}

/** The tiles of `others` that may sit in `card`'s bank without making a second right answer. */
function* distractorTiles(card: PairCard, others: Iterable<PairCard>, rng?: Rng): Generator<string> {
    const lang = card.targetLang;
    const taken = takenWords(phraseTiles(card.target, lang) ?? [], lang);
    for (const other of others) {
        if (other.id === card.id || bareWord(other.source.text) === bareWord(card.source.text)) continue;
        const tiles = phraseTiles(other.target, lang) ?? [];
        for (const tile of rng ? shuffle(tiles, rng) : tiles) {
            if (!isFunctionWord(tile, lang) && !taken.has(wordKey(tile, lang))) yield tile;
        }
    }
}

function buildTilesQuestion(
    card: PairCard,
    tiles: readonly string[],
    pool: readonly PairCard[],
    rng: Rng,
): TilesQuestion {
    const count = MIN_DISTRACTOR_TILES + Math.floor(rng() * (MAX_DISTRACTOR_TILES - MIN_DISTRACTOR_TILES + 1));
    const distractors: string[] = [];
    const seen = new Set<string>();
    for (const tile of distractorTiles(card, neighbours(card, pool, rng), rng)) {
        if (distractors.length >= count) break;
        const key = wordKey(tile, card.targetLang);
        if (seen.has(key)) continue;
        seen.add(key);
        distractors.push(tile);
    }
    const bank = shuffle([...tiles, ...distractors], rng);
    return { key: `tiles:${card.id}:first`, mode: 'tiles', card, bank, isRetry: false };
}

/** Whether `bank` holds every tile of the card's phrase, plus only distractors that `pool` could have supplied. */
export function isAllowedBank(card: PairCard, bank: readonly string[], pool: readonly PairCard[]): boolean {
    const tiles = phraseTiles(card.target, card.targetLang);
    if (!tiles) return false;
    const extras = [...bank];
    for (const tile of tiles) {
        const at = extras.indexOf(tile);
        if (at < 0) return false;
        extras.splice(at, 1);
    }
    if (extras.length > MAX_DISTRACTOR_TILES) return false;
    const allowed = new Set(distractorTiles(card, pool));
    return extras.every((tile) => allowed.has(tile) && bank.indexOf(tile) === bank.lastIndexOf(tile));
}

/** The most rows chips of these widths can wrap to, whichever of them are placed and in whatever order. */
export function mostTrayRows(widths: readonly number[], room: number, gap: number): number {
    // The most rows, then the widest last row, that the chips of each subset can end on.
    const worst: [rows: number, used: number][] = [[1, 0]];
    for (let chips = 1; chips < 1 << widths.length; chips += 1) {
        let best: [number, number] = [0, 0];
        for (let i = 0; i < widths.length; i += 1) {
            if (!(chips & (1 << i))) continue;
            const [rows, used] = worst[chips ^ (1 << i)];
            const width = Math.min(widths[i], room);
            const fits = used === 0 || used + gap + width <= room;
            const next: [number, number] = fits ? [rows, used ? used + gap + width : width] : [rows + 1, width];
            if (next[0] > best[0] || (next[0] === best[0] && next[1] > best[1])) best = next;
        }
        worst[chips] = best;
    }
    return worst[worst.length - 1][0];
}

/** Whether the chips in `tray` spell the phrase; chips with the same text are interchangeable. */
export function isTrayCorrect({ card, bank }: TilesQuestion, tray: readonly number[]): boolean {
    const tiles = phraseTiles(card.target, card.targetLang);
    const separator = card.targetLang === 'ja' ? '' : ' ';
    return tiles !== null && tray.map((i) => bank[i]).join(separator) === tiles.join(separator);
}

function buildRecallQuestion(card: PairCard): RecallQuestion {
    return { key: `recall:${card.id}:first`, mode: 'recall', card, isRetry: false };
}

/** The re-ask of a missed question; a recall or tiles card is asked in the same direction, with options. */
export function buildRetry({ card, mode }: QuizQuestion, pool: readonly PairCard[], rng: Rng): ChoiceQuestion {
    return buildQuestion(card, mode === 'recall' || mode === 'tiles' ? 'match' : mode, pool, rng, true);
}

/** How many answers can be picked: the options, the grades of a recall question (in `GRADES` order), or Check. */
export function answerCount(question: QuizQuestion): number {
    if (question.mode === 'tiles') return 1;
    return question.mode === 'recall' ? GRADES.length : question.options.length;
}

export function isRightAnswer(question: ChoiceQuestion | RecallQuestion, selected: number): boolean {
    return question.mode === 'recall' ? GRADES[selected] !== Grade.Again : selected === question.correctIndex;
}

export function hintEliminationCount(question: ChoiceQuestion): number {
    return Math.min(MAX_HINT_ELIMINATIONS, Math.max(0, question.options.length - 2));
}

export function pickEliminatedOptions(question: ChoiceQuestion, rng: Rng): number[] {
    const wrong = question.options.map((_, i) => i).filter((i) => i !== question.correctIndex);
    return shuffle(wrong, rng)
        .slice(0, hintEliminationCount(question))
        .sort((a, b) => a - b);
}

export function buildQuiz(
    cards: readonly PairCard[],
    pool: readonly PairCard[],
    rng: Rng,
    recallIds?: ReadonlySet<string>,
): QuizQuestion[] {
    const tilesOf = (card: PairCard) => (recallIds?.has(card.id) ? phraseTiles(card.target, card.targetLang) : null);
    // Drawn only when some card can be built from tiles, so other quizzes use `rng` as before.
    let tilesNext = cards.some((card) => tilesOf(card) !== null) && rng() >= 0.5;
    const rotation: ChoiceMode[] = ['match', 'reading', 'meaning'];
    let cursor = Math.floor(rng() * rotation.length);

    return shuffle(cards, rng).map((card) => {
        if (recallIds?.has(card.id)) {
            const tiles = tilesOf(card);
            if (!tiles) return buildRecallQuestion(card);
            const asTiles = tilesNext;
            tilesNext = !tilesNext;
            return asTiles ? buildTilesQuestion(card, tiles, pool, rng) : buildRecallQuestion(card);
        }
        const mode = rotation[cursor];
        cursor = (cursor + 1) % rotation.length;
        return buildQuestion(card, mode, pool, rng);
    });
}
