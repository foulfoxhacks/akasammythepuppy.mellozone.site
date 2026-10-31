import * as Sentry from '@sentry/astro';

const sentryDsn = import.meta.env.PUBLIC_SENTRY_DSN;

if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    environment: import.meta.env.MODE,
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.replayIntegration()
    ],
    tracesSampleRate: 0.1,
    tracePropagationTargets: [
      'localhost',
      /^https:\/\/akasammythepuppy\.me/
    ],
    replaysSessionSampleRate: 0.0,
    replaysOnErrorSampleRate: 1.0
  });
}

export { Sentry };
