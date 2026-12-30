/// <reference types="next/image-types/global" />
// The reference types the SVG imports below even where the gitignored next-env.d.ts doesn't exist yet (CI's tsc).
import Image, { type StaticImageData } from 'next/image';

import hotBeverage from '@/assets/fluent-emoji/hot-beverage.svg';
import luggage from '@/assets/fluent-emoji/luggage.svg';
import wavingHand from '@/assets/fluent-emoji/waving-hand.svg';
import type { LevelIcon as LevelIconName } from '@/data/levelIcons';

/** Static imports put the files in `/_next/static/`, which the service worker precaches. */
const ICONS: Record<LevelIconName, StaticImageData> = {
    'waving-hand': wavingHand,
    luggage,
    'hot-beverage': hotBeverage,
};

/** A level's emoji. Decorative: the level's heading names it. */
export function LevelIcon({ icon, className }: { icon: LevelIconName; className?: string }) {
    return <Image src={ICONS[icon]} alt="" width={32} height={32} className={className} />;
}
