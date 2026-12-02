import { fromApiKey } from '@distilled.cloud/infisical/Credentials';
import { assert, describe, it } from '@effect/vitest';
import { Unowned } from 'alchemy/AdoptPolicy';
import * as Provider from 'alchemy/Provider';
import { noopSession } from 'alchemy/Report';
import {
  Array as Arr,
  Effect,
  Layer,
  Option,
  Predicate,
  Redacted,
  Schema,
  String as Str,
} from 'effect';
import { HttpClient, HttpClientResponse } from 'effect/http';

import {
  type Project,
  type ProjectProps,
  ProjectProvider,
} from '../infisical/src/index.ts';

// Infisical's project API, in memory, behind the generated SDK the provider
// calls, so every request and response goes through its schemas.

const API = 'https://infisical.test';
const ORG = 'org-1';

interface Stored {
  readonly id: string;
  slug: string;
  name: string;
  description: string;
  readonly type: string;
  hasDeleteProtection: boolean;
  deleted: boolean;
}

interface Sent {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
}

const Body = Schema.fromJsonString(
  Schema.Record(Schema.String, Schema.Unknown),
);

const CreateBody = Schema.Struct({
  projectName: Schema.String,
  projectDescription: Schema.optional(Schema.String),
  slug: Schema.String,
  type: Schema.optional(Schema.String),
  shouldCreateDefaultEnvs: Schema.optional(Schema.Boolean),
  hasDeleteProtection: Schema.optional(Schema.Boolean),
});

const UpdateBody = Schema.Struct({
  name: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  slug: Schema.optional(Schema.String),
  hasDeleteProtection: Schema.optional(Schema.Boolean),
});

const wire = (project: Stored) => ({
  id: project.id,
  _id: project.id,
  slug: project.slug,
  name: project.name,
  description: project.description,
  type: project.type,
  orgId: ORG,
  hasDeleteProtection: project.hasDeleteProtection,
  createdAt: '2026-12-02T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
  environments: [{ id: 'env-prod', name: 'Production', slug: 'prod' }],
  deletedEnvironments: [],
});

const notFound = () =>
  Response.json(
    { statusCode: 404, message: 'Project not found', error: 'NotFound' },
    { status: 404 },
  );

const makeInfisical = () => {
  const projects = new Map<string, Stored>();
  const sent: Array<Sent> = [];
  let next = 0;

  const live = (id: string) => {
    const project = projects.get(id);
    return project === undefined || project.deleted ? undefined : project;
  };

  const route = Effect.fnUntraced(function* (
    method: string,
    path: string,
    body: Readonly<Record<string, unknown>>,
  ) {
    const segments = Str.split(path, '/');
    const id = segments[4] ?? '';
    if (method === 'POST' && path === '/api/v1/projects') {
      const create = yield* Schema.decodeUnknownEffect(CreateBody)(body);
      if (
        Arr.some([...projects.values()], ({ slug }) => slug === create.slug)
      ) {
        return Response.json({ message: 'Slug taken' }, { status: 400 });
      }
      next += 1;
      const project: Stored = {
        id: `project-${next}`,
        slug: create.slug,
        name: create.projectName,
        description: create.projectDescription ?? '',
        type: create.type ?? 'secret-manager',
        hasDeleteProtection: create.hasDeleteProtection ?? false,
        deleted: false,
      };
      projects.set(project.id, project);
      return Response.json({ project: wire(project) });
    }
    if (method === 'GET' && segments[4] === 'slug') {
      const project = Arr.findFirst(
        [...projects.values()],
        ({ slug, deleted }) => slug === segments[5] && !deleted,
      );
      return Option.match(project, {
        onNone: notFound,
        onSome: (found) => Response.json(wire(found)),
      });
    }
    const project = live(id);
    if (project === undefined) return notFound();
    if (method === 'GET') return Response.json({ project: wire(project) });
    if (method === 'PATCH') {
      const update = yield* Schema.decodeEffect(UpdateBody)(body);
      project.name = update.name ?? project.name;
      project.description = update.description ?? project.description;
      project.slug = update.slug ?? project.slug;
      project.hasDeleteProtection =
        update.hasDeleteProtection ?? project.hasDeleteProtection;
      return Response.json({ project: wire(project) });
    }
    if (project.hasDeleteProtection) {
      return Response.json(
        { message: 'Delete protection is on' },
        { status: 400 },
      );
    }
    project.deleted = true;
    return Response.json({ project: wire(project) });
  });

  const client = HttpClient.make((request, url) =>
    Effect.gen(function* () {
      const text = Predicate.isTagged(request.body, 'Uint8Array')
        ? new TextDecoder().decode(request.body.body)
        : '';
      const body = yield* Schema.decodeEffect(Body)(text === '' ? '{}' : text);
      const path = url.pathname;
      sent.push({ method: request.method, path, body });
      const response = yield* route(request.method, path, body);
      return HttpClientResponse.fromWeb(request, response);
    }).pipe(Effect.orDie),
  );

  const layer = ProjectProvider().pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        fromApiKey({ apiKey: Redacted.make('token'), apiBaseUrl: API }),
        Layer.succeed(HttpClient.HttpClient, client),
      ),
    ),
  );
  return { projects, sent, layer };
};

const hasDiffAndRead = <S extends { diff?: unknown; read?: unknown }>(
  service: S,
): service is S & Required<Pick<S, 'diff' | 'read'>> =>
  service.diff !== undefined && service.read !== undefined;

