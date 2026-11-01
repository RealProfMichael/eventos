import http from 'node:http';
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';

// Loaded only by the integration seed subprocess. PostgreSQL remains reachable;
// HTTP(S), including STAG and LLM calls, must not be needed for fixture seeding.
const deny = () => {
  throw new Error('Offline seed nesmí volat HTTP(S).');
};
for (const client of [http, https]) {
  client.request = deny;
  client.get = deny;
}
syncBuiltinESMExports();
globalThis.fetch = deny;
