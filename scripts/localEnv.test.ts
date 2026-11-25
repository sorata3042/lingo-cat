import { describe, expect, it } from 'vitest';

import {
    formatEnvFile,
    isLocalHost,
    mapStatusToEnv,
    parseStatusOutput,
    stripTlsParams,
    verifyTargetProblem,
} from './localEnv.ts';

// Shape of `supabase status -o json` (dummy values; the real keys are local-only defaults).
const STATUS = {
    API_URL: 'http://127.0.0.1:54321',
    DB_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
    PUBLISHABLE_KEY: 'sb_publishable_dummy',
    ANON_KEY: 'anon.jwt.dummy',
    SECRET_KEY: 'sb_secret_dummy',
    SERVICE_ROLE_KEY: 'service.jwt.dummy',
    JWT_SECRET: 'jwt-secret-dummy',
    STUDIO_URL: 'http://127.0.0.1:54323',
};

describe('isLocalHost', () => {
    it.each([
        'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
        'postgresql://postgres:postgres@localhost:54322/postgres',
        'postgresql://postgres:postgres@LOCALHOST:54322/postgres',
        'postgresql://postgres:postgres@[::1]:54322/postgres',
        'postgres://u@127.0.0.1/db?sslmode=disable',
        'http://127.0.0.1:54321',
        'http://localhost:54321',
        'http://[::1]:54321',
    ])('treats %s as local', (url) => {
        expect(isLocalHost(url)).toBe(true);
    });

    it.each([
        'postgresql://postgres.abc:pw@aws-0-us-east-1.pooler.supabase.com:5432/postgres',
        'postgresql://postgres:pw@db.abcdefgh.supabase.co:5432/postgres',
        'postgresql://u@127.0.0.2:54322/postgres',
        'postgresql://u@localhost.evil.example:54322/postgres',
        'postgresql://u@127.0.0.1.evil.example/postgres',
        'https://abcdefgh.supabase.co',
        // pg-connection-string lets `host` / `hostaddr` override the authority host.
        'postgresql://u@127.0.0.1/db?host=db.x.supabase.co',
        'postgresql://u@localhost:54322/db?sslmode=disable&hostaddr=1.2.3.4',
        'postgresql://u@[::1]/db?HOST=db.x.supabase.co',
        'postgresql://u@127.0.0.1/db?host=',
        'not a url',
        '',
    ])('treats %s as remote', (url) => {
        expect(isLocalHost(url)).toBe(false);
    });
});

describe('parseStatusOutput', () => {
    it('parses the JSON object, ignoring text around it', () => {
        expect(parseStatusOutput(`notice\n${JSON.stringify(STATUS)}\n`)).toEqual(STATUS);
    });

    it('returns null for empty, non-JSON or non-object output', () => {
        expect(parseStatusOutput('')).toBeNull();
        expect(parseStatusOutput('supabase local development setup is not running.')).toBeNull();
        expect(parseStatusOutput('{ not json }')).toBeNull();
    });
});

