import * as Arr from 'effect/Array';
import * as Predicate from 'effect/Predicate';
import * as Rec from 'effect/Record';

/**
 * Whether everything the declaration says holds of the live object.
 *
 * Keys the declaration leaves out aren't compared: Grafana fills defaults
 * (`intervalMs` on a query, `disableResolveMessage`) and stamps its own
 * fields, so comparing whole objects would report drift forever and rewrite
 * every object on every deploy, each write bumping its version and, for an
 * alert rule, resetting its evaluation. A value Grafana leaves out counts as
 * the default the declaration states. Arrays compare in order and length.
 */
export const subsetEqual = <A>(declared: A, live: A | undefined): boolean => {
  if (Predicate.isNullish(declared) || live === undefined) return true;

  if (Arr.isArray(declared)) {
    return (
      Arr.isArray(live) &&
      declared.length === live.length &&
      Arr.every(declared, (item, index) => subsetEqual(item, live[index]))
    );
  }

  if (!Predicate.isObject(declared)) return declared === live;

  return (
    Predicate.isObject(live) &&
    Arr.every(Rec.keys(declared), (key) =>
      subsetEqual(declared[key], live[key]),
    )
  );
};

/** Where an object's folder is, on every app-platform kind that has one. */
export const FOLDER_ANNOTATION = 'grafana.app/folder';

/** Omitted for the root: an empty value would name a folder with uid `''`. */
export const folderAnnotation = (folderUid: string | undefined) =>
  folderUid === undefined || folderUid === ''
    ? {}
    : { [FOLDER_ANNOTATION]: folderUid };

/** The optimistic lock a replace echoes, so a concurrent edit fails it. */
export const lockedAt = (resourceVersion: string | undefined) =>
  resourceVersion === undefined ? {} : { resourceVersion };
