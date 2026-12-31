import app from './app.js';
import { config, validateRuntimeConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { seedDefaultAdmin } from './services/auth.service.js';
import { webhookQueue } from './services/webhookQueue.service.js';

let server;
let isShuttingDown = false;

const shutdown = async (signal, exitCode = 0) => {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`\n[server] Received ${signal}. Starting graceful shutdown...`);

  const forceExitTimer = setTimeout(() => {
    console.error('[server] Forced shutdown after timeout.');
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  try {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
      console.log('[server] HTTP server closed.');
    }

    webhookQueue.stop();
    await webhookQueue.drain();
    await disconnectDatabase();

    clearTimeout(forceExitTimer);
    console.log('[server] Graceful shutdown complete.');
    process.exit(exitCode);
  } catch (err) {
    console.error('[server] Error during shutdown:', err);
    clearTimeout(forceExitTimer);
    process.exit(1);
  }
};

const startServer = async () => {
  try {
    validateRuntimeConfig();
    await connectDatabase();
    await seedDefaultAdmin();

    server = app.listen(config.port, () => {
      console.log(
        `[server] Code To Couture API running on port ${config.port} (${config.env})`
      );
      console.log(`[server] Swagger docs available at http://localhost:${config.port}/api-docs`);
      console.log(`[server] Health check available at http://localhost:${config.port}/api/v1/health`);
    });
  } catch (err) {
    console.error('[server] Failed to start server:', err.message);
    process.exit(1);
  }
};

process.on('SIGTERM', () => shutdown('SIGTERM', 0));
process.on('SIGINT', () => shutdown('SIGINT', 0));

process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled Promise Rejection:', reason);
  shutdown('unhandledRejection', 1);
});

process.on('uncaughtException', (err) => {
  console.error('[server] Uncaught Exception:', err);
  shutdown('uncaughtException', 1);
});

startServer();
