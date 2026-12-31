/// <reference types="next/image-types/global" />
// Next's next-env.d.ts is gitignored, so without this CI's tsc can't type the SVG imports.
import Image, { type StaticImageData } from 'next/image';

import hotBeverage from '@/assets/fluent-emoji/hot-beverage.svg';
import luggage from '@/assets/fluent-emoji/luggage.svg';
import wavingHand from '@/assets/fluent-emoji/waving-hand.svg';
import type { LevelIcon as LevelIconName } from '@/data/levelIcons';

const ICONS: Record<LevelIconName, StaticImageData> = {
    'waving-hand': wavingHand,
    luggage,
    'hot-beverage': hotBeverage,
};

export function LevelIcon({ icon, className }: { icon: LevelIconName; className?: string }) {
    return <Image src={ICONS[icon]} alt="" width={32} height={32} className={className} />;
}
