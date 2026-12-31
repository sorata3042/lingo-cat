import { spawnSync } from 'node:child_process';
import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { formatEnvFile, mapStatusToEnv, parseStatusOutput } from './localEnv.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const target = join(root, '.env.development.local');

// Run the CLI's JS launcher with this Node binary: no shell and no `.cmd` shim, so it
// behaves the same on Windows and POSIX.
const cliPackage = createRequire(import.meta.url).resolve('supabase/package.json');
const cli = join(dirname(cliPackage), 'dist', 'supabase.js');
const result = spawnSync(process.execPath, [cli, 'status', '-o', 'json'], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
});

const status = result.error ? null : parseStatusOutput(result.stdout ?? '');
const mapped = result.error ? null : mapStatusToEnv(status);
if (!mapped || !mapped.ok || result.status !== 0) {
    console.error('Could not read the local Supabase stack. Run `npm run db:start` first (Docker must be running).');
    if (result.error) console.error(`  ${result.error.message}`);
    const cliError = status?.error;
    const reason =
        cliError && typeof cliError === 'object' && 'message' in cliError && typeof cliError.message === 'string'
            ? cliError.message
            : result.stderr?.trim().split(/\r?\n/)[0];
    if (reason) console.error(`  supabase status: ${reason}`);
    if (mapped && !mapped.ok) for (const problem of mapped.problems) console.error(`  ${problem}`);
    console.error(`${target} was not changed.`);
    process.exit(1);
}

// Write a temp file next to the target, then rename it over the target, so an interrupted
// write never leaves a half-written env file. The file is replaced as a whole.
const temp = `${target}.tmp`;
try {
    writeFileSync(temp, formatEnvFile(mapped.vars));
    renameSync(temp, target);
} catch (error) {
    rmSync(temp, { force: true });
    throw error;
}
console.log(`Wrote ${Object.keys(mapped.vars).join(', ')} to .env.development.local (local stack).`);
