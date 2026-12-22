import { buildApp } from './app.js';
import { env } from './config/env.js';
import { startIngestionWorker, type IngestionWorker } from './services/ingestion-worker.js';

const app = await buildApp();
let worker: IngestionWorker | null = null;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  app.log.info({ signal }, 'Shutting down');
  try {
    await worker?.stop();
    await app.close();
    process.exit(0);
  } catch (error) {
    app.log.error({ err: error }, 'Error during shutdown');
    process.exit(1);
  }
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

try {
  await app.listen({ host: env.HOST, port: env.PORT });
  if (env.INGESTION_WORKER_ENABLED) {
    worker = startIngestionWorker();
  }
} catch (error) {
  app.log.fatal({ err: error }, 'Failed to start server');
  process.exit(1);
}
