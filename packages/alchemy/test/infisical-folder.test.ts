import { assert, describe, it } from '@effect/vitest';
import { Unowned } from 'alchemy/AdoptPolicy';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

import {
  type Folder,
  type FolderProps,
  FolderProvider,
} from '../infisical/src/index.ts';
import {
  fakeApi,
  lifecycleFor,
  notFound,
  providerOf,
  type Request,
  writes,
} from './fake-infisical.ts';

// Infisical's folder API, in memory: every folder knows the path of the
// folder it sits in.

interface Stored {
  readonly id: string;
  readonly projectId: string;
  readonly environment: string;
  readonly parent: string;
  name: string;
  description: string;
  deleted: boolean;
}

const CreateBody = Schema.Struct({
  projectId: Schema.String,
  environment: Schema.String,
  name: Schema.String,
  path: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
});

const UpdateBody = Schema.Struct({
  name: Schema.String,
  description: Schema.optional(Schema.String),
});

const fullPath = ({ parent, name }: Stored) =>
  parent === '/' ? `/${name}` : `${parent}/${name}`;

const wire = (folder: Stored) => ({
  id: folder.id,
  name: folder.name,
  version: 1,
  createdAt: '2026-12-02T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
  envId: `env-${folder.environment}`,
  parentId: null,
  isReserved: false,
  description: folder.description,
  path: fullPath(folder),
});

const makeInfisical = () => {
  const folders = new Map<string, Stored>();
  let next = 0;

  const live = () =>
    Arr.filter([...folders.values()], ({ deleted }) => !deleted);

  const route = Effect.fnUntraced(function* ({
    method,
    path,
    query,
    body,
  }: Request) {
    const id = Str.split(path, '/')[4];

    if (method === 'POST') {
      const create = yield* Schema.decodeUnknownEffect(CreateBody)(body);
      const parent = create.path ?? '/';

      const here = Arr.filter(
        live(),
        (folder) =>
          folder.projectId === create.projectId &&
          folder.environment === create.environment,
      );

      if (parent !== '/' && !Arr.some(here, (f) => fullPath(f) === parent)) {
        return notFound('Parent folder not found');
      }

      if (
        Arr.some(here, (f) => f.parent === parent && f.name === create.name)
      ) {
        return Response.json(
          { message: 'Folder already exists' },
          { status: 400 },
        );
      }

      next += 1;

      const folder: Stored = {
        id: `folder-${next}`,
        projectId: create.projectId,
        environment: create.environment,
        parent,
        name: create.name,
        description: create.description ?? '',
        deleted: false,
      };

      folders.set(folder.id, folder);

      return Response.json({ folder: wire(folder) });
    }

    if (id === undefined) {
      return Response.json({
        folders: Arr.map(
          Arr.filter(
            live(),
            (folder) =>
              folder.projectId === query.get('projectId') &&
              folder.environment === query.get('environment') &&
              folder.parent === query.get('path'),
          ),
          wire,
        ),
      });
    }

    const folder = folders.get(id);

    if (folder === undefined || folder.deleted) {
      return notFound('Folder not found');
    }

    if (method === 'GET') {
      return Response.json({
        folder: {
          ...wire(folder),
          environment: {
            envId: `env-${folder.environment}`,
            envName: folder.environment,
            envSlug: folder.environment,
          },
          projectId: folder.projectId,
        },
      });
    }

    if (method === 'PATCH') {
      const update = yield* Schema.decodeUnknownEffect(UpdateBody)(body);
      folder.name = update.name;
      folder.description = update.description ?? '';

      return Response.json({ folder: wire(folder) });
    }

    folder.deleted = true;

    return Response.json({ folder: wire(folder) });
  });

  const api = fakeApi(route);
  const layer = FolderProvider().pipe(Layer.provideMerge(api.layer));

  return { folders, sent: api.sent, layer };
};

const provider = providerOf<Folder>('Infisical.Folder');

const lifecycle = lifecycleFor('CiFolder');

const PROPS: FolderProps = {
  project: 'project-1',
  environment: 'prod',
  name: 'ci',
};

const create = (news: FolderProps) =>
  Effect.gen(function* () {
    const folders = yield* provider;

    return yield* folders.reconcile({
      ...lifecycle,
      news,
      olds: undefined,
      output: undefined,
    });
  });

