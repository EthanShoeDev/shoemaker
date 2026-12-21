import * as infisical from '@distilled.cloud/infisical';
import { unownedUnlessPrevious } from 'alchemy/AdoptPolicy';
import { isResolved } from 'alchemy/Diff';
import type { Input } from 'alchemy/Input';
import * as Provider from 'alchemy/Provider';
import { Resource } from 'alchemy/Resource';
import * as Effect from 'effect/Effect';
import * as Predicate from 'effect/Predicate';

import type { Providers } from './providers.ts';

/** What the project holds; Infisical scopes every API to one type. */
export type ProjectType = infisical.CreateProjectRequestType;

export interface ProjectProps {
  /**
   * Slug, unique in the organization. A stack can read the project's
   * secrets by it (`Infisical.Secrets({ project: slug })`). Updates in place.
   */
  slug: string;
  /** Display name. Updates in place. @default the slug */
  name?: string;
  /** Description. Updates in place. @default "" */
  description?: string;
  /** Project type. Changing it replaces the project. @default "secret-manager" */
  type?: ProjectType;
  /**
   * Create Infisical's default environments (`dev`, `staging`, `prod`).
   * Read only when the project is created. @default true
   */
  defaultEnvironments?: boolean;
  /**
   * While on, Infisical refuses to delete the project, so destroying the
   * stack fails until it is turned off. Updates in place. @default false
   */
  deleteProtection?: boolean;
}

export interface ProjectAttributes {
  /** Project UUID. */
  id: string;
  /** Project slug. */
  slug: string;
  /** Display name. */
  name: string;
  /** Description. */
  description: string;
  /** Project type. */
  type: string;
  /** Organization UUID. */
  orgId: string;
  /** Whether Infisical refuses to delete the project. */
  deleteProtection: boolean;
}

export type Project = Resource<
  'Infisical.Project',
  ProjectProps,
  ProjectAttributes,
  never,
  Providers
>;

/**
 * An Infisical project. Its slug names it, so a stack that reads its secrets
 * can name the project before it exists. Infisical projects carry no tags: a
 * project already at the slug that this stack didn't make needs `--adopt`.
 *
 * Deleting it soft-deletes the project: Infisical hides it and deletes it
 * for good after the organization's grace period. The deploying identity
 * needs permission to create projects in its organization, and Infisical
 * makes a machine identity that creates a project its admin.
 *
 * Changing `type` replaces the project; slug, name, description and delete
 * protection update in place.
 *
 * @see https://infisical.com/docs/api-reference/endpoints/projects/create-project
 *
 * ### Creating a Project
 * **Example:** A secrets project that a stack's `Infisical.Secrets` reads
 * ```typescript
 * const project = yield* Infisical.Project("Secrets", {
 *   slug: "my-app",
 *   name: "My App",
 *   deleteProtection: true,
 * });
 * ```
 *
 * @resource
 */
export const Project = Resource<Project>('Infisical.Project');

// oxlint-disable-next-line effecttsgo/lazy-effect -- Alchemy's provider API: matches every package, and can take options later
export const ProjectProvider = () =>
  Provider.succeed(Project, {
    list: () => Effect.succeed([]),
    read: Effect.fn(function* ({ olds, output, previous }) {
      if (output) {
        const live = yield* getProject(output.id);

        return live ? attributes(live) : undefined;
      }

      // Nothing records who made a project, so one found at the declared
      // slug is this stack's only when it is the generation being replaced.
      const live = yield* infisical
        .getProjectBySlug({ slug: olds.slug })
        .pipe(Effect.catchTag('NotFound', () => Effect.undefined));

      return live
        ? unownedUnlessPrevious(attributes(live), previous, 'id')
        : undefined;
    }),
    diff: Effect.fn(function* ({ news, output }) {
      if (!output) return undefined;

      if (!isSameType(news, output)) return { action: 'replace' } as const;

      if (!isResolved<ProjectProps>(news)) return { action: 'update' } as const;
      const live = yield* getProject(output.id);

      return live && isCurrent(attributes(live), news)
        ? undefined
        : ({ action: 'update' } as const);
    }),
    reconcile: Effect.fn(function* ({ news, output }) {
      const observed = output ? yield* getProject(output.id) : undefined;

      if (!observed) {
        const { project } = yield* (
          infisical
            .createProject({
              projectName: nameOf(news),
              projectDescription: news.description ?? '',
              slug: news.slug,
              type: news.type ?? 'secret-manager',
              shouldCreateDefaultEnvs: news.defaultEnvironments ?? true,
              hasDeleteProtection: news.deleteProtection ?? false,
            })
            // A retried create can fail on the slug the first attempt took.
            .pipe(infisical.Retry.none)
        );

        return attributes(project);
      }

      const live = attributes(observed);

      if (isCurrent(live, news)) return live;

      const { project } = yield* infisical.updateProject({
        projectId: live.id,
        name: nameOf(news),
        description: news.description ?? '',
        slug: news.slug,
        hasDeleteProtection: news.deleteProtection ?? false,
      });

      return attributes(project);
    }),
    delete: Effect.fn(function* ({ output }) {
      yield* infisical.deleteProject({ projectId: output.id }).pipe(
        Effect.asVoid,
        Effect.catchTag('NotFound', () => Effect.void),
      );
    }),
  });

const nameOf = (props: ProjectProps) => props.name ?? props.slug;

/** The declared type is resolved and is the project's. */
const isSameType = (news: Input<ProjectProps>, output: ProjectAttributes) => {
  const type = Predicate.hasProperty(news, 'type') ? news.type : undefined;

  return isResolved(type) && (type ?? 'secret-manager') === output.type;
};

const isCurrent = (live: ProjectAttributes, props: ProjectProps) =>
  live.slug === props.slug &&
  live.name === nameOf(props) &&
  live.description === (props.description ?? '') &&
  live.deleteProtection === (props.deleteProtection ?? false);

const getProject = (id: string) =>
  infisical.getProject({ projectId: id }).pipe(
    Effect.map(({ project }) => project),
    Effect.catchTag('NotFound', () => Effect.undefined),
  );

const attributes = (project: {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly description?: string | null | undefined;
  readonly type: string;
  readonly orgId: string;
  readonly hasDeleteProtection?: boolean | null | undefined;
}): ProjectAttributes => ({
  id: project.id,
  slug: project.slug,
  name: project.name,
  description: project.description ?? '',
  type: project.type,
  orgId: project.orgId,
  deleteProtection: project.hasDeleteProtection ?? false,
});
