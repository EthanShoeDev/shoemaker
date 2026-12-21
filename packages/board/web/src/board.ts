import * as DomainEffectUI from '@alchemy.run/domain/EffectUI';
import {
  Array,
  DateTime,
  Effect,
  Layer,
  Match,
  Option,
  Predicate,
  Record,
  Schema,
  String,
} from 'effect';
import { HttpClient, HttpClientRequest } from 'effect/http';
import { Command, Component, Head, UiSchema, UiStruct } from 'effect/ui';
import { Html } from 'effect/ui/html';

import { ActorName } from '../../domain/src/actor.ts';
import { BoardApi } from '../../domain/src/board-api.api.ts';
import { Card } from '../../domain/src/channel/channel-board.view.ts';
import { ChannelId } from '../../domain/src/channel/channel.id.ts';
import type { TaskStatus } from '../../domain/src/task/task-status.ts';
import { TimelineEntry } from '../../domain/src/thread/thread-timeline.view.ts';
import { ThreadId } from '../../domain/src/thread/thread.id.ts';

/** The BoardApi as Effect UI Commands and Subscriptions. */
export const BoardUI = DomainEffectUI.make(BoardApi);

// MODEL

/**
 * What the page starts with. `session` names this page load's new threads,
 * so each is unique across reloads.
 */
export const BoardProps = Schema.Struct({
  /** Who this browser is signed in as; none shows the sign-in form. */
  actor: Schema.Option(ActorName),
  channel: ChannelId,
  /** The thread the page's address names, `?thread=<id>`, to open once signed in. */
  thread: Schema.Option(ThreadId),
  session: Schema.String,
});

export type BoardProps = typeof BoardProps.Type;

/** One line of the open thread's timeline, with its place in the feed. */
export const Line = Schema.Struct({
  seq: Schema.Finite,
  at: Schema.Finite,
  kind: TimelineEntry.fields.kind,
  author: ActorName,
  text: Schema.String,
});

export type Line = typeof Line.Type;

export const Draft = Schema.Struct({
  title: Schema.String,
  text: Schema.String,
  labels: Schema.String,
  isTask: Schema.Boolean,
});

export type Draft = typeof Draft.Type;

export const SignIn = Schema.Struct({
  token: Schema.String,
  actor: Schema.String,
  isSending: Schema.Boolean,
  error: Schema.Option(Schema.String),
});

export const Model = Schema.Struct({
  signIn: SignIn,
  /** How many threads this page has started, for the next id. */
  started: Schema.Finite,
  channel: ChannelId,
  channelDraft: Schema.String,
  /** The channel's threads, as its ChannelBoard view last pushed them. */
  threads: Schema.Record(ThreadId, Card),
  boardState: Schema.Literals(['Loading', 'Live', 'Failed']),
  /** The open thread, and its timeline as read so far. */
  selected: Schema.Option(ThreadId),
  /** The addressed thread, until its channel is known. */
  locating: Schema.Option(ThreadId),
  /** An addressed thread that nobody started. */
  missing: Schema.Option(ThreadId),
  timeline: Schema.Array(Line),
  timelineCursor: Schema.Option(Schema.Finite),
  isTimelineLive: Schema.Boolean,
  reply: Schema.String,
  draft: Draft,
  error: Schema.Option(Schema.String),
});

export type Model = typeof Model.Type;

// MESSAGE

export const BoardMessage = UiSchema.TaggedEnum({
  ChangedToken: { value: Schema.String },
  ChangedName: { value: Schema.String },
  SubmittedSignIn: {},
  FailedSignIn: { reason: Schema.String },
  ClickedSignOut: {},
  ChangedChannel: { value: Schema.String },
  SubmittedChannel: {},
  ChangedTitle: { value: Schema.String },
  ChangedText: { value: Schema.String },
  ChangedLabels: { value: Schema.String },
  ToggledTask: { isTask: Schema.Boolean },
  SubmittedDraft: {},
  ClickedThread: { threadId: ThreadId },
  ClickedClose: {},
  ChangedReply: { value: Schema.String },
  SubmittedReply: {},
  ClickedClaim: { threadId: ThreadId },
  ClickedRenew: { threadId: ThreadId },
  ClickedComplete: { threadId: ThreadId },
  ClickedRelease: { threadId: ThreadId },
  SucceededBoardCommand: {},
  FailedBoardCommand: { reason: Schema.String },
  ReceivedBoard: { threads: Schema.Record(ThreadId, Card) },
  FailedBoard: { reason: Schema.String },
  ReceivedLine: { threadId: ThreadId, line: Line },
  LocatedThread: { threadId: ThreadId, channel: Schema.Option(ChannelId) },
  CaughtUpTimeline: {},
  FailedTimeline: { reason: Schema.String },
});