describe('mapStatusToEnv', () => {
    it('maps the API URL, publishable key and database URL', () => {
        expect(mapStatusToEnv(STATUS)).toEqual({
            ok: true,
            vars: {
                NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
                NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_dummy',
                POSTGRES_URL_NON_POOLING: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
            },
        });
    });

    it('falls back to the anon key when there is no publishable key', () => {
        const result = mapStatusToEnv({ ...STATUS, PUBLISHABLE_KEY: undefined });
        expect(result.ok && result.vars.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).toBe('anon.jwt.dummy');
    });

    it('never picks up server-side keys', () => {
        const result = mapStatusToEnv({ API_URL: STATUS.API_URL, DB_URL: STATUS.DB_URL, SECRET_KEY: 'x' });
        expect(result.ok).toBe(false);
        const env = mapStatusToEnv(STATUS);
        expect(env.ok && Object.values(env.vars)).not.toContain(STATUS.SECRET_KEY);
        expect(env.ok && Object.values(env.vars)).not.toContain(STATUS.SERVICE_ROLE_KEY);
    });

    it('fails when the stack is not running or values are missing', () => {
        expect(mapStatusToEnv(null).ok).toBe(false);
        // Error object the CLI prints when the containers are gone.
        expect(mapStatusToEnv({ _tag: 'Error', error: { message: 'No such container' } })).toMatchObject({
            ok: false,
            problems: expect.arrayContaining([expect.stringContaining('NEXT_PUBLIC_SUPABASE_URL')]),
        });
        const result = mapStatusToEnv({ ...STATUS, DB_URL: '' });
        expect(result).toEqual({ ok: false, problems: [expect.stringContaining('POSTGRES_URL_NON_POOLING')] });
    });

    it('refuses non-local URLs', () => {
        const result = mapStatusToEnv({ ...STATUS, API_URL: 'https://abcdefgh.supabase.co' });
        expect(result).toEqual({ ok: false, problems: ['NEXT_PUBLIC_SUPABASE_URL is not a local address'] });
    });
});

describe('formatEnvFile', () => {
    it('writes a comment header and one line per variable', () => {
        const result = mapStatusToEnv(STATUS);
        if (!result.ok) throw new Error('expected a mapping');
        const text = formatEnvFile(result.vars);
        const lines = text.trimEnd().split('\n');
        expect(lines.filter((l) => l.startsWith('#')).length).toBeGreaterThan(0);
        expect(lines.filter((l) => !l.startsWith('#'))).toEqual([
            'NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321',
            'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_dummy',
            'POSTGRES_URL_NON_POOLING=postgresql://postgres:postgres@127.0.0.1:54322/postgres',
        ]);
        expect(text.endsWith('\n')).toBe(true);
    });
});

describe('verifyTargetProblem', () => {
    const LOCAL = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
    const PROD = 'postgresql://user:pw@aws-0-region.pooler.supabase.com:5432/postgres?sslmode=require';

    it('accepts the local stack for db:verify and a remote host for db:verify:prod', () => {
        expect(verifyTargetProblem(LOCAL, 'local')).toBeNull();
        expect(verifyTargetProblem(PROD, 'prod')).toBeNull();
    });

    it('refuses a remote (e.g. stale prod) URL for the local check', () => {
        expect(verifyTargetProblem(PROD, 'local')).toMatch(/npm run db:env/);
        expect(verifyTargetProblem(`${LOCAL}?host=db.x.supabase.co`, 'local')).not.toBeNull();
    });

    it('refuses a local URL for the prod check', () => {
        expect(verifyTargetProblem(LOCAL, 'prod')).toMatch(/vercel env pull \.env\.prod\.local/);
    });

    it('refuses an unparseable URL in both modes without echoing it', () => {
        const broken = 'postgresql://user:pa#ss@db.example.supabase.co:5432/postgres';
        for (const mode of ['local', 'prod'] as const) {
            const problem = verifyTargetProblem(broken, mode);
            expect(problem).toMatch(/not a valid URL/);
            expect(problem).not.toContain('pa#ss');
        }
    });
});

describe('stripTlsParams', () => {
    it('removes every TLS parameter, in any case, and keeps the rest', () => {
        const stripped = new URL(
            stripTlsParams(
                'postgresql://u:p@db.example.com:5432/postgres?sslmode=require&ssl=false&SSLROOTCERT=/x&sslcert=a&sslkey=b&sslpassword=c&uselibpqcompat=true&application_name=verify',
            ),
        );
        expect([...stripped.searchParams.keys()]).toEqual(['application_name']);
        expect(stripped.hostname).toBe('db.example.com');
        expect(stripped.password).toBe('p');
    });

    it('leaves a URL without parameters unchanged', () => {
        const url = 'postgresql://u:p@db.example.com:5432/postgres';
        expect(stripTlsParams(url)).toBe(url);
    });
});
