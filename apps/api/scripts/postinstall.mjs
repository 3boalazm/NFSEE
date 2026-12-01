// Runs after `npm install` (locally and on Vercel).
// - always: generate the Prisma client (it is not committed)
// - Vercel production deploys only: apply pending migrations before the new code goes live
import { execSync } from 'node:child_process';

const run = (cmd) => execSync(cmd, { stdio: 'inherit', cwd: new URL('..', import.meta.url) });

run('npx prisma generate');

if (process.env.VERCEL_ENV === 'production') {
  if (!process.env.DATABASE_URL && !process.env.DATABASE_URL_UNPOOLED) {
    console.error('[postinstall] DATABASE_URL is not set — connect the Neon database to this project.');
    process.exit(1);
  }
  run('npx prisma migrate deploy');
}
