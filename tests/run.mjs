// npm test [files...]   Runs the unit tests in several timezones at once.
// The zone is set through Node's own environment, because Git Bash on Windows drops TZ.
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';

const ZONES = { 'Asia/Kolkata': 5.5, UTC: 0, 'America/New_York': -5 };
const files = process.argv.slice(2);
if (!files.length) files.push(...readdirSync('tests').filter((f) => f.endsWith('.test.ts')).map((f) => `tests/${f}`));

const run = ([zone, hours]) => new Promise((resolve) => {
  const env = { ...process.env, TZ: zone };
  const check = `if (new Date(0).getTimezoneOffset() !== ${-hours * 60}) { console.error('TZ was ignored'); process.exit(1); }`;
  let output = '';
  const child = spawn(process.execPath, ['--import', 'tsx', '--import', `data:text/javascript,${encodeURIComponent(check)}`,
    '--test', '--test-reporter=spec', ...files], { env });
  child.stdout.on('data', (d) => { output += d; });
  child.stderr.on('data', (d) => { output += d; });
  child.on('exit', (code) => {
    const count = (name) => output.match(new RegExp(`${name} (\\d+)`))?.[1] ?? '?';
    console.log(`${zone}: ${count('pass')} passed, ${count('fail')} failed`);
    if (code) console.log(output.slice(-6000));
    resolve(code ?? 1);
  });
});

const codes = await Promise.all(Object.entries(ZONES).map(run));
process.exit(Math.max(...codes));
