import { randomBytes } from 'node:crypto';
import pg from 'pg';

// Restrict fixture writes and cleanup to a fresh schema, even when test suites
// share a server. Schema names contain only our prefix and random hex digits.
export async function isolatedDatabase(url) {
  const connection = new URL(url);
  const schema = 'bonsai_test_' + randomBytes(10).toString('hex');
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  async function close() {
    try {
      await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
    } finally {
      await admin.end();
    }
  }
  try {
    await admin.query('CREATE SCHEMA ' + schema);
    connection.searchParams.set('options', '-c search_path=' + schema);
    const isolated = new pg.Client({ connectionString: connection.href });
    await isolated.connect();
    try {
      const check = await isolated.query('SELECT current_schema() AS schema');
      if (check.rows[0].schema !== schema) throw Error('Could not select the isolated test schema.');
    } finally {
      await isolated.end();
    }
    return { url: connection.href, close };
  } catch (error) {
    await close();
    throw error;
  }
}
