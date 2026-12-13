import type { SessionStats } from '@/lib/sessionStats';

interface SessionStatsGridProps {
    stats: SessionStats;
    /** Ungraded sessions (Tough Cats) show no mastery tile and count "cards practiced". */
    graded: boolean;
}

interface TileProps {
    value: string;
    label: string;
}

function Tile({ value, label }: TileProps) {
    return (
        <div className="min-w-0 flex-1 rounded-md bg-surface px-1.5 py-2 text-center shadow-md ring-1 shadow-ink/10 ring-ink/5 dark:shadow-black/40 dark:ring-white/10">
            <span className="block text-xl font-extrabold tabular-nums text-ink sm:text-2xl">{value}</span>{' '}
            <span className="block text-xs leading-tight font-medium text-ink/70">{label}</span>
        </div>
    );
}

/**
 * Compact one-row summary of a finished session. Zeros stay neutral: no colour changes for a bad run. The mastered
 * tile only shows when there's something to celebrate: mastery takes weeks, so a new learner would always see 0.
 */
export function SessionStatsGrid({ stats, graded }: SessionStatsGridProps) {
    return (
        <div role="group" aria-label="Session stats" className="flex w-full max-w-md gap-2">
            <Tile
                value={String(stats.reviewed)}
                label={
                    graded
                        ? stats.reviewed === 1
                            ? 'card reviewed'
                            : 'cards reviewed'
                        : stats.reviewed === 1
                          ? 'card practiced'
                          : 'cards practiced'
                }
            />
            <Tile value={`${stats.accuracy}%`} label="first try" />
            <Tile value={String(stats.bestStreak)} label="in a row" />
            {graded && stats.newlyMastered > 0 && <Tile value={String(stats.newlyMastered)} label="newly mastered" />}
        </div>
    );
}
