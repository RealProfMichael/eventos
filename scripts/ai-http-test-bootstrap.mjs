// Explicit test-only preload. Production has no provider URL override or fake-key fallback.
const target = new URL(process.env.AI_HTTP_TEST_PROVIDER_URL ?? 'http://invalid/');
if (process.env.NODE_ENV !== 'test' || target.protocol !== 'http:' || target.hostname !== '127.0.0.1')
  throw new Error('Invalid AI HTTP test bootstrap configuration');
const nativeFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin === 'https://generativelanguage.googleapis.com')
    return nativeFetch(new URL(url.pathname + url.search, target), init);
  return nativeFetch(input, init);
};
