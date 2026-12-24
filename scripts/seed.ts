/** Creates one demo sandbox and prints its links. Handy for local work. */
import { readConfig } from '../server/config.ts';
import { createPool, migrate, withTx } from '../server/db.ts';
import { createSandbox } from '../server/seed.ts';

const pool = createPool(readConfig().databaseUrl);
await migrate(pool);
const demo = await withTx(pool, (tx) => createSandbox(tx, 'local-seed'));
console.log(`Sandbox ${demo.sandboxId}, until ${demo.expiresAt}\n`);
console.log(`doctor       ${demo.sessions.doctor}\ncoordinator  ${demo.sessions.coordinator}`);
for (const p of demo.demoPatients) console.log(`${p.name.padEnd(18)} (${p.language})  /p#t=${p.patientToken}`);
await pool.end();
