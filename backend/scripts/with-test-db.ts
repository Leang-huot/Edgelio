// Runs a command with DATABASE_URL pointed at TEST_DATABASE_URL (from backend/.env).
import 'dotenv/config';
import { spawnSync } from 'node:child_process';

const url = process.env.TEST_DATABASE_URL;
if (!url || !/_test(\?|$)/.test(url)) {
  console.error('TEST_DATABASE_URL must be set and point to a *_test database');
  process.exit(1);
}
const [cmd, ...args] = process.argv.slice(2);
const bin = process.platform === 'win32' ? `${cmd}.cmd` : cmd!;
const r = spawnSync(bin, args, { stdio: 'inherit', shell: true, env: { ...process.env, DATABASE_URL: url } });
process.exit(r.status ?? 1);
