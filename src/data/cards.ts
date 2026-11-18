import type { ConceptCard } from '@/types/card';

/**
 * LingoCat seed syllabus: 24 concepts in 3 continuous levels of 8.
 *
 * - English (`en`) and Japanese (`ja`) are complete for every concept.
 * - Vietnamese (`vi`) and Spanish (`es`) cover Level 1, so pairs such as
 *   VI→JA and VI→ES are playable out of the box (Levels 2–3 show as
 *   "coming soon" for those pairs).
 *
 * Zero romaji: Japanese uses native script plus a hiragana `readingText`.
 * Kana-only phrases keep `readingText` equal to `text`; the UI hides the
 * duplicate and the reading quiz only uses phrases whose reading differs.
 *
 * Images: drop a photo at public/cats/<concept id>.jpg (e.g. hungry-cat-01.jpg);
 * until then the UI shows the concept's hand-picked TheCatAPI photo
 * (`catImageId`, resolved in src/lib/catImages.ts), or a neutral cat
 * placeholder. Browse and bookmark candidates with `npm run catapi`.
 */

/** Every level holds this many concepts. */
export const CARDS_PER_LEVEL = 8;

type ConceptInput = Omit<ConceptCard, 'id' | 'level' | 'levelTitle' | 'imageUrl'> & { slug: string };

function defineLevel(level: number, levelTitle: ConceptCard['levelTitle'], concepts: ConceptInput[]): ConceptCard[] {
    return concepts.map(({ slug, ...concept }) => {
        const id = `${slug}-cat-01`;
        return { id, level, levelTitle, imageUrl: `/cats/${id}.jpg`, ...concept };
    });
}

// ---------------------------------------------------------------------------
// Level 1 · Cat Greetings & Basics (en, ja, vi, es)
// ---------------------------------------------------------------------------

const LEVEL_1 = defineLevel(
    1,
    {
        en: 'Cat Greetings & Basics',
        ja: 'ねこのあいさつと基本',
        vi: 'Mèo chào hỏi & cơ bản',
        es: 'Saludos gatunos y lo básico',
    },
    [
        {
            slug: 'hello',
            catImageId: '3dv', // kitten waving a paw
            translations: {
                en: {
                    text: 'Hello',
                },
                ja: {
                    text: 'こんにちは',
                    readingText: 'こんにちは',
                    readingDistractors: ['こんにちわ', 'こんいちは', 'こんばんは'],
                },
                vi: {
                    text: 'Xin chào',
                },
                es: {
                    text: 'Hola',
                },
            },
        },
        {
            slug: 'thank-you',
            catImageId: '7qm', // kittens hugging
            translations: {
                en: {
                    text: 'Thank you',
                },
                ja: {
                    text: 'ありがとう',
                    readingText: 'ありがとう',
                    readingDistractors: ['ありかとう', 'ありがと', 'あいがとう'],
                },
                vi: {
                    text: 'Cảm ơn',
                },
                es: {
                    text: 'Gracias',
                },
            },
        },
        {
            slug: 'excuse-me',
            catImageId: 'b1o', // peeking around a door
            translations: {
                en: {
                    text: 'Excuse me',
                },
                ja: {
                    text: 'すみません',
                    readingText: 'すみません',
                    readingDistractors: ['すまみせん', 'しみません', 'すみまさん'],
                },
                vi: {
                    text: 'Xin lỗi',
                },
                es: {
                    text: 'Disculpe',
                },
            },
        },
        {
            slug: 'yes',
            catImageId: 'dup', // big toothy grin
            translations: {
                en: {
                    text: 'Yes',
                },
                ja: {
                    text: 'はい',
                    readingText: 'はい',
                    readingDistractors: ['ばい', 'ほい', 'はえ'],
                },
                vi: {
                    text: 'Vâng',
                },
                es: {
                    text: 'Sí',
                },
            },
        },
        {
            slug: 'no',
            catImageId: 'ZfqxG7ZHH', // grumpy Persian
            translations: {
                en: {
                    text: 'No',
                },
                ja: {
                    text: 'いいえ',
                    readingText: 'いいえ',
                    readingDistractors: ['いえい', 'いいい', 'いええ'],
                },
                vi: {
                    text: 'Không',
                },
                es: {
                    text: 'No',
                },
            },
        },
        {
            slug: 'please',
            catImageId: '47u', // big pleading eyes
            translations: {
                en: {
                    text: 'Please',
                },
                ja: {
                    text: 'お願いします',
                    readingText: 'おねがいします',
                    readingDistractors: ['おがんします', 'おねかいします', 'おねがいしまう'],
                },
                vi: {
                    text: 'Làm ơn',
                },
                es: {
                    text: 'Por favor',
                },
            },
        },
        {
            slug: 'dont-understand',
            catImageId: 'b8m', // puzzled Scottish Fold
            translations: {
                en: {
                    text: "I don't understand",
                },
                ja: {
                    text: '分かりません',
                    readingText: 'わかりません',
                    readingDistractors: ['ぶんかりません', 'ふんかりません', 'わかります'],
                },
                vi: {
                    text: 'Tôi không hiểu',
                },
                es: {
                    text: 'No entiendo',
                },
            },
        },
        {
            slug: 'good-morning',
            catImageId: 'jc', // huge yawn
            translations: {
                en: {
                    text: 'Good morning',
                },
                ja: {
                    text: 'おはようございます',
                    readingText: 'おはようございます',
                    readingDistractors: ['おはよございます', 'おはようごさいます', 'おはいようございます'],
                },
                vi: {
                    text: 'Chào buổi sáng',
                },
                es: {
                    text: 'Buenos días',
                },
            },
        },
    ],
);

