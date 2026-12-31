/// <reference types="next/image-types/global" />
// Next's next-env.d.ts is gitignored, so without this CI's tsc can't type the SVG imports.
import Image, { type StaticImageData } from 'next/image';

import backpack from '@/assets/fluent-emoji/backpack.svg';
import calendar from '@/assets/fluent-emoji/calendar.svg';
import cityscape from '@/assets/fluent-emoji/cityscape.svg';
import evergreenTree from '@/assets/fluent-emoji/evergreen-tree.svg';
import hotBeverage from '@/assets/fluent-emoji/hot-beverage.svg';
import inputNumbers from '@/assets/fluent-emoji/input-numbers.svg';
import luggage from '@/assets/fluent-emoji/luggage.svg';
import moneyBag from '@/assets/fluent-emoji/money-bag.svg';
import newspaper from '@/assets/fluent-emoji/newspaper.svg';
import pawPrints from '@/assets/fluent-emoji/paw-prints.svg';
import raisedHand from '@/assets/fluent-emoji/raised-hand.svg';
import school from '@/assets/fluent-emoji/school.svg';
import sushi from '@/assets/fluent-emoji/sushi.svg';
import wavingHand from '@/assets/fluent-emoji/waving-hand.svg';
import chequeredFlag from '@/assets/path-art/chequered-flag.svg';
import locked from '@/assets/path-art/locked.svg';
import trophy from '@/assets/path-art/trophy.svg';
import type { LevelIcon as LevelIconName } from '@/data/levelIcons';

type PathArt = LevelIconName | 'chequered-flag' | 'locked' | 'trophy';

const ICONS: Record<PathArt, StaticImageData> = {
    'chequered-flag': chequeredFlag,
    locked,
    trophy,
    'waving-hand': wavingHand,
    luggage,
    'hot-beverage': hotBeverage,
    'paw-prints': pawPrints,
    sushi: sushi,
    backpack: backpack,
    school: school,
    cityscape: cityscape,
    newspaper: newspaper,
    'evergreen-tree': evergreenTree,
    'raised-hand': raisedHand,
    calendar: calendar,
    'input-numbers': inputNumbers,
    'money-bag': moneyBag,
};

export function LevelIcon({ icon, className }: { icon: PathArt; className?: string }) {
    return <Image src={ICONS[icon]} alt="" width={32} height={32} className={className} />;
}