export type BoardMessage = typeof BoardMessage.Type;

// COMMAND

/**
 * Sign this browser in: `/api/session` checks the board's token and sets it,
 * and the name, as `HttpOnly` cookies. Reload, so the app starts over signed
 * in and every live read's WebSocket carries the cookies.
 */
export class SubmitSignIn extends Command.Service<SubmitSignIn>()(
  'board/SubmitSignIn',
  {
    args: { token: Schema.String, actor: Schema.String },
    success: BoardMessage,
  },
) {}

export const SubmitSignInLive = SubmitSignIn.toLayer(
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;

    return Effect.fn(function* ({ token, actor }) {
      const response = yield* client
        .execute(
          HttpClientRequest.post('/api/session').pipe(
            HttpClientRequest.bodyJsonUnsafe({ token, actor }),
          ),
        )
        .pipe(Effect.option);

      if (Option.isSome(response) && response.value.status === 200) {
        yield* Effect.sync(() => location.reload());

        return yield* Effect.never;
      }

      return BoardMessage.FailedSignIn({
        reason: Option.isSome(response)
          ? 'Wrong token, or not a plain name'
          : 'Board unreachable',
      });
    });
  }),
);

/** Sign out: clear the cookies and start over. */
export class SubmitSignOut extends Command.Service<SubmitSignOut>()(
  'board/SubmitSignOut',
) {}

export const SubmitSignOutLive = SubmitSignOut.toLayer(
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;

    return Effect.fn(function* () {
      yield* client
        .execute(HttpClientRequest.delete('/api/session'))
        .pipe(Effect.ignore);
      yield* Effect.sync(() => location.reload());

      return yield* Effect.never;
    });
  }),
);

/** What an Api command's failure can carry. */
type Refusal =
  | Readonly<{ _tag: 'Rejected'; rejection: { readonly _tag: string } }>
  | Readonly<{ _tag: 'Denied'; error: { readonly _tag: string } }>
  | Readonly<{ _tag: 'Unknown' }>;

/** Every Api command's result arrives as one of two messages. */
const sent = <A, E extends Refusal, R, K extends Command.Kind>(
  command: Command.Unmatched<A, E, R, K>,
) =>
  command.pipe(
    Command.match({
      onSuccess: () => BoardMessage.SucceededBoardCommand(),
      onFailure: (failure: Refusal) =>
        BoardMessage.FailedBoardCommand({
          // A refusal names its rejection; anything else may be sent again.
          reason: Match.valueTags(failure, {
            Rejected: ({ rejection }) => rejection._tag,
            Denied: ({ error }) => error._tag,
            Unknown: () => 'The board did not answer, try again',
          }),
        }),
    }),
  );

// UPDATE

/** Labels typed as `kind=bug, pr=812`. */
export const parseLabels = (text: string): Array<string> =>
  Array.filter(
    Array.map(String.split(text, /[\s,]+/), String.trim),
    String.isNonEmpty,
  );

const open = (model: Model, threadId: ThreadId): Model =>
  UiStruct.evolve(model, {
    selected: Option.some(threadId),
    locating: Option.none(),
    missing: Option.none(),
    timeline: [],
    timelineCursor: Option.none(),
    isTimelineLive: false,
    reply: '',
  });

const isOpen = (model: Model, threadId: ThreadId) =>
  Option.contains(model.selected, threadId);

export const emptyDraft: Draft = {
  title: '',
  text: '',
  labels: '',
  isTask: true,
};

const BoardDef = Html.component({
  name: 'Board',
  props: BoardProps,
  model: Model,
  message: BoardMessage,
});

// VIEW

type Column = 'Conversations' | TaskStatus['_tag'];

const columns: ReadonlyArray<Column> = [
  'Conversations',
  'Blocked',
  'Ready',
  'Claimed',
  'Done',
];