// ---------------------------------------------------------------------------
// Level 2 · Lost Cat Travel (en, ja)
// ---------------------------------------------------------------------------

const LEVEL_2 = defineLevel(
    2,
    {
        en: 'Lost Cat Travel',
        ja: '迷子ねこの旅',
        vi: 'Mèo lạc đi du lịch',
        es: 'Viaje del gato perdido',
    },
    [
        {
            slug: 'where-station',
            catImageId: 'c1k', // lone kitten on an empty road
            translations: {
                en: {
                    text: 'Where is the station?',
                },
                ja: {
                    text: '駅はどこですか',
                    readingText: 'えきはどこですか',
                    readingDistractors: ['いきはどこですか', 'ゆきはどこですか', 'えいはどこですか'],
                },
            },
        },
        {
            slug: 'toilet',
            catImageId: 'dug', // next to a toilet and unrolled paper
            translations: {
                en: {
                    text: 'Toilet',
                },
                ja: {
                    text: 'お手洗い',
                    readingText: 'おてあらい',
                    readingDistractors: ['おしゅあらい', 'おてせんい', 'おてわらい'],
                },
            },
        },
        {
            slug: 'help',
            catImageId: 'e5h', // panicked face
            translations: {
                en: {
                    text: 'Help!',
                },
                ja: {
                    text: '助けて！',
                    readingText: 'たすけて！',
                    readingDistractors: ['じょけて！', 'たすかって！', 'たすけで！'],
                },
            },
        },
        {
            slug: 'left',
            catImageId: 'wLFWzKgkf', // looking left
            translations: {
                en: {
                    text: 'Left',
                },
                ja: {
                    text: '左',
                    readingText: 'ひだり',
                    readingDistractors: ['みぎ', 'ひたり', 'さ'],
                },
            },
        },
        {
            slug: 'right',
            catImageId: 'Y2MO5GWHO', // looking right
            translations: {
                en: {
                    text: 'Right',
                },
                ja: {
                    text: '右',
                    readingText: 'みぎ',
                    readingDistractors: ['ひだり', 'う', 'ゆう'],
                },
            },
        },
        {
            slug: 'ticket',
            catImageId: 'd38', // sitting on a packed suitcase
            translations: {
                en: {
                    text: 'Ticket',
                },
                ja: {
                    text: '切符',
                    readingText: 'きっぷ',
                    readingDistractors: ['きりふ', 'せっぷ', 'きっふ'],
                },
            },
        },
        {
            slug: 'train',
            catImageId: 'MjA1MTUwOQ', // walking along rail tracks
            translations: {
                en: {
                    text: 'Train',
                },
                ja: {
                    text: '電車',
                    readingText: 'でんしゃ',
                    readingDistractors: ['てんしゃ', 'でんくるま', 'でんじゃ'],
                },
            },
        },
        {
            slug: 'how-much',
            catImageId: 'b0m', // pawing at shop shelves
            translations: {
                en: {
                    text: 'How much is it?',
                },
                ja: {
                    text: 'いくらですか',
                    readingText: 'いくらですか',
                    readingDistractors: ['いくつですか', 'いぐらですか', 'いくらでしか'],
                },
            },
        },
    ],
);

