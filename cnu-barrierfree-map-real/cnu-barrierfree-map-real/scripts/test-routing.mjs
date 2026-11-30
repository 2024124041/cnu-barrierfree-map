import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const project = dirname(dirname(fileURLToPath(import.meta.url)));
const temporary = await mkdtemp(join(tmpdir(), 'cnu-routing-test-'));
try {
  process.chdir(project);
  const output = join(temporary, 'routing.test.mjs');
  await build({ entryPoints: ['test/routing.test.ts'], outfile: output, bundle: true,
    platform: 'node', format: 'esm', loader: { '.json': 'text' }, logLevel: 'warning' });
  await import(pathToFileURL(output).href);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
