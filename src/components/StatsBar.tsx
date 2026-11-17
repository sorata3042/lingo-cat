import { Flame, Hourglass, Trophy, type LucideIcon } from 'lucide-react';

interface StatsBarProps {
    /** `null` while progress is still loading from storage. */
    due: number | null;
    mastered: number | null;
    streak: number | null;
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
        <div className="flex flex-col gap-2 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-ink/5 sm:flex-row sm:items-center sm:gap-3 sm:p-4">
            <span
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl sm:h-10 sm:w-10 ${tone}`}
            >
                <Icon size={20} aria-hidden />
            </span>
            <div className="min-w-0">
                <p className="text-xl font-extrabold tabular-nums text-ink sm:text-2xl">
                    {value === null ? '–' : value}
                    {value !== null && suffix && (
                        <span className="ml-1 text-xs font-semibold text-ink/50 sm:text-sm">{suffix}</span>
                    )}
                </p>
                <p className="text-xs leading-tight font-medium text-ink/60">{label}</p>
            </div>
        </div>
    );
}

/** Daily stats: due count, mastered cards and study streak. */
export function StatsBar({ due, mastered, streak, totalCards }: StatsBarProps) {
    return (
        <section aria-label="Your stats" className="grid grid-cols-3 gap-2 sm:gap-3">
            <Stat icon={Hourglass} label="Due for Review" value={due} tone="bg-sky-100 text-sky-600" />
            <Stat
                icon={Trophy}
                label="Mastered Cards"
                value={mastered}
                suffix={`/ ${totalCards}`}
                tone="bg-amber-100 text-amber-600"
            />
            <Stat
                icon={Flame}
                label="Daily Streak"
                value={streak}
                suffix={streak === 1 ? 'day' : 'days'}
                tone="bg-rose-100 text-rose-500"
            />
        </section>
    );
}