describe('Infisical.Folder', () => {
  it.effect('creates the folder at the root, for secrets at its path', () => {
    const fake = makeInfisical();

    return Effect.gen(function* () {
      const output = yield* create(PROPS);
      assert.deepStrictEqual(output, {
        id: 'folder-1',
        project: 'project-1',
        environment: 'prod',
        path: '/',
        name: 'ci',
        description: '',
        secretPath: '/ci',
      });
      assert.deepStrictEqual(writes(fake.sent), [
        {
          method: 'POST',
          path: '/api/v2/folders',
          body: {
            projectId: 'project-1',
            environment: 'prod',
            path: '/',
            name: 'ci',
            description: '',
          },
        },
      ]);
    }).pipe(Effect.provide(fake.layer));
  });

  it.effect('nests a folder in the folder at its path', () => {
    const fake = makeInfisical();

    return Effect.gen(function* () {
      const parent = yield* create({ ...PROPS, name: 'app' });
      const child = yield* create({ ...PROPS, path: parent.secretPath });
      assert.deepInclude(child, { path: '/app', secretPath: '/app/ci' });
    }).pipe(Effect.provide(fake.layer));
  });

  it.effect('sends nothing when the folder already matches', () => {
    const fake = makeInfisical();

    return Effect.gen(function* () {
      const folders = yield* provider;
      const output = yield* create(PROPS);

      const diff = yield* folders.diff({
        ...lifecycle,
        olds: PROPS,
        news: PROPS,
        oldBindings: [],
        newBindings: [],
        output,
      });

      assert.isUndefined(diff);
      yield* folders.reconcile({
        ...lifecycle,
        news: PROPS,
        olds: PROPS,
        output,
      });
      assert.lengthOf(writes(fake.sent), 1);
    }).pipe(Effect.provide(fake.layer));
  });

  it.effect('renames it and changes its description in place', () => {
    const fake = makeInfisical();

    return Effect.gen(function* () {
      const folders = yield* provider;
      const output = yield* create(PROPS);

      const news: FolderProps = {
        ...PROPS,
        name: 'deploy',
        description: 'What CI reads',
      };

      const diff = yield* folders.diff({
        ...lifecycle,
        olds: PROPS,
        news,
        oldBindings: [],
        newBindings: [],
        output,
      });

      assert.deepStrictEqual(diff, { action: 'update' });

      const updated = yield* folders.reconcile({
        ...lifecycle,
        news,
        olds: PROPS,
        output,
      });

      assert.deepInclude(updated, {
        id: output.id,
        name: 'deploy',
        description: 'What CI reads',
        secretPath: '/deploy',
      });
      assert.deepInclude(fake.folders.get(output.id), { name: 'deploy' });
    }).pipe(Effect.provide(fake.layer));
  });

  it.effect('replaces it in another project, environment or path', () => {
    const fake = makeInfisical();

    return Effect.gen(function* () {
      const folders = yield* provider;
      const output = yield* create(PROPS);

      for (const news of [
        { ...PROPS, project: 'project-2' },
        { ...PROPS, environment: 'dev' },
        { ...PROPS, path: '/app' },
      ]) {
        const diff = yield* folders.diff({
          ...lifecycle,
          olds: PROPS,
          news,
          oldBindings: [],
          newBindings: [],
          output,
        });

        assert.deepStrictEqual(diff, { action: 'replace' });
      }
    }).pipe(Effect.provide(fake.layer));
  });

  it.effect('reports a folder at the path it did not make as unowned', () => {
    const fake = makeInfisical();

    return Effect.gen(function* () {
      const folders = yield* provider;

      const absent = yield* folders.read({
        ...lifecycle,
        olds: PROPS,
        output: undefined,
      });

      assert.isUndefined(absent);
      const output = yield* create(PROPS);

      const found = yield* folders.read({
        ...lifecycle,
        olds: PROPS,
        output: undefined,
      });

      assert.isTrue(Unowned.is(found));

      const replacing = yield* folders.read({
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
      const folders = yield* provider;
      const output = yield* create(PROPS);
      yield* folders.delete({ ...lifecycle, olds: PROPS, output });
      const read = yield* folders.read({ ...lifecycle, olds: PROPS, output });
      assert.isUndefined(read);
      yield* folders.delete({ ...lifecycle, olds: PROPS, output });

      const deletes = Arr.filter(
        fake.sent,
        ({ method }) => method === 'DELETE',
      );

      assert.deepStrictEqual(deletes[0], {
        method: 'DELETE',
        path: '/api/v2/folders/folder-1',
        body: { projectId: 'project-1', environment: 'prod', path: '/' },
      });
      assert.lengthOf(deletes, 2);
    }).pipe(Effect.provide(fake.layer));
  });
});
