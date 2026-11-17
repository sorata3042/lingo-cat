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
 * until then the UI shows a neutral cat placeholder.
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
            imageCaption: {
                en: 'A cat waving one paw at the door: "Hi, hooman!"',
                ja: '玄関で前足をふる猫「やあ、にんげん！」',
                vi: 'Mèo vẫy một chân ở cửa: "Chào con người!"',
                es: 'Un gato saluda con la patita en la puerta: «¡Hola, humano!»',
            },
            translations: {
                en: {
                    text: 'Hello',
                    grammarTip:
                        'Works at any time of day. "Hi" is its casual cousin; "Good day" is for very formal cats.',
                },
                ja: {
                    text: 'こんにちは',
                    readingText: 'こんにちは',
                    literalBreakdown: 'こんにち (today) + は (as for…) → "As for today…"',
                    grammarTip:
                        'The final は is the topic particle, so it sounds like わ. Use it from late morning to early evening; after dark, switch to こんばんは.',
                    readingDistractors: ['こんにちわ', 'こんいちは', 'こんばんは'],
                },
                vi: {
                    text: 'Xin chào',
                    literalBreakdown: 'Xin (to ask, politely) + chào (to greet) → "Politely, greetings"',
                    grammarTip:
                        'Polite and works at any hour. With friends, drop xin and add who you greet: Chào bạn ("Hi, friend").',
                },
                es: {
                    text: 'Hola',
                    literalBreakdown: 'Hola → "Hello"',
                    grammarTip:
                        'The h is always silent in Spanish. Add ¿Qué tal? ("How\'s it going?") to sound extra friendly.',
                },
            },
        },
        {
            slug: 'thank-you',
            imageCaption: {
                en: 'A cat receiving a gift fish, eyes closed in deep gratitude',
                ja: '魚のプレゼントをもらって、目を閉じて感謝する猫',
                vi: 'Mèo nhận quà là một con cá, nhắm mắt biết ơn',
                es: 'Un gato recibe un pescado de regalo y cierra los ojos, agradecido',
            },
            translations: {
                en: {
                    text: 'Thank you',
                    grammarTip: '"Thanks" is the casual version; "Thank you so much" adds an extra purr.',
                },
                ja: {
                    text: 'ありがとう',
                    readingText: 'ありがとう',
                    literalBreakdown: 'ありがとう ← 有り難い (hard to exist) → "This is so rare!"',
                    grammarTip:
                        'This plain form is casual. Add ございます (ありがとうございます) to be polite with strangers and staff.',
                    readingDistractors: ['ありかとう', 'ありがと', 'あいがとう'],
                },
                vi: {
                    text: 'Cảm ơn',
                    literalBreakdown: 'Cảm (to feel) + ơn (a favor) → "I feel your favor"',
                    grammarTip:
                        'Add a pronoun for warmth: Cảm ơn bạn ("thanks, friend"). In the South it is often spelled Cám ơn.',
                },
                es: {
                    text: 'Gracias',
                    literalBreakdown: 'Gracias → "Graces / thanks"',
                    grammarTip: 'Muchas gracias = "Thank you very much". The reply is De nada: literally "of nothing".',
                },
            },
        },
        {
            slug: 'excuse-me',
            imageCaption: {
                en: 'A cat squeezing between legs in a crowded hallway',
                ja: '混んだ廊下で人の足の間をすり抜ける猫',
                vi: 'Mèo lách qua chân người trong hành lang đông đúc',
                es: 'Un gato se cuela entre piernas en un pasillo lleno de gente',
            },
            translations: {
                en: {
                    text: 'Excuse me',
                    grammarTip:
                        'Use it to get attention or squeeze past. Say "Sorry" when you actually stepped on someone\'s tail.',
                },
                ja: {
                    text: 'すみません',
                    readingText: 'すみません',
                    literalBreakdown: 'すみません ← 済まない (it isn\'t settled) → "I can never repay this"',
                    grammarTip:
                        'One word covers "excuse me", "sorry" and even "thanks for the trouble". It is also how you call a waiter over.',
                    readingDistractors: ['すまみせん', 'しみません', 'すみまさん'],
                },
                vi: {
                    text: 'Xin lỗi',
                    literalBreakdown: 'Xin (to ask) + lỗi (fault) → "I ask about my fault"',
                    grammarTip:
                        'Means both "excuse me" and "sorry". Open any question with it: Xin lỗi, … ("Excuse me, …").',
                },
                es: {
                    text: 'Disculpe',
                    literalBreakdown: 'Disculpe → "Excuse (me)", a polite command',
                    grammarTip:
                        'Use Disculpe to get attention. Bumped into someone? Say Perdón. With friends, it becomes Disculpa.',
                },
            },
        },
        {
            slug: 'yes',
            imageCaption: {
                en: 'A cat nodding solemnly at a full food bowl',
                ja: '山盛りのごはん皿に、まじめにうなずく猫',
                vi: 'Mèo gật đầu nghiêm túc trước bát thức ăn đầy',
                es: 'Un gato asiente muy serio ante un plato lleno de comida',
            },
            translations: {
                en: {
                    text: 'Yes',
                    grammarTip: '"Yeah" and "yep" are casual; "Yes, please" is the polite way to accept a treat.',
                },
                ja: {
                    text: 'はい',
                    readingText: 'はい',
                    literalBreakdown: 'はい → "Yes / I hear you"',
                    grammarTip: 'Also means "I\'m listening" or "understood", so a はい isn\'t always agreement.',
                    readingDistractors: ['ばい', 'ほい', 'はえ'],
                },
                vi: {
                    text: 'Vâng',
                    literalBreakdown: 'Vâng → "Yes (politely)"',
                    grammarTip: 'The polite "yes" of the North. In the South you\'ll hear Dạ, and with friends just Ừ.',
                },
                es: {
                    text: 'Sí',
                    literalBreakdown: 'Sí → "Yes"',
                    grammarTip: 'The accent mark matters: sí means "yes", but si without it means "if".',
                },
            },
        },
        {
            slug: 'no',
            imageCaption: {
                en: 'A cat turning its head away from a bubble bath',
                ja: '泡風呂からぷいっと顔をそむける猫',
                vi: 'Mèo quay mặt đi khi thấy bồn tắm đầy bọt',
                es: 'Un gato gira la cabeza ante una bañera llena de espuma',
            },
            translations: {
                en: {
                    text: 'No',
                    grammarTip: '"No, thank you" softens it. "Nope" is playful and casual.',
                },
                ja: {
                    text: 'いいえ',
                    readingText: 'いいえ',
                    literalBreakdown: 'いいえ → "No"',
                    grammarTip:
                        'A flat いいえ can sound blunt. Speakers often soften "no" with ちょっと… ("that\'s a bit…") and let the sentence trail off.',
                    readingDistractors: ['いえい', 'いいい', 'いええ'],
                },
                vi: {
                    text: 'Không',
                    literalBreakdown: 'Không → "No / not / zero"',
                    grammarTip: 'Also turns statements into questions: Bạn đói không? = "Are you hungry (or not)?"',
                },
                es: {
                    text: 'No',
                    literalBreakdown: 'No → "No / not"',
                    grammarTip:
                        'Same word as English, and it also makes verbs negative: No entiendo = "I don\'t understand".',
                },
            },
        },
        {
            slug: 'please',
            imageCaption: {
                en: 'A cat with huge pleading eyes beside an empty bowl',
                ja: '空っぽのお皿の横で、うるうるの目でおねだりする猫',
                vi: 'Mèo mở to đôi mắt van nài bên cái bát trống',
                es: 'Un gato con ojos suplicantes junto a un plato vacío',
            },
            translations: {
                en: {
                    text: 'Please',
                    grammarTip: 'Put it at the start or the end: "Please, more fish" or "More fish, please".',
                },
                ja: {
                    text: 'お願いします',
                    readingText: 'おねがいします',
                    literalBreakdown: 'お (polite) + 願い (wish) + します (I do) → "I humbly make a wish"',
                    grammarTip: 'Name the thing first, then ask: コーヒー、お願いします = "Coffee, please".',
                    readingDistractors: ['おがんします', 'おねかいします', 'おねがいしまう'],
                },
                vi: {
                    text: 'Làm ơn',
                    literalBreakdown: 'Làm (to do) + ơn (a favor) → "Do (me) a favor"',
                    grammarTip:
                        'Put it first: Làm ơn cho tôi… ("Please give me…"). In shops, a polite ạ at the end often does the job.',
                },
                es: {
                    text: 'Por favor',
                    literalBreakdown: 'Por (for) + favor (favor) → "As a favor"',
                    grammarTip: 'Works at the start or end of any request: Un café, por favor.',
                },
            },
        },
        {
            slug: 'dont-understand',
            imageCaption: {
                en: 'A cat staring at a math textbook, head tilted',
                ja: '数学の教科書を見つめて首をかしげる猫',
                vi: 'Mèo nhìn chằm chằm vào sách toán, nghiêng đầu',
                es: 'Un gato mira un libro de matemáticas con la cabeza ladeada',
            },
            translations: {
                en: {
                    text: "I don't understand",
                    grammarTip:
                        '"Don\'t" = "do not". Follow up with "Could you say that again?" to keep the chat going.',
                },
                ja: {
                    text: '分かりません',
                    readingText: 'わかりません',
                    literalBreakdown: '分かり (understand) + ません (polite "not") → "Understand-not"',
                    grammarTip:
                        'Polite negative of 分かる ("to understand"). Japanese happily drops "I": who else would be confused?',
                    readingDistractors: ['ぶんかりません', 'ふんかりません', 'わかります'],
                },
                vi: {
                    text: 'Tôi không hiểu',
                    literalBreakdown: 'Tôi (I) + không (not) + hiểu (understand) → "I not understand"',
                    grammarTip: 'Verbs never change form in Vietnamese: put không in front to say "not".',
                },
                es: {
                    text: 'No entiendo',
                    literalBreakdown: 'No (not) + entiendo (I understand) → "Not I-understand"',
                    grammarTip:
                        'No pronoun needed: the -o ending already means "I". Add Más despacio, por favor to ask for slower.',
                },
            },
        },
        {
            slug: 'good-morning',
            imageCaption: {
                en: "A cat sitting on a sleeping human's face at sunrise",
                ja: '朝日の中、寝ている人の顔に座る猫',
                vi: 'Mèo ngồi lên mặt người đang ngủ lúc bình minh',
                es: 'Un gato sentado sobre la cara de alguien dormido al amanecer',
            },
            translations: {
                en: {
                    text: 'Good morning',
                    grammarTip: 'Use it until about noon. "Morning!" alone is the sleepy-cat casual version.',
                },
                ja: {
                    text: 'おはようございます',
                    readingText: 'おはようございます',
                    literalBreakdown: 'おはよう (it\'s early) + ございます (polite "it is") → "It is early!"',
                    grammarTip:
                        'With friends, just おはよう. Shift workers use it as their first greeting at any hour.',
                    readingDistractors: ['おはよございます', 'おはようごさいます', 'おはいようございます'],
                },
                vi: {
                    text: 'Chào buổi sáng',
                    literalBreakdown: 'Chào (greet) + buổi (session) + sáng (morning) → "Greetings, morning session"',
                    grammarTip:
                        'A bit textbook-y: in daily life most people just say Chào plus a name or kinship word.',
                },
                es: {
                    text: 'Buenos días',
                    literalBreakdown: 'Buenos (good) + días (days) → "Good days"',
                    grammarTip: 'Always plural! After noon switch to Buenas tardes, and at night Buenas noches.',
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
            imageCaption: {
                en: 'A cat with a tiny suitcase, lost under a station sign',
                ja: '小さなスーツケースを持って、駅の看板の下で迷う猫',
            },
            translations: {
                en: {
                    text: 'Where is the station?',
                    grammarTip: '"Where is" shrinks to "Where\'s" in speech. Swap in any place: "Where\'s the toilet?"',
                },
                ja: {
                    text: '駅はどこですか',
                    readingText: 'えきはどこですか',
                    literalBreakdown:
                        '駅 (station) + は (as for) + どこ (where) + です (is) + か (?) → "As for the station, where is it?"',
                    grammarTip:
                        'X はどこですか works for anything: トイレはどこですか. The か at the end is a spoken question mark.',
                    readingDistractors: ['いきはどこですか', 'ゆきはどこですか', 'えいはどこですか'],
                },
            },
        },
        {
            slug: 'toilet',
            imageCaption: {
                en: 'A cat sitting proudly on a toilet seat',
                ja: '便座の上にどや顔で座る猫',
            },
            translations: {
                en: {
                    text: 'Toilet',
                    grammarTip: 'Americans say "restroom" or "bathroom"; Brits happily say "toilet" or "loo".',
                },
                ja: {
                    text: 'お手洗い',
                    readingText: 'おてあらい',
                    literalBreakdown: 'お (polite) + 手 (hand) + 洗い (washing) → "The honorable hand-washing"',
                    grammarTip:
                        "The polite word you'll see on signs. Casual speech uses トイレ, borrowed from English.",
                    readingDistractors: ['おしゅあらい', 'おてせんい', 'おてわらい'],
                },
            },
        },
        {
            slug: 'help',
            imageCaption: {
                en: 'A kitten stuck at the very top of a tall tree',
                ja: '高い木のてっぺんで降りられなくなった子猫',
            },
            translations: {
                en: {
                    text: 'Help!',
                    grammarTip: 'Shout it loud. In an emergency, follow with "Call an ambulance!"',
                },
                ja: {
                    text: '助けて！',
                    readingText: 'たすけて！',
                    literalBreakdown: '助け (rescue) + て (please do) → "Rescue me!"',
                    grammarTip:
                        'The て-form of 助ける used as an urgent request. For a medical emergency, also shout 救急車！ ("ambulance!").',
                    readingDistractors: ['じょけて！', 'たすかって！', 'たすけで！'],
                },
            },
        },
        {
            slug: 'left',
            imageCaption: {
                en: 'A cat pointing its left paw down a side street',
                ja: '左の前足で横道を指す猫',
            },
            translations: {
                en: {
                    text: 'Left',
                    grammarTip: '"Turn left" for directions. Trick: your left thumb and finger make an L.',
                },
                ja: {
                    text: '左',
                    readingText: 'ひだり',
                    literalBreakdown: '左 → "Left"',
                    grammarTip: 'Turn left = 左に曲がって. 左 and 右 look alike: 左 has 工 at the bottom.',
                    readingDistractors: ['みぎ', 'ひたり', 'さ'],
                },
            },
        },
        {
            slug: 'right',
            imageCaption: {
                en: 'A cat pointing its right paw toward a fish shop',
                ja: '右の前足で魚屋さんを指す猫',
            },
            translations: {
                en: {
                    text: 'Right',
                    grammarTip: '"Turn right" for directions. Careful: "right" also means "correct".',
                },
                ja: {
                    text: '右',
                    readingText: 'みぎ',
                    literalBreakdown: '右 → "Right"',
                    grammarTip:
                        'Turn right = 右に曲がって. Tip: 右 has 口 (mouth) at the bottom, and the fish shop is on the right.',
                    readingDistractors: ['ひだり', 'う', 'ゆう'],
                },
            },
        },
        {
            slug: 'ticket',
            imageCaption: {
                en: 'A cat holding a train ticket in its mouth',
                ja: '電車の切符をくわえた猫',
            },
            translations: {
                en: {
                    text: 'Ticket',
                    grammarTip:
                        '"One ticket, please" is all you need at the counter. "Round trip" means there and back.',
                },
                ja: {
                    text: '切符',
                    readingText: 'きっぷ',
                    literalBreakdown: '切 (cut) + 符 (token) → "A cut token"',
                    grammarTip: 'Mostly for train and bus tickets. Concert and event tickets are usually チケット.',
                    readingDistractors: ['きりふ', 'せっぷ', 'きっふ'],
                },
            },
        },
        {
            slug: 'train',
            imageCaption: {
                en: 'A cat napping on a sunny train seat',
                ja: '日なたの電車の座席で昼寝する猫',
            },
            translations: {
                en: {
                    text: 'Train',
                    grammarTip:
                        'You "take" or "catch" a train. The American "subway" is the "underground" or "tube" in London.',
                },
                ja: {
                    text: '電車',
                    readingText: 'でんしゃ',
                    literalBreakdown: '電 (electric) + 車 (vehicle) → "Electric car"',
                    grammarTip: 'The bullet train is 新幹線, "new trunk line". 車 on its own means "car".',
                    readingDistractors: ['てんしゃ', 'でんくるま', 'でんじゃ'],
                },
            },
        },
        {
            slug: 'how-much',
            imageCaption: {
                en: 'A cat at a shop counter, one paw on a pile of coins',
                ja: 'お店のカウンターで、小銭の山に前足を乗せる猫',
            },
            translations: {
                en: {
                    text: 'How much is it?',
                    grammarTip: '"How much" is for prices and amounts; "How many" is for counting things, like cats.',
                },
                ja: {
                    text: 'いくらですか',
                    readingText: 'いくらですか',
                    literalBreakdown: 'いくら (how much) + です (is) + か (?) → "How much is it?"',
                    grammarTip:
                        'Point and say これはいくらですか ("How much is this?"). Not to be confused with いくら, salmon roe!',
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
            imageCaption: {
                en: 'A cat dipping its paw into a glass of water',
                ja: 'コップの水に前足をつっこむ猫',
            },
            translations: {
                en: {
                    text: 'Water, please',
                    grammarTip: 'In a restaurant, "Could I have some water, please?" sounds extra polite.',
                },
                ja: {
                    text: 'お水をください',
                    readingText: 'おみずをください',
                    literalBreakdown:
                        'お (polite) + 水 (water) + を (object marker) + ください (please give) → "Water, please give"',
                    grammarTip:
                        'X をください = "Please give me X." Water is usually free in Japan and refilled without asking.',
                    readingDistractors: ['おすいをください', 'おみすをください', 'おこおりをください'],
                },
            },
        },
        {
            slug: 'coffee',
            imageCaption: {
                en: 'A cat slowly pushing a coffee cup off the table',
                ja: 'コーヒーカップをゆっくりテーブルから落とす猫',
            },
            translations: {
                en: {
                    text: 'Coffee',
                    grammarTip: '"A coffee" means one cup. Order "a black coffee" or "a latte" like a cafe regular.',
                },
                ja: {
                    text: 'コーヒー',
                    readingText: 'コーヒー',
                    literalBreakdown: 'コーヒー ← Dutch "koffie" → "Coffee"',
                    grammarTip: 'Written in katakana, the script for loanwords. The ー stretches the vowel before it.',
                    readingDistractors: ['コーシー', 'コヒー', 'コーヒ'],
                },
            },
        },
        {
            slug: 'delicious',
            imageCaption: {
                en: 'A cat licking its lips over a freshly emptied bowl',
                ja: 'お皿を空にして、舌なめずりする猫',
            },
            translations: {
                en: {
                    text: 'Delicious!',
                    grammarTip:
                        '"Yummy" is cute and casual, "tasty" is everyday, and "delicious" is the compliment chefs love.',
                },
                ja: {
                    text: '美味しい！',
                    readingText: 'おいしい！',
                    literalBreakdown: '美 (beautiful) + 味 (taste) + しい (adjective ending) → "Beautiful-tasting!"',
                    grammarTip: 'Often written in plain hiragana: おいしい. 美味い is read うまい, a casual "tasty!"',
                    readingDistractors: ['びみしい！', 'みあじしい！', 'おいし！'],
                },
            },
        },
        {
            slug: 'hungry',
            imageCaption: {
                en: 'A cat dramatically fainting next to an empty bowl',
                ja: '空っぽのお皿の横で、大げさに倒れる猫',
            },
            translations: {
                en: {
                    text: "I'm hungry",
                    grammarTip: '"I\'m" = "I am". Level up to "I\'m starving!" for full dramatic-cat energy.',
                },
                ja: {
                    text: 'お腹が空きました',
                    readingText: 'おなかがすきました',
                    literalBreakdown:
                        'お腹 (belly) + が (subject marker) + 空きました (became empty) → "Belly has become empty"',
                    grammarTip: 'Casual version: お腹すいた. 空 can also be read そら (sky) or から (empty).',
                    readingDistractors: ['おはらがすきました', 'おなかがあきました', 'おなかがからきました'],
                },
            },
        },
        {
            slug: 'check-please',
            imageCaption: {
                en: 'A cat sitting firmly on the restaurant bill',
                ja: 'レストランの伝票の上にどっしり座る猫',
            },
            translations: {
                en: {
                    text: 'Check, please',
                    grammarTip: 'Americans ask for the "check"; Brits ask for the "bill".',
                },
                ja: {
                    text: 'お会計お願いします',
                    readingText: 'おかいけいおねがいします',
                    literalBreakdown:
                        'お (polite) + 会計 (accounting) + お願いします (please) → "The accounting, please"',
                    grammarTip:
                        'Or cross your index fingers into a small ✕ toward the staff. You usually pay at the register, not the table.',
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
            imageCaption: {
                en: 'A cat lying across an open menu so nobody can read it',
                ja: '開いたメニューの上に寝そべって、誰にも読ませない猫',
            },
            translations: {
                en: {
                    text: 'Menu',
                    grammarTip: '"Can I see the menu, please?" Then ask "What do you recommend?" like a local.',
                },
                ja: {
                    text: 'メニュー',
                    readingText: 'メニュー',
                    literalBreakdown: 'メニュー ← English "menu" → "Menu"',
                    grammarTip: 'Ask for it with メニューをください. The small ュ blends with ニ into a single sound.',
                    readingDistractors: ['メヌー', 'メニョー', 'メニュ'],
                },
            },
        },
        {
            slug: 'spicy',
            imageCaption: {
                en: 'A cat with puffed-up fur after sniffing a chili pepper',
                ja: '唐辛子のにおいをかいで毛を逆立てる猫',
            },
            translations: {
                en: {
                    text: 'Spicy',
                    grammarTip:
                        '"Spicy" means chili heat. "Hot" can mean spicy or just high temperature, so context matters.',
                },
                ja: {
                    text: '辛い',
                    readingText: 'からい',
                    literalBreakdown: '辛 (sharp, stinging) + い (adjective ending) → "Stinging-tasting"',
                    grammarTip:
                        '辛い can also be read つらい, "painful". Don\'t mix up 辛 with 幸 (happiness): one extra line on top.',
                    readingDistractors: ['つらい', 'しんい', 'からいい'],
                },
            },
        },
        {
            slug: 'delicious-fish',
            imageCaption: {
                en: 'A cat hugging a whole grilled fish, eyes sparkling',
                ja: '焼き魚を丸ごと抱きしめて、目を輝かせる猫',
            },
            translations: {
                en: {
                    text: 'Delicious fish',
                    grammarTip: 'Adjectives go before the noun in English: "delicious fish", never "fish delicious".',
                },
                ja: {
                    text: 'おいしい魚',
                    readingText: 'おいしいさかな',
                    literalBreakdown: 'おいしい (delicious) + 魚 (fish) → "Delicious fish"',
                    grammarTip:
                        'Same order as English: adjective + noun. 魚 is also read うお or ぎょ, as in 金魚 (goldfish).',
                    readingDistractors: ['おいしいうお', 'おいしいぎょ', 'おいしいさけ'],
                },
            },
        },
    ],
);

export const CONCEPTS: readonly ConceptCard[] = [...LEVEL_1, ...LEVEL_2, ...LEVEL_3];
