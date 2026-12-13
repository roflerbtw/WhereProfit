import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const args = process.argv.slice(2);
const compiler = args.length === 2 && args[0] === '--compiler'
  ? args[1] : fileURLToPath(new URL('../node_modules/typescript/bin/tsc', import.meta.url));
if (args.length && !(args.length === 2 && args[0] === '--compiler')) {
  console.error('Usage: npm run typecheck [-- --compiler <absolute-path-to-tsc>]');
  process.exit(2);
}
if (!existsSync(compiler)) {
  console.error('TypeScript is not installed. Run npm install, or provide --compiler <path-to-tsc>.');
  process.exit(2);
}
const project = fileURLToPath(new URL('../studio/tsconfig.json', import.meta.url));
const check = spawnSync(process.execPath, [compiler, '--project', project, '--noEmit'], { encoding: 'utf8' });
process.stdout.write(check.stdout ?? '');
process.stderr.write(check.stderr ?? '');
if (check.error) console.error(check.error.message);
process.exit(check.status ?? 1);
