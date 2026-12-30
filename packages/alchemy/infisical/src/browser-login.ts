import { browserOAuth } from 'alchemy/Auth/BrowserOAuth';
import { UserFacingError } from 'alchemy/UserFacingError';
import { httpServer } from 'alchemy/Util/PlatformServices';
import * as ByteSize from 'effect/ByteSize';
import * as Clock from 'effect/Clock';
import * as Context from 'effect/Context';
import * as DateTime from 'effect/DateTime';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Base64 from 'effect/encoding/Base64';
import * as Base64Url from 'effect/encoding/Base64Url';
import * as HttpIncomingMessage from 'effect/http/HttpIncomingMessage';
import * as HttpServer from 'effect/http/HttpServer';
import * as HttpServerRequest from 'effect/http/HttpServerRequest';
import * as HttpServerResponse from 'effect/http/HttpServerResponse';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Redacted from 'effect/Redacted';
import * as Result from 'effect/Result';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

// Infisical's browser login, as its CLI runs it (`infisical login`): the web
// app's login page takes `callback_port`, and once the person has logged in and
// picked an organization it POSTs their token to that port on 127.0.0.1. When
// it can't, it shows the same payload, base64-encoded, to paste instead.

export class InfisicalLoginError extends Schema.TaggedError<
  InfisicalLoginError,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/infisical/src/browser-login/InfisicalLoginError', {
  message: Schema.String,
}) {
  readonly [UserFacingError] = true;
}

export interface InfisicalLogin {
  readonly email: string;
  readonly token: Redacted.Redacted;
  /** When the token expires, in epoch milliseconds. */
  readonly expires: number;
}

const LOGIN_TIMEOUT = '5 minutes';
const MAX_BODY = ByteSize.kibibytes(64);

// The page sends a few kilobytes over loopback. Closing the listener waits for
// open requests, so one that stalls must not hold up the login for long.
const BODY_TIMEOUT = '3 seconds';

// `JTWToken` is Infisical's own spelling.
const Handoff = Schema.fromJsonString(
  Schema.Struct({
    email: Schema.String,
    JTWToken: Schema.NonEmptyString,
  }),
);

const Claims = Schema.fromJsonString(Schema.Struct({ exp: Schema.Finite }));

const expiryOf = (token: string) =>
  Option.fromNullishOr(Str.split(token, '.')[1]).pipe(
    Option.flatMap((payload) =>
      Result.getSuccess(Base64Url.decodeString(payload)),
    ),
    Option.flatMap(Schema.decodeOption(Claims)),
    Option.map(({ exp }) => exp * 1000),
  );

const parseHandoff = Effect.fn('infisical.parseHandoff')(function* (
  body: string,
) {
  const handoff = Schema.decodeOption(Handoff)(body);

  const expires = Option.flatMap(handoff, ({ JTWToken }) => expiryOf(JTWToken));

  if (Option.isNone(handoff) || Option.isNone(expires)) {
    return yield* InfisicalLoginError.make({
      message: 'That is not a login token from Infisical.',
    });
  }

  if (expires.value <= (yield* Clock.currentTimeMillis)) {
    return yield* InfisicalLoginError.make({
      message: 'The login token from Infisical has already expired.',
    });
  }

  return {
    email: handoff.value.email,
    token: Redacted.make(handoff.value.JTWToken),
    expires: expires.value,
  } satisfies InfisicalLogin;
});

/** The token Infisical's page shows when it can't reach the listener. */
export const parsePastedLogin = (input: string) =>
  Base64.decodeString(Str.trim(input)).pipe(
    Result.getOrElse(() => ''),
    parseHandoff,
  );

/**
 * Listen on a free loopback port for the token Infisical's page sends. Only
 * a request from the instance's own origin counts, so no other page open in the
 * browser can log this machine in as someone else. The listener closes with the
 * scope.
 */
export const startBrowserLogin = Effect.fn('infisical.startBrowserLogin')(
  function* (instance: string) {
    const parsed = URL.parse(instance);

    if (parsed === null || !/^https?:$/u.test(parsed.protocol)) {
      return yield* InfisicalLoginError.make({
        message:
          "The Infisical URL must be the instance's http(s) address, such as https://infisical.example.com.",
      });
    }

    const { origin } = parsed;
    const received = yield* Deferred.make<InfisicalLogin>();

    const respond = Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;

      if (request.headers.origin !== origin) return 403;

      if (request.method === 'OPTIONS') return 204;

      if (request.method !== 'POST') return 405;

      return yield* request.text.pipe(
        Effect.timeout(BODY_TIMEOUT),
        Effect.flatMap(parseHandoff),
        Effect.flatMap((login) => Deferred.succeed(received, login)),
        Effect.as(200),
        // The page then offers the token to paste, so keep waiting.
        Effect.orElseSucceed(() => 400),
      );
    });

    const listener = yield* Layer.build(httpServer(0)).pipe(
      Effect.mapError(({ cause }) =>
        InfisicalLoginError.make({
          message: `Could not listen for Infisical's login: ${String(cause)}`,
        }),
      ),
    );

    yield* respond.pipe(
      Effect.map((status) =>
        HttpServerResponse.empty({
          status,
          headers: {
            'access-control-allow-origin': origin,
            'access-control-allow-credentials': 'true',
            'access-control-allow-methods': 'POST, OPTIONS',
            'access-control-allow-headers': 'content-type',
            // Chrome asks before a public page may reach a loopback address.
            'access-control-allow-private-network': 'true',
            vary: 'Origin',
            connection: 'close',
          },
        }),
      ),
      Effect.provideService(HttpIncomingMessage.MaxBodySize, MAX_BODY),
      HttpServer.serveEffect(),
      Effect.provideContext(listener),
    );

    const { address } = Context.get(listener, HttpServer.HttpServer);
    const port = 'port' in address ? address.port : 0;

    return {
      url: `${origin}/login?callback_port=${port}`,
      login: Deferred.await(received),
    };
  },
);

/** Log in to `instance` in the browser, with pasting the token as the fallback. */
export const browserLogin = Effect.fn('infisical.browserLogin')(
  function* (instance: string) {
    const { url, login } = yield* startBrowserLogin(instance);

    return yield* browserOAuth({
      provider: 'Infisical',
      url,
      callback: login,
      exchange: parsePastedLogin,
    });
  },
  Effect.scoped,
  Effect.timeoutOrElse({
    duration: LOGIN_TIMEOUT,
    orElse: () =>
      Effect.fail(
        InfisicalLoginError.make({
          message: 'No Infisical login arrived within 5 minutes.',
        }),
      ),
  }),
);

/** `me@example.com until 2027-01-07`, for the message after a login. */
export const describeLogin = ({ email, expires }: InfisicalLogin) =>
  `${email} until ${DateTime.formatIsoDateUtc(DateTime.makeUnsafe(expires))}`;
