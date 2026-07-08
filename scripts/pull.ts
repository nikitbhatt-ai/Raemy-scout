/**
 * CLI entry point for a local Scout pull.
 *
 * Usage:
 *   npm run scout:pull -- --query "med spa" --area "Austin, TX" --limit 75
 *
 * Loads env from a local .env file (if present) so you don't need to export vars.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

loadDotEnv();

// Import AFTER env is loaded so module-level clients pick up the vars.
async function main() {
  const args = parseArgs(process.argv.slice(2));
  const query = args.query;
  const area = args.area;
  const limit = args.limit ? Number(args.limit) : 20;

  if (!query || !area) {
    console.error(
      'Usage: npm run scout:pull -- --query "med spa" --area "Austin, TX" --limit 75',
    );
    process.exit(1);
  }

  const { runScout } = await import('../src/lib/scout/run');
  console.log(`Scout pull: "${query}" in "${area}" (limit ${limit})…`);
  const summary = await runScout({ query, area, limit });
  console.log('\nDone:');
  console.log(JSON.stringify(summary, null, 2));
}

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        out[key] = next;
        i++;
      } else {
        out[key] = 'true';
      }
    }
  }
  return out;
}

/** Minimal .env loader (no dependency). Only sets vars not already present. */
function loadDotEnv() {
  const path = resolve(process.cwd(), '.env');
  if (!existsSync(path)) return;
  const content = readFileSync(path, 'utf8');
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
