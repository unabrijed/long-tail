import { db, migrate } from './store.js';
import { workerCycle } from './worker-cycle.js';

await migrate();
let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT'])
  process.on(signal, () => {
    stopping = true;
  });
while (!stopping) {
  try {
    await workerCycle({ stopping: () => stopping });
  } catch (e) {
    console.error('Worker cycle failed', e.message);
  }
  for (let i = 0; i < 30 && !stopping; i++) await new Promise((resolve) => setTimeout(resolve, 1000));
}
await db.end();
