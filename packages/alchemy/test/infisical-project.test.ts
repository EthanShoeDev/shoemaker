import { assert, describe, it } from '@effect/vitest';
import { Unowned } from 'alchemy/AdoptPolicy';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

import {
  type Project,
  type ProjectProps,
  ProjectProvider,
} from '../infisical/src/index.ts';
import {
  fakeApi,
  lifecycleFor,
  notFound,
  providerOf,
  type Request,
  writes,
} from './fake-infisical.ts';

// Infisical's project API, in memory.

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

const makeInfisical = () => {
  const projects = new Map<string, Stored>();
  let next = 0;

  const route = Effect.fnUntraced(function* ({ method, path, body }: Request) {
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
        onNone: () => notFound('Project not found'),
        onSome: (found) => Response.json(wire(found)),
      });
    }

    const project = projects.get(id);

    if (project === undefined || project.deleted) {
      return notFound('Project not found');
    }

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

  const api = fakeApi(route);
  const layer = ProjectProvider().pipe(Layer.provideMerge(api.layer));

  return { projects, sent: api.sent, layer };
};

const provider = providerOf<Project>('Infisical.Project');

const lifecycle = lifecycleFor('Secrets');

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
