import { Hourglass, Trophy, type LucideIcon } from 'lucide-react';

interface StatsBarProps {
    /** `null` while progress is still loading from storage. */
    due: number | null;
    mastered: number | null;
    totalCards: number;
}

interface StatProps {
    icon: LucideIcon;
    label: string;
    value: number | null;
    suffix?: string;
    tone: string;
}

function Stat({ icon: Icon, label, value, suffix, tone }: StatProps) {
    return (
        <div className="flex flex-col gap-2 rounded-md bg-surface p-3 shadow-md shadow-ink/10 dark:shadow-black/40 dark:ring-1 dark:ring-white/10 sm:flex-row sm:items-center sm:gap-3 sm:p-4">
            <span
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md sm:h-10 sm:w-10 ${tone}`}
            >
                <Icon size={20} aria-hidden />
            </span>
            <div className="min-w-0">
                <p className="text-xl font-extrabold tabular-nums text-ink sm:text-2xl">
                    {value === null ? '–' : value}
                    {value !== null && suffix && (
                        <span className="ml-1 text-xs font-semibold text-ink/50 dark:text-ink/70 sm:text-sm">
                            {suffix}
                        </span>
                    )}
                </p>
                <p className="text-xs leading-tight font-medium text-ink/60">{label}</p>
            </div>
        </div>
    );
}

/** Stats for the active pair: due count and mastered cards. */
export function StatsBar({ due, mastered, totalCards }: StatsBarProps) {
    return (
        <section aria-label="Your stats" className="grid grid-cols-2 gap-2 sm:gap-3">
            <Stat
                icon={Hourglass}
                label="Due for Review"
                value={due}
                tone="bg-sky-100 text-sky-600 dark:bg-sky-950/60 dark:text-sky-300"
            />
            <Stat
                icon={Trophy}
                label="Mastered Cards"
                value={mastered}
                suffix={`/ ${totalCards}`}
                tone="bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300"
            />
        </section>
    );
}
