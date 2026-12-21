import { Effect, Layer, Logger, Option, Schema } from 'effect';
import { Headers, HttpRouter, HttpServer } from 'effect/http';
import { AdminSessions, auditProduct, AuditLog } from 'shoemaker-admin';
import { defineAccess } from 'shoemaker-admin/access';
import { adminAccessLayer, mountAt } from 'shoemaker-admin/server';
import {
  adminMigrations,
  auditLogLayer,
  runMigrations,
} from 'shoemaker-admin/sql';
import { sqlite } from 'shoemaker-utils/testing/databases';

import { FlagProjects, flagsProduct } from '../../src/index.ts';
import { FlagsLive } from '../../src/server.ts';
import { flagMigrations, flagStoreLayer } from '../../src/sql.ts';

const ORIGIN = 'http://admin.test';

const access = defineAccess({
  products: [flagsProduct, auditProduct],
  roles: { viewer: { flag: ['read'] }, nobody: { audit: ['list'] } },
});

// Whoever the test says: the cookie is a role.
const Sessions = Layer.succeed(AdminSessions, {
  find: (headers) =>
    Headers.get(headers, 'cookie').pipe(
      Option.map((role) => ({
        user: {
          id: `id-${role}`,
          email: `${role}@example.com`,
          roles: [role],
          ban: null,
        },
        impersonatedBy: null,
      })),
      Effect.succeed,
    ),
});

// The host's one database, with the admin's tables beside the flags'.
const Database = Layer.mergeAll(
  Layer.effectDiscard(runMigrations(adminMigrations)),
  Layer.effectDiscard(runMigrations(flagMigrations)),
).pipe(Layer.provideMerge(sqlite), Layer.orDie);

const Services = Layer.mergeAll(auditLogLayer, flagStoreLayer).pipe(
  Layer.provideMerge(Database),
);

const Json = Schema.fromJsonString(Schema.Unknown);

// A host that mounts flags at /admin, on one database.
export const makeHost = Effect.gen(function* () {
  const services = yield* Layer.build(Services);

  // What the server logged, one logfmt line each.
  const lines: Array<string> = [];

  const logger = Logger.make((options) => {
    lines.push(Logger.formatLogFmt.log(options));
  });

  const app = HttpRouter.toWebHandler(
    FlagsLive.pipe(
      mountAt('/admin'),
      Layer.provide(adminAccessLayer({ origins: [ORIGIN] })),
      Layer.provide([
        access.layer,
        Sessions,
        Layer.succeed(FlagProjects, [{ id: 1, name: 'Site' }]),
        Layer.succeedContext(services),
      ]),
      Layer.provide(HttpServer.layerServices),
      Layer.provide(Logger.layer([logger])),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(app.dispose));

  const send = Effect.fnUntraced(function* (
    role: string | undefined,
    method: string,
    path: string,
    body?: Schema.Json,
  ) {
    const sent =
      body === undefined
        ? {}
        : { body: yield* Effect.orDie(Schema.encodeEffect(Json)(body)) };

    const headers = new globalThis.Headers({ origin: ORIGIN });

    if (role !== undefined) headers.set('cookie', role);

    if (body !== undefined) headers.set('content-type', 'application/json');

    const response = yield* Effect.promise(() =>
      app.handler(
        new Request(`http://localhost/admin${path}`, {
          method,
          headers,
          ...sent,
        }),
      ),
    );

    const content = yield* Effect.promise(() => response.text());

    return { status: response.status, body: content };
  });

  const entries = AuditLog.use((log) => log.list({ limit: 100 })).pipe(
    Effect.map((page) => page.items),
    Effect.provide(services),
  );

  const logs = Effect.sync(() => [...lines]);

  return { send, entries, services, logs };
});
