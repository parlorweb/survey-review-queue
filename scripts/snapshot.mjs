import {writeFile} from 'node:fs/promises';
import {readCountyBody, snapshot} from './county-snapshot.mjs';

try {
  if (process.argv.length !== 3) throw new Error('Usage: node scripts/snapshot.mjs OUTPUT < COUNTY_HTML');
  const result = snapshot(await readCountyBody(process.stdin));
  await writeFile(process.argv[2], JSON.stringify(result) + '\n', 'utf8');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
