import { app } from './app.js';
import { db } from './store.js';

await app.listen({ port: Number(process.env.PORT || 4000), host: process.env.API_HOST || '0.0.0.0' });
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, async () => {
    await app.close();
    await db?.end();
    process.exit(0);
  });