// ---------------------------------------------------------------------------
// Level 3 · Hungry Cat Cafe (en, ja)
// ---------------------------------------------------------------------------

const LEVEL_3 = defineLevel(
    3,
    {
        en: 'Hungry Cat Cafe',
        ja: 'はらぺこねこカフェ',
        vi: 'Quán cà phê mèo đói',
        es: 'Café del gato hambriento',
    },
    [
        {
            slug: 'water-please',
            catImageId: 'adk', // drinking from a tap
            translations: {
                en: {
                    text: 'Water, please',
                },
                ja: {
                    text: 'お水をください',
                    readingText: 'おみずをください',
                    readingDistractors: ['おすいをください', 'おみすをください', 'おこおりをください'],
                },
            },
        },
        {
            slug: 'coffee',
            catImageId: 'dls', // nose in a mug
            translations: {
                en: {
                    text: 'Coffee',
                },
                ja: {
                    text: 'コーヒー',
                    readingText: 'コーヒー',
                    readingDistractors: ['コーシー', 'コヒー', 'コーヒ'],
                },
            },
        },
        {
            slug: 'delicious',
            catImageId: '9pf', // licking a spoon
            translations: {
                en: {
                    text: 'Delicious!',
                },
                ja: {
                    text: '美味しい！',
                    readingText: 'おいしい！',
                    readingDistractors: ['びみしい！', 'みあじしい！', 'おいし！'],
                },
            },
        },
        {
            slug: 'hungry',
            catImageId: 'cqm', // waiting by food bowls
            translations: {
                en: {
                    text: "I'm hungry",
                },
                ja: {
                    text: 'お腹が空きました',
                    readingText: 'おなかがすきました',
                    readingDistractors: ['おはらがすきました', 'おなかがあきました', 'おなかがからきました'],
                },
            },
        },
        {
            slug: 'check-please',
            catImageId: 'MTc4Mzc3MA', // waiter in a bow tie
            translations: {
                en: {
                    text: 'Check, please',
                },
                ja: {
                    text: 'お会計お願いします',
                    readingText: 'おかいけいおねがいします',
                    readingDistractors: [
                        'おあいけいおねがいします',
                        'おかいはかおねがいします',
                        'おかいきおねがいします',
                    ],
                },
            },
        },
        {
            slug: 'menu',
            catImageId: 'e5p', // reading a newspaper
            translations: {
                en: {
                    text: 'Menu',
                },
                ja: {
                    text: 'メニュー',
                    readingText: 'メニュー',
                    readingDistractors: ['メヌー', 'メニョー', 'メニュ'],
                },
            },
        },
        {
            slug: 'spicy',
            catImageId: '86a', // screaming
            translations: {
                en: {
                    text: 'Spicy',
                },
                ja: {
                    text: '辛い',
                    readingText: 'からい',
                    readingDistractors: ['つらい', 'しんい', 'からいい'],
                },
            },
        },
        {
            slug: 'delicious-fish',
            catImageId: 'ccb', // eyeing a counter full of fish
            translations: {
                en: {
                    text: 'Delicious fish',
                },
                ja: {
                    text: 'おいしい魚',
                    readingText: 'おいしいさかな',
                    readingDistractors: ['おいしいうお', 'おいしいぎょ', 'おいしいさけ'],
                },
            },
        },
    ],
);

export const CONCEPTS: readonly ConceptCard[] = [...LEVEL_1, ...LEVEL_2, ...LEVEL_3];
