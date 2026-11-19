/** Load .env.local (THECATAPI_KEY) for the admin scripts. Import for its side effect. */
import { existsSync } from 'node:fs';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