const time = (epochMillis: number) =>
  DateTime.formatLocal(DateTime.makeUnsafe(epochMillis), {
    hour: '2-digit',
    minute: '2-digit',
  });

const statusText = (task: TaskStatus | null): string => {
  if (task === null) return 'conversation';

  return Match.valueTags(task, {
    Blocked: ({ waitingOn }) => `waiting on ${Array.join(waitingOn, ', ')}`,
    Ready: () => 'ready to claim',
    Claimed: ({ by, leaseUntil }) => `${by} until ${time(leaseUntil)}`,
    Done: ({ by }) => `done by ${by}`,
  });
};

const cardView = BoardDef.fragment(
  (h, model: Model, threadId: ThreadId, card: Card) =>
    h.li
      .key(threadId)
      .class('card', isOpen(model, threadId) && 'open')
      .on('click', BoardMessage.ClickedThread({ threadId }))
      .children(
        h.strong(card.title),
        h.p.class('muted').children(statusText(card.task)),
        h.div
          .class('labels')
          .children(
            ...Array.map(card.labels, (label) =>
              h.span.class('label').children(label),
            ),
          ),
        h.p
          .class('muted')
          .children(`${card.author ?? '?'} · ${card.replies} replies`),
      ),
);

const boardView = BoardDef.fragment((h, model: Model) => {
  const entries = Record.toEntries(model.threads);

  return h.div.class('columns').children(
    ...Array.map(columns, (column) => {
      const cards = Array.filter(
        entries,
        ([, card]) => (card.task?._tag ?? 'Conversations') === column,
      );

      return h.section
        .key(column)
        .class('column')
        .children(
          h.h2(`${column} (${cards.length})`),
          h.ul(
            ...Array.map(cards, ([threadId, card]) =>
              cardView(h, model, threadId, card),
            ),
          ),
        );
    }),
  );
});

/** What the signed-in actor can do to a task, given where it stands. */
const actions = BoardDef.fragment((h, threadId: ThreadId, card: Card) => {
  const button = (label: string, message: BoardMessage) =>
    h.button
      .key(label)
      .attr('type', 'button')
      .on('click', message)
      .children(label);

  const task = card.task;

  if (task === null) return [];

  if (Predicate.isTagged(task, 'Ready'))
    return [button('Claim', BoardMessage.ClickedClaim({ threadId }))];

  if (
    Predicate.isTagged(task, 'Claimed') &&
    Option.contains(h.props.actor, task.by)
  ) {
    return [
      button('Renew lease', BoardMessage.ClickedRenew({ threadId })),
      button('Complete', BoardMessage.ClickedComplete({ threadId })),
      button('Release', BoardMessage.ClickedRelease({ threadId })),
    ];
  }

  return [];
});

const threadView = BoardDef.fragment((h, model: Model, threadId: ThreadId) => {
  const card = Option.fromNullishOr(model.threads[threadId]);

  const head = h.div.class('thread-head').children(
    h.h2(
      Option.match(card, {
        onNone: () => threadId,
        onSome: (c) => c.title,
      }),
    ),
    // The thread's address: what a wiki page links to.
    h.a
      .attr('href', `?thread=${encodeURIComponent(threadId)}`)
      .children('Link'),
    h.button
      .attr('type', 'button')
      .on('click', BoardMessage.ClickedClose())
      .children('Close'),
  );

  if (Option.contains(model.missing, threadId))
    return h.aside
      .class('thread')
      .children(
        head,
        h.p
          .class('error')
          .attr('role', 'alert')
          .children(`No thread ${threadId} on this board.`),
      );

  return h.aside.class('thread').children(
    head,
    ...Option.match(card, {
      onNone: () => [
        h.p
          .class('muted')
          .children(
            Option.contains(model.locating, threadId)
              ? 'Opening…'
              : 'Starting…',
          ),
      ],
      onSome: (card) => [
        h.p
          .class('muted')
          .children(
            statusText(card.task),
            model.isTimelineLive ? ' · live' : ' · catching up',
          ),
        h.div.class('actions').children(...actions(h, threadId, card)),
      ],
    }),
    h.ol.class('timeline').children(
      ...Array.map(model.timeline, (line) =>
        h.li
          .key(globalThis.String(line.seq))
          .class('line', line.kind)
          .children(
            h.span.class('author').children(line.author),
            h.span.class('kind').children(line.kind),
            h.span.class('muted').children(time(line.at)),
            h.p(line.text),
          ),
      ),
    ),
    h.form
      .class('reply')
      .on('submit', BoardMessage.SubmittedReply())
      .children(
        h.input
          .value(model.reply)
          .attr('placeholder', 'Reply')
          .on('input', ({ value }) => BoardMessage.ChangedReply({ value })),
        h.button.attr('type', 'submit').children('Post'),
      ),
  );
});

