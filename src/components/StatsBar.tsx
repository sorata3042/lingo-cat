import { Hourglass, Trophy, type LucideIcon } from 'lucide-react';

interface StatsBarProps {
    due: number | null;
    mastered: number | null;
}

function Stat({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: number | null }) {
    return (
        <p title={label} className="inline-flex items-center gap-1.5 text-lg font-extrabold tabular-nums">
            <Icon size={18} aria-hidden />
            {value ?? '–'}
            <span className="sr-only"> {label.toLowerCase()}</span>
        </p>
    );
}

export function StatsBar({ due, mastered }: StatsBarProps) {
    return (
        <section aria-label="Your stats" className="flex gap-3.5">
            <Stat icon={Hourglass} label="Due for review" value={due} />
            <Stat icon={Trophy} label="Mastered cards" value={mastered} />
        </section>
    );
}
