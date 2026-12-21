import { Effect, Random } from 'effect';

import { withTracedSpan } from './index.ts';

const randomDelay = (min: number, max: number) =>
  Effect.flatMap(Random.nextIntBetween(min, max), (ms) => Effect.sleep(ms));

const fetchUser = Effect.gen(function* () {
  yield* Effect.log('user.fetch_started');
  yield* Effect.annotateCurrentSpan('user.id', 1);
  yield* Effect.annotateCurrentSpan('user.role', 'admin');
  yield* randomDelay(300, 600);
  yield* Effect.log('user.fetched').pipe(Effect.annotateLogs({ userId: 1 }));

  return { id: 1, name: 'Alice' };
}).pipe(withTracedSpan('fetchUser'));

const processData = Effect.gen(function* () {
  yield* Effect.log('data.processing_started');
  yield* randomDelay(200, 400);
  yield* Effect.logDebug('data.records_processed').pipe(
    Effect.annotateLogs({ count: 42 }),
  );
  yield* Effect.log('data.processing_finished');
}).pipe(withTracedSpan('processData'));

const connectToDatabase = Effect.gen(function* () {
  yield* Effect.log('db.connecting');
  yield* randomDelay(100, 200);
  yield* Effect.log('db.connected').pipe(
    Effect.annotateLogs({ system: 'postgresql' }),
  );
}).pipe(withTracedSpan('connectToDatabase'));

const queryUsers = Effect.gen(function* () {
  yield* Effect.log('db.query_started').pipe(
    Effect.annotateLogs({ table: 'users' }),
  );
  yield* Effect.annotateCurrentSpan('db.table', 'users');
  yield* Effect.annotateCurrentSpan('db.rows_returned', 42);
  yield* randomDelay(250, 500);
  yield* Effect.logDebug('db.query_finished').pipe(
    Effect.annotateLogs({ table: 'users', rows: 42, millis: 234 }),
  );
}).pipe(withTracedSpan('queryUsers'));

const queryOrders = Effect.gen(function* () {
  yield* Effect.log('db.query_started').pipe(
    Effect.annotateLogs({ table: 'orders' }),
  );
  yield* Effect.annotateCurrentSpan('db.table', 'orders');
  yield* Effect.annotateCurrentSpan('db.rows_returned', 156);
  yield* randomDelay(300, 600);
  yield* Effect.logDebug('db.query_finished').pipe(
    Effect.annotateLogs({ table: 'orders', rows: 156, millis: 412 }),
  );
  yield* Effect.logWarning('db.large_result').pipe(
    Effect.annotateLogs({ table: 'orders', rows: 156 }),
  );
}).pipe(withTracedSpan('queryOrders'));

const databaseOperations = Effect.gen(function* () {
  yield* Effect.log('db.operations_started');
  yield* connectToDatabase;
  yield* queryUsers;
  yield* queryOrders;
  yield* Effect.log('db.operations_finished');
}).pipe(withTracedSpan('databaseOperations'));

const sendNotifications = Effect.gen(function* () {
  yield* Effect.log('notify.sending').pipe(Effect.annotateLogs({ users: 3 }));
  yield* randomDelay(400, 800);
  yield* Effect.logInfo('notify.email_sent').pipe(
    Effect.annotateLogs({ to: 'user@example.com' }),
  );
  yield* Effect.logInfo('notify.push_sent');
}).pipe(withTracedSpan('sendNotifications'));

const updateCache = Effect.gen(function* () {
  yield* Effect.log('cache.invalidating');
  yield* randomDelay(150, 300);
  yield* Effect.logDebug('cache.key_invalidated').pipe(
    Effect.annotateLogs({ key: 'user:1' }),
  );
}).pipe(withTracedSpan('updateCache'));

const trackAnalytics = Effect.gen(function* () {
  yield* Effect.log('analytics.recording');
  yield* randomDelay(200, 500);
  yield* Effect.logDebug('analytics.event_recorded').pipe(
    Effect.annotateLogs({ event: 'page_view' }),
  );
}).pipe(withTracedSpan('trackAnalytics'));

const generateReport = Effect.gen(function* () {
  yield* Effect.log('report.generating');
  yield* randomDelay(400, 700);
  yield* Effect.logInfo('report.generated').pipe(
    Effect.annotateLogs({ file: 'report_2024_01.pdf' }),
  );
  yield* Effect.log('report.saved').pipe(Effect.annotateLogs({ store: 's3' }));
}).pipe(withTracedSpan('generateReport'));

/** A simulated API request handler: sequential, nested and parallel spans. */
export const demoProgram = Effect.gen(function* () {
  yield* Effect.log('request.started');
  const user = yield* fetchUser;
  yield* processData;
  yield* databaseOperations;
  yield* Effect.all([sendNotifications, updateCache, trackAnalytics], {
    concurrency: 'unbounded',
  }).pipe(withTracedSpan('sideEffects'));
  yield* generateReport;
  yield* Effect.sleep('200 millis').pipe(withTracedSpan('finalize'));
  yield* Effect.log('request.completed');

  return user;
}).pipe(withTracedSpan('main'));