const draftView = BoardDef.fragment((h, model: Model) =>
  h.form
    .class('draft')
    .on('submit', BoardMessage.SubmittedDraft())
    .children(
      h.input
        .value(model.draft.title)
        .attr('placeholder', 'Title')
        .on('input', ({ value }) => BoardMessage.ChangedTitle({ value })),
      h.input
        .value(model.draft.text)
        .attr('placeholder', 'What needs doing')
        .on('input', ({ value }) => BoardMessage.ChangedText({ value })),
      h.input
        .value(model.draft.labels)
        .attr('placeholder', 'kind=bug, pr=812')
        .on('input', ({ value }) => BoardMessage.ChangedLabels({ value })),
      h.label.children(
        h.input
          .attr('type', 'checkbox')
          .checked(model.draft.isTask)
          .on('input', ({ checked }) =>
            BoardMessage.ToggledTask({ isTask: checked }),
          ),
        'Task',
      ),
      h.button
        .attr('type', 'submit')
        .children(model.draft.isTask ? 'Create task' : 'Start thread'),
    ),
);

const signInView = BoardDef.fragment((h, model: Model) =>
  h.main.class('sign-in').children(
    h.h1('Board'),
    Option.match(h.props.thread, {
      onNone: () => null,
      onSome: (threadId) => h.p.children(`Sign in to open thread ${threadId}.`),
    }),
    h.form.on('submit', BoardMessage.SubmittedSignIn()).children(
      h.input
        .value(model.signIn.actor)
        .attr('placeholder', 'Your name')
        .on('input', ({ value }) => BoardMessage.ChangedName({ value })),
      h.input
        .attr('type', 'password')
        .value(model.signIn.token)
        .attr('placeholder', 'Board token')
        .on('input', ({ value }) => BoardMessage.ChangedToken({ value })),
      h.button
        .attr('type', 'submit')
        .disabled(model.signIn.isSending)
        .children('Sign in'),
    ),
    h.p.class('error').children(Option.getOrElse(model.signIn.error, () => '')),
    h.p
      .class('muted')
      .children(
        "The token is the stack's token output. Agents use the same board over /mcp.",
      ),
  ),
);

const isSignedIn = (props: BoardProps) => Option.isSome(props.actor);

