import 'dotenv/config';
import { execSync } from 'child_process';

function normalizeDatabaseUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (value.startsWith('DATABASE_URL=')) {
    value = value.slice('DATABASE_URL='.length).trim();
  }
  if (value.startsWith('psql ')) {
    value = value.slice('psql '.length).trim();
  }
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value || null;
}

const cleaned = normalizeDatabaseUrl(process.env.DATABASE_URL);
if (!cleaned) {
  console.error(
    'Startup error: DATABASE_URL is missing. Set DATABASE_URL in Render Environment Variables.'
  );
  process.exit(1);
}

if (!cleaned.startsWith('postgresql://') && !cleaned.startsWith('postgres://')) {
  console.error(
    `Startup error: DATABASE_URL must start with postgresql:// or postgres:// (received prefix: "${cleaned.slice(0, 14)}")`
  );
  process.exit(1);
}

process.env.DATABASE_URL = cleaned;

execSync('npx --no-install prisma migrate deploy', {
  stdio: 'inherit',
  env: process.env,
});

require('./server');
