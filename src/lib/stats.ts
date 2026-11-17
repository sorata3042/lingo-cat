/** Pure helpers for daily-activity statistics (streaks). */

/** Local calendar day key, e.g. "2026-11-17". */
export function localDayKey(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function previousDay(date: Date): Date {
    const copy = new Date(date);
    copy.setDate(copy.getDate() - 1);
    return copy;
}

/** Add `day` to the activity log (deduplicated, sorted, capped to the last ~year). */
export function addActivityDay(days: readonly string[], day: string): string[] {
    if (days.includes(day)) return [...days];
    return [...days, day].sort().slice(-400);
}

/**
 * Consecutive study days ending today. If the learner hasn't studied yet
 * today, a streak that ended yesterday is still alive and counts.
 */
export function computeStreak(days: readonly string[], today: Date): number {
    const set = new Set(days);
    let cursor = set.has(localDayKey(today)) ? today : previousDay(today);
    let streak = 0;
    while (set.has(localDayKey(cursor))) {
        streak += 1;
        cursor = previousDay(cursor);
    }
    return streak;
}
