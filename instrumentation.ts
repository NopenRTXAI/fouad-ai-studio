/**
 * Next.js instrumentation hook — boots the background job worker inside the
 * Node.js server process (skipped during `next build`).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NEXT_PHASE !== 'phase-production-build') {
    if (process.env.FOUAD_DISABLE_INLINE_WORKER === 'true') return;
    const { startWorker } = await import('./lib/jobs/worker');
    startWorker();
  }
}
