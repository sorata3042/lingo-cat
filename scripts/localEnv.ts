/**
 * Pure helpers for the local Supabase stack (`npm run db:env`, `npm run db:verify`).
 *
 * Imported by plain-Node `.mts` scripts, so: no runtime imports at all, and explicit
 * `.ts` extensions wherever this file is imported.
 */

/** The variables `npm run db:env` writes to `.env.development.local`. */
export interface LocalEnvVars {
    NEXT_PUBLIC_SUPABASE_URL: string;
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: string;
    POSTGRES_URL_NON_POOLING: string;
}

export type MapStatusResult = { ok: true; vars: LocalEnvVars } | { ok: false; problems: string[] };

/**
 * Where each variable comes from in `supabase status -o json` (key names of the pinned CLI).
 * Candidates are tried in order: the new publishable key (`sb_publishable_…`) is preferred
 * over the legacy anon JWT; both are safe to ship to the browser. Server-side keys
 * (SECRET_KEY, SERVICE_ROLE_KEY, JWT_SECRET) are never read.
 */
const SOURCES: Record<keyof LocalEnvVars, readonly string[]> = {
    NEXT_PUBLIC_SUPABASE_URL: ['API_URL'],
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: ['PUBLISHABLE_KEY', 'ANON_KEY'],
    POSTGRES_URL_NON_POOLING: ['DB_URL'],
};

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/**
 * True when `url` points at this machine (127.0.0.1, localhost or ::1), e.g. the local
 * Supabase stack. Works for `postgresql://` URLs too, whose hostname WHATWG URL keeps
 * as written (not lowercased, IPv6 still in brackets). Invalid URLs are not local, and
 * neither are URLs with a `host` or `hostaddr` query parameter: pg-connection-string lets
 * those override the authority host, so they could reach a remote server with TLS off.
 */
export function isLocalHost(url: string): boolean {
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        return false;
    }
    for (const key of parsed.searchParams.keys()) {
        const name = key.toLowerCase();
        if (name === 'host' || name === 'hostaddr') return false;
    }
    return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
}

/**
 * Which database `db:verify` may run against: `local` (`npm run db:verify`) only accepts the
 * local stack and `prod` (`npm run db:verify:prod`) only accepts a remote host. Returns the
 * reason to refuse, or null. Stops a stale `.env.development.local` (prod values from an old
 * `vercel env pull`) from verifying prod as "local", and a local URL from passing as prod.
 */
export function verifyTargetProblem(connection: string, mode: 'local' | 'prod'): string | null {
    // Checked first so callers can parse it safely: an uncaught ERR_INVALID_URL would print the
    // whole connection string, password included. Never echo the URL in this message.
    if (!URL.canParse(connection)) {
        return 'POSTGRES_URL_NON_POOLING is not a valid URL (check that special characters in the password, such as # / ? @, are percent-encoded).';
    }
    const local = isLocalHost(connection);
    if (mode === 'local' && !local) {
        return 'POSTGRES_URL_NON_POOLING (from .env.development.local or your shell) is not the local stack. Run `npm run db:env` to point it at the local stack, or use `npm run db:verify:prod` for production.';
    }
    if (mode === 'prod' && local) {
        return 'POSTGRES_URL_NON_POOLING is a local address, so this would not check production. Run `vercel env pull .env.prod.local` (and unset POSTGRES_URL_NON_POOLING in your shell).';
    }
    return null;
}

/**
 * Removes every TLS setting from a Postgres URL's query string (`sslmode`, `ssl`,
 * `sslrootcert`, `sslcert`, `sslkey`, `sslpassword`, `uselibpqcompat`, any case). pg merges
 * parsed URL parameters over the client's explicit `ssl` option, so leaving any of them
 * could silently weaken or disable the verified-CA TLS that `db:verify:prod` sets.
 */
export function stripTlsParams(connection: string): string {
    const url = new URL(connection);
    for (const key of [...url.searchParams.keys()]) {
        const name = key.toLowerCase();
        if (name.startsWith('ssl') || name === 'uselibpqcompat') url.searchParams.delete(key);
    }
    return url.toString();
}

/**
 * Extracts the JSON object from `supabase status -o json` stdout (tolerating any text
 * around it). Returns null when there is no parseable object.
 */
export function parseStatusOutput(stdout: string): Record<string, unknown> | null {
    const start = stdout.indexOf('{');
    const end = stdout.lastIndexOf('}');
    if (start === -1 || end < start) return null;
    try {
        const parsed: unknown = JSON.parse(stdout.slice(start, end + 1));
        return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : null;
    } catch {
        return null;
    }
}

/**
 * Maps the parsed status to the app's env vars. Fails (listing every problem) when a value
 * is missing or when a URL is not on this machine, so a half-running stack or an unexpected
 * status shape never produces a partial or non-local env file.
 */
export function mapStatusToEnv(status: Record<string, unknown> | null): MapStatusResult {
    if (!status) return { ok: false, problems: ['`supabase status` returned no status (is the stack running?)'] };
    const problems: string[] = [];
    const vars: Partial<LocalEnvVars> = {};
    for (const [name, candidates] of Object.entries(SOURCES) as [keyof LocalEnvVars, readonly string[]][]) {
        const value = candidates.map((key) => status[key]).find((v) => typeof v === 'string' && v.trim() !== '');
        if (typeof value !== 'string') {
            problems.push(`${name}: none of ${candidates.join(', ')} found in \`supabase status\``);
            continue;
        }
        vars[name] = value.trim();
    }
    for (const name of ['NEXT_PUBLIC_SUPABASE_URL', 'POSTGRES_URL_NON_POOLING'] as const) {
        const value = vars[name];
        if (value !== undefined && !isLocalHost(value)) problems.push(`${name} is not a local address`);
    }
    if (problems.length > 0) return { ok: false, problems };
    return { ok: true, vars: vars as LocalEnvVars };
}

/** Formats `.env.development.local`: a header saying where it came from, then one var per line. */
export function formatEnvFile(vars: LocalEnvVars): string {
    const lines = [
        '# Local Supabase stack (written by `npm run db:env`; rerun it after `npm run db:start`).',
        '# Points `npm run dev` and `npm run db:verify` at the local Docker stack, never at production.',
        '# Production values belong in .env.prod.local (`vercel env pull .env.prod.local`).',
        ...(Object.keys(SOURCES) as (keyof LocalEnvVars)[]).map((name) => `${name}=${vars[name]}`),
    ];
    return `${lines.join('\n')}\n`;
}
