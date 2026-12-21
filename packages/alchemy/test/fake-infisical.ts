import { fromApiKey } from '@distilled.cloud/infisical/Credentials';
import * as Provider from 'alchemy/Provider';
import { noopSession } from 'alchemy/Report';
import type { ResourceLike } from 'alchemy/Resource';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Layer from 'effect/Layer';
import * as Predicate from 'effect/Predicate';
import * as Redacted from 'effect/Redacted';
import * as Schema from 'effect/Schema';

// An in-memory Infisical behind the generated SDK the providers call, so
// every request and response goes through its schemas.

const API = 'https://infisical.test';

export interface Sent {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
}

export interface Request {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
  readonly body: Readonly<Record<string, Schema.Json>>;
}

const Body = Schema.fromJsonString(Schema.JsonObject);

/** A string field of the request body; any other value reads as `''`. */
export const bodyString = (request: Request, field: string) => {
  const value = request.body[field];

  return Predicate.isString(value) ? value : '';
};

export const notFound = (message: string) =>
  Response.json(
    { statusCode: 404, message, error: 'NotFound' },
    { status: 404 },
  );

/** The SDK's credentials and an HTTP client answered by `route`. */
export const fakeApi = <E>(
  route: (request: Request) => Effect.Effect<Response, E>,
) => {
  const sent: Array<Sent> = [];

  const client = HttpClient.make((request, url) =>
    Effect.gen(function* () {
      const text = Predicate.isTagged(request.body, 'Uint8Array')
        ? new TextDecoder().decode(request.body.body)
        : '';

      const body = yield* Schema.decodeEffect(Body)(text === '' ? '{}' : text);
      const path = url.pathname;
      sent.push({ method: request.method, path, body });

      const response = yield* route({
        method: request.method,
        path,
        query: url.searchParams,
        body,
      });

      return HttpClientResponse.fromWeb(request, response);
    }).pipe(Effect.orDie),
  );

  const layer = Layer.mergeAll(
    fromApiKey({ apiKey: Redacted.make('token'), apiBaseUrl: API }),
    Layer.succeed(HttpClient.HttpClient, client),
  );

  return { sent, layer };
};

export const writes = (sent: ReadonlyArray<Sent>) =>
  Arr.filter(sent, ({ method }) => method !== 'GET');

const hasDiffAndRead = <S extends { diff?: unknown; read?: unknown }>(
  service: S,
): service is S & Required<Pick<S, 'diff' | 'read'>> =>
  service.diff !== undefined && service.read !== undefined;

/** The resource's provider, with the diff and read every Infisical one has. */
export const providerOf = <R extends ResourceLike>(type: R['Type']) =>
  Effect.gen(function* () {
    const provider = yield* Provider.Provider<R>(type);

    if (!hasDiffAndRead(provider)) {
      return yield* Effect.die(`${type} has no diff or read`);
    }

    return provider;
  });

export const lifecycleFor = (id: string) => ({
  id,
  fqn: `shoemaker/prod/${id}`,
  instanceId: 'instance-1',
  session: noopSession,
  bindings: [],
});
