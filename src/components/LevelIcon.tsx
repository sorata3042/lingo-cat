/// <reference types="next/image-types/global" />
// Next's next-env.d.ts is gitignored, so without this CI's tsc can't type the SVG imports.
import Image, { type StaticImageData } from 'next/image';

import hotBeverage from '@/assets/fluent-emoji/hot-beverage.svg';
import luggage from '@/assets/fluent-emoji/luggage.svg';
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
};

export function LevelIcon({ icon, className }: { icon: PathArt; className?: string }) {
    return <Image src={ICONS[icon]} alt="" width={32} height={32} className={className} />;
}
