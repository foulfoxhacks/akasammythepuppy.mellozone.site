// Sentry error reports for the Worker (worker.js wraps its handler with these options).
//
// Reports go out only when SENTRY_DSN is bound: wrangler.jsonc binds it for production and
// `npm run preview` blanks it, so local and CI runs report nothing. One request in ten is also
// timed. The privacy policy (/privacy/, Hosting and security) promises that a report keeps what
// failed, the page address, and the user agent and time zone the SDK always adds, and never the
// IP address, cookies, other request headers, the query string or the request body; the settings
// below are what keep that promise, and tools/test-worker.mjs checks a real report against it.
export const sentryOptions = (env) => ({
  dsn: env.SENTRY_DSN,
  enabled: Boolean(env.SENTRY_DSN),
  environment: 'production',
  release: env.CF_VERSION_METADATA?.id,
  tracesSampleRate: Number(env.SENTRY_TRACES_SAMPLE_RATE ?? '0.1'),
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: { request: false, response: false },
    httpBodies: [],
    urlQueryParams: false
  }
});