/** The board, without the Layers its Commands need. */
export const BoardNoDeps = BoardDef.make({
  init: ($) => ({
    signIn: { token: '', actor: '', isSending: false, error: Option.none() },
    started: 0,
    channel: $.props.channel,
    channelDraft: $.props.channel,
    threads: {},
    boardState: 'Loading',
    selected: $.props.thread,
    locating: $.props.thread,
    missing: Option.none(),
    timeline: [],
    timelineCursor: Option.none(),
    isTimelineLive: false,
    reply: '',
    draft: emptyDraft,
    error: Option.none(),
  }),
  update: {
    ChangedToken: ($, { value }) =>
      $.evolve({ signIn: UiStruct.evolve({ token: value }) }),
    ChangedName: ($, { value }) =>
      $.evolve({ signIn: UiStruct.evolve({ actor: value }) }),
    SubmittedSignIn: ($) =>
      $.evolve({
        signIn: UiStruct.evolve({ isSending: true, error: Option.none() }),
      }).run(
        SubmitSignIn.make({
          token: $.model.signIn.token,
          actor: String.trim($.model.signIn.actor),
        }),
      ),
    FailedSignIn: ($, { reason }) =>
      $.evolve({
        signIn: UiStruct.evolve({
          isSending: false,
          error: Option.some(reason),
        }),
      }),
    ClickedSignOut: ($) => $.run(SubmitSignOut.make()),
    ChangedChannel: ($, { value }) => $.evolve({ channelDraft: value }),
    SubmittedChannel: ($) => {
      const channel = String.trim($.model.channelDraft);

      return channel.length === 0 || channel === $.model.channel
        ? $.model
        : $.evolve({
            channel: ChannelId.make(channel),
            threads: {},
            boardState: 'Loading',
            selected: Option.none(),
            locating: Option.none(),
            missing: Option.none(),
            timeline: [],
            timelineCursor: Option.none(),
            isTimelineLive: false,
          });
    },
    ChangedTitle: ($, { value }) =>
      $.evolve({ draft: UiStruct.evolve({ title: value }) }),
    ChangedText: ($, { value }) =>
      $.evolve({ draft: UiStruct.evolve({ text: value }) }),
    ChangedLabels: ($, { value }) =>
      $.evolve({ draft: UiStruct.evolve({ labels: value }) }),
    ToggledTask: ($, { isTask }) =>
      $.evolve({ draft: UiStruct.evolve({ isTask }) }),
    SubmittedDraft: ($) => {
      const { draft } = $.model;

      if (String.isEmpty(String.trim(draft.title))) return $.model;
      const threadId = ThreadId.make(`t-${$.props.session}-${$.model.started}`);

      const input = {
        threadId,
        channel: $.model.channel,
        title: String.trim(draft.title),
        text: String.trim(draft.text),
        labels: parseLabels(draft.labels),
      };

      const next = open(
        UiStruct.evolve($.model, {
          started: (started) => started + 1,
          draft: emptyDraft,
          error: Option.none(),
        }),
        threadId,
      );

      return $.set(next).run(
        draft.isTask
          ? sent(BoardUI.CreateTask.make({ input }))
          : sent(BoardUI.StartThread.make({ input })),
      );
    },
    ClickedThread: ($, { threadId }) =>
      isOpen($.model, threadId) ? $.model : open($.model, threadId),
    ClickedClose: ($) =>
      $.evolve({
        selected: Option.none(),
        locating: Option.none(),
        missing: Option.none(),
        timeline: [],
        timelineCursor: Option.none(),
        isTimelineLive: false,
      }),
    ChangedReply: ($, { value }) => $.evolve({ reply: value }),
    SubmittedReply: ($) => {
      const text = String.trim($.model.reply);

      if (Option.isNone($.model.selected) || text.length === 0) return $.model;
      const threadId = $.model.selected.value;

      return $.evolve({ reply: '', error: Option.none() }).run(
        sent(BoardUI.PostMessage.make({ input: { threadId, text } })),
      );
    },
    ClickedClaim: ($, { threadId }) =>
      $.evolve({ error: Option.none() }).run(
        sent(BoardUI.ClaimTask.make({ input: { threadId } })),
      ),
    ClickedRenew: ($, { threadId }) =>
      $.evolve({ error: Option.none() }).run(
        sent(BoardUI.RenewLease.make({ input: { threadId } })),
      ),
    ClickedComplete: ($, { threadId }) =>
      $.evolve({ error: Option.none() }).run(
        sent(BoardUI.CompleteTask.make({ input: { threadId } })),
      ),
    ClickedRelease: ($, { threadId }) =>
      $.evolve({ error: Option.none() }).run(
        sent(BoardUI.ReleaseTask.make({ input: { threadId } })),
      ),
    SucceededBoardCommand: ($) => $.evolve({ error: Option.none() }),
    FailedBoardCommand: ($, { reason }) =>
      $.evolve({ error: Option.some(reason) }),
    ReceivedBoard: ($, { threads }) =>
      $.evolve({ threads, boardState: 'Live' }),
    FailedBoard: ($, { reason }) =>
      $.evolve({ boardState: 'Failed', error: Option.some(reason) }),
    // A line from a thread that is no longer open is dropped.
    ReceivedLine: ($, { threadId, line }) =>
      isOpen($.model, threadId)
        ? $.evolve({
            timeline: (lines) => [...lines, line],
            timelineCursor: Option.some(line.seq),
          })
        : $.model,
    CaughtUpTimeline: ($) => $.evolve({ isTimelineLive: true }),
    // The addressed thread's channel: show that channel's board around it.
    LocatedThread: ($, { threadId, channel }) => {
      if (!Option.contains($.model.locating, threadId)) return $.model;

      return Option.match(channel, {
        onNone: () =>
          $.evolve({ locating: Option.none(), missing: Option.some(threadId) }),
        onSome: (found) =>
          found === $.model.channel
            ? $.evolve({ locating: Option.none() })
            : $.evolve({
                locating: Option.none(),
                channel: found,
                channelDraft: found,
                threads: {},
                boardState: 'Loading',
              }),
      });
    },
    FailedTimeline: ($, { reason }) => $.evolve({ error: Option.some(reason) }),
  },
  subscriptions: ({ model, props }) => [
    // The channel's backlog, pushed whenever any of its threads changes.
    isSignedIn(props) &&
      BoardUI.ChannelBoard.watch<BoardMessage>(model.channel, {
        onSnapshot: ({ state }) =>
          BoardMessage.ReceivedBoard({
            threads: Option.match(state, {
              onNone: () => ({}),
              onSome: (board) => board.threads,
            }),
          }),
        onFailure: (error) => BoardMessage.FailedBoard({ reason: error._tag }),
        onDefect: () => BoardMessage.FailedBoard({ reason: 'Read defect' }),
      }),
    // Where the addressed thread lives, or that it doesn't.
    isSignedIn(props) &&
      Option.isSome(model.locating) &&
      BoardUI.ThreadTimeline.watch<BoardMessage>(model.locating.value, {
        onSnapshot: ({ state }, threadId) =>
          BoardMessage.LocatedThread({
            threadId: ThreadId.make(threadId),
            channel: Option.flatMapNullishOr(state, ({ channel }) => channel),
          }),
        onFailure: (error) =>
          BoardMessage.FailedTimeline({ reason: error._tag }),
        onDefect: () => BoardMessage.FailedTimeline({ reason: 'Read defect' }),
      }),
    // The open thread's conversation, from where the Model has read to.
    isSignedIn(props) &&
      Option.isSome(model.selected) &&
      !Option.contains(model.missing, model.selected.value) &&
      BoardUI.ThreadTimeline.events<BoardMessage>(model.selected.value, {
        after: model.timelineCursor,
        onEntry: ({ event, envelope }) =>
          BoardMessage.ReceivedLine({
            threadId: ThreadId.make(envelope.id),
            line: {
              seq: envelope.seq,
              at: DateTime.toEpochMillis(envelope.at),
              kind: event.kind,
              author: event.author,
              text: event.text,
            },
          }),
        onCaughtUp: () => BoardMessage.CaughtUpTimeline(),
        onFailure: (error) =>
          BoardMessage.FailedTimeline({ reason: error._tag }),
        onDefect: () => BoardMessage.FailedTimeline({ reason: 'Read defect' }),
      }),
  ],
  head: ({ model, props }) => [
    Head.title(isSignedIn(props) ? `#${model.channel}` : 'Board: sign in'),
  ],
  view: (h, model) =>
    Option.match(h.props.actor, {
      onNone: () => signInView(h, model),
      onSome: (actor) =>
        h.main.class('app').children(
          h.header.children(
            h.form
              .class('channel')
              .on('submit', BoardMessage.SubmittedChannel())
              .children(
                h.span('#'),
                h.input
                  .value(model.channelDraft)
                  .on('input', ({ value }) =>
                    BoardMessage.ChangedChannel({ value }),
                  ),
              ),
            h.span
              .class('muted')
              .children(
                model.boardState === 'Live'
                  ? 'live'
                  : String.toLowerCase(model.boardState),
              ),
            h.span.class('who').children(actor),
            h.button
              .attr('type', 'button')
              .on('click', BoardMessage.ClickedSignOut())
              .children('Sign out'),
          ),
          draftView(h, model),
          h.p.class('error').children(Option.getOrElse(model.error, () => '')),
          h.div
            .class('layout')
            .children(
              boardView(h, model),
              Option.isSome(model.selected) &&
                threadView(h, model, model.selected.value),
            ),
        ),
    }),
});

/** The board with its Commands; the entry provides the BoardApi client and HTTP. */
export const Board = BoardNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(BoardUI.layer, SubmitSignInLive, SubmitSignOutLive),
  ),
);