const provider = Effect.gen(function* () {
  const projects = yield* Provider.Provider<Project>('Infisical.Project');
  if (!hasDiffAndRead(projects)) {
    return yield* Effect.die('Infisical.Project has no diff or read');
  }
  return projects;
});

const lifecycle = {
  id: 'Secrets',
  fqn: 'shoemaker/prod/Secrets',
  instanceId: 'instance-1',
  session: noopSession,
  bindings: [],
};

const PROPS: ProjectProps = { slug: 'shoemaker', deleteProtection: true };

const created = Effect.gen(function* () {
  const projects = yield* provider;
  return yield* projects.reconcile({
    ...lifecycle,
    news: PROPS,
    olds: undefined,
    output: undefined,
  });
});

const writes = (sent: ReadonlyArray<Sent>) =>
  Arr.filter(sent, ({ method }) => method !== 'GET');

describe('Infisical.Project', () => {
  it.effect('creates a secrets project at the slug, named by it', () => {
    const fake = makeInfisical();
    return Effect.gen(function* () {
      const output = yield* created;
      assert.deepStrictEqual(output, {
        id: 'project-1',
        slug: 'shoemaker',
        name: 'shoemaker',
        description: '',
        type: 'secret-manager',
        orgId: ORG,
        deleteProtection: true,
      });
      assert.deepStrictEqual(writes(fake.sent), [
        {
          method: 'POST',
          path: '/api/v1/projects',
          body: {
            projectName: 'shoemaker',
            projectDescription: '',
            slug: 'shoemaker',
            type: 'secret-manager',
            shouldCreateDefaultEnvs: true,
            hasDeleteProtection: true,
          },
        },
      ]);
    }).pipe(Effect.provide(fake.layer));
  });

  it.effect('sends nothing when the project already matches', () => {
    const fake = makeInfisical();
    return Effect.gen(function* () {
      const projects = yield* provider;
      const output = yield* created;
      const diff = yield* projects.diff({
        ...lifecycle,
        olds: PROPS,
        news: PROPS,
        oldBindings: [],
        newBindings: [],
        output,
      });
      assert.isUndefined(diff);
      yield* projects.reconcile({
        ...lifecycle,
        news: PROPS,
        olds: PROPS,
        output,
      });
      assert.lengthOf(writes(fake.sent), 1);
    }).pipe(Effect.provide(fake.layer));
  });

  it.effect('updates its name, description and slug in place', () => {
    const fake = makeInfisical();
    return Effect.gen(function* () {
      const projects = yield* provider;
      const output = yield* created;
      const news: ProjectProps = {
        ...PROPS,
        slug: 'shoemaker-tools',
        name: 'Shoemaker',
        description: 'Preview registry',
      };
      const diff = yield* projects.diff({
        ...lifecycle,
        olds: PROPS,
        news,
        oldBindings: [],
        newBindings: [],
        output,
      });
      assert.deepStrictEqual(diff, { action: 'update' });
      const updated = yield* projects.reconcile({
        ...lifecycle,
        news,
        olds: PROPS,
        output,
      });
      assert.deepInclude(updated, {
        id: output.id,
        slug: 'shoemaker-tools',
        name: 'Shoemaker',
        description: 'Preview registry',
      });
      assert.deepInclude(fake.projects.get(output.id), {
        slug: 'shoemaker-tools',
      });
    }).pipe(Effect.provide(fake.layer));
  });

  it.effect('replaces it for another type', () => {
    const fake = makeInfisical();
    return Effect.gen(function* () {
      const projects = yield* provider;
      const output = yield* created;
      const diff = yield* projects.diff({
        ...lifecycle,
        olds: PROPS,
        news: { ...PROPS, type: 'kms' },
        oldBindings: [],
        newBindings: [],
        output,
      });
      assert.deepStrictEqual(diff, { action: 'replace' });
    }).pipe(Effect.provide(fake.layer));
  });

  it.effect('reports a project at the slug it did not make as unowned', () => {
    const fake = makeInfisical();
    return Effect.gen(function* () {
      const projects = yield* provider;
      const output = yield* created;
      const found = yield* projects.read({
        ...lifecycle,
        olds: PROPS,
        output: undefined,
      });
      assert.isTrue(Unowned.is(found));
      const replacing = yield* projects.read({
        ...lifecycle,
        olds: PROPS,
        output: undefined,
        previous: output,
      });
      assert.isFalse(Unowned.is(replacing));
      assert.deepStrictEqual(replacing, output);
    }).pipe(Effect.provide(fake.layer));
  });

  it.effect('is gone once deleted, and deleting again succeeds', () => {
    const fake = makeInfisical();
    return Effect.gen(function* () {
      const projects = yield* provider;
      const output = yield* created;
      const protectedDelete = yield* Effect.flip(
        projects.delete({ ...lifecycle, olds: PROPS, output }),
      );
      assert.strictEqual(protectedDelete._tag, 'BadRequest');
      const unprotected = yield* projects.reconcile({
        ...lifecycle,
        news: { slug: 'shoemaker' },
        olds: PROPS,
        output,
      });
      yield* projects.delete({
        ...lifecycle,
        olds: PROPS,
        output: unprotected,
      });
      const read = yield* projects.read({
        ...lifecycle,
        olds: PROPS,
        output: unprotected,
      });
      assert.isUndefined(read);
      yield* projects.delete({
        ...lifecycle,
        olds: PROPS,
        output: unprotected,
      });
      // Refused while protected, then deleted, then already gone.
      assert.lengthOf(
        Arr.filter(fake.sent, ({ method }) => method === 'DELETE'),
        3,
      );
    }).pipe(Effect.provide(fake.layer));
  });
});
