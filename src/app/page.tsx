import { CatImageFallbackProvider } from '@/components/CatImage';
import { LingoCatApp } from '@/components/LingoCatApp';
import { CONCEPTS, SECTIONS } from '@/data/cards';
import { getCatImageFallbacks } from '@/lib/catImages';

export default async function Home() {
    const fallbacks = await getCatImageFallbacks();
    return (
        <CatImageFallbackProvider fallbacks={fallbacks}>
            <LingoCatApp concepts={CONCEPTS} sections={SECTIONS} />
        </CatImageFallbackProvider>
    );
}
