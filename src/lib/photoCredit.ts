import type { CatPhoto } from '@/types/card';

export function photoCredit(photo: CatPhoto): string {
    return photo.source === 'unsplash' ? `Image by ${photo.by} on Unsplash` : 'Image from thecatapi.com';
}
