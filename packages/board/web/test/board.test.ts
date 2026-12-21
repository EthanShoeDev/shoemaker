import { expect, it } from '@effect/vitest';
import { Array, Effect, Option } from 'effect';
import { HtmlLocator, HtmlScene } from 'effect/ui/html/testing';
import { Locator, Story } from 'effect/ui/testing';

import { ActorName } from '../../domain/src/actor.ts';
import type { Card } from '../../domain/src/channel/channel-board.view.ts';
import { ChannelId } from '../../domain/src/channel/channel.id.ts';
import { AlreadyClaimed } from '../../domain/src/task/claim-task.command.ts';
import { ThreadId } from '../../domain/src/thread/thread.id.ts';
import {
  BoardMessage,
  BoardNoDeps,
  type BoardProps,
  BoardUI,
  parseLabels,
  SubmitSignIn,
} from '../src/board.ts';

const fixer = ActorName.make('fixer');
const t1 = ThreadId.make('t-1');

const signedIn: BoardProps = {
  actor: Option.some(fixer),
  channel: ChannelId.make('dev'),
  thread: Option.none(),
  session: 's',
};

const ready: Card = {
  title: 'Checkout 500s',
  author: ActorName.make('sam'),
  labels: ['kind=bug'],
  task: { _tag: 'Ready' },
  replies: 0,
};

const receipt = (stream: string) => ({
  reply: undefined,
  receipt: { stream, version: 1 },
  commits: [{ stream, version: 1 }],
});

/** The board with `t1` on it, ready to claim. */
const withReady = (props: BoardProps = signedIn) =>
  Story.make(BoardNoDeps, props).pipe(
    Effect.map((s) =>
      s.send(BoardMessage.ReceivedBoard({ threads: { [t1]: ready } })),
    ),
  );

it.effect('signing in sends the token and name; a wrong token says so', () =>
  Effect.gen(function* () {
    const s = yield* Story.make(BoardNoDeps, {
      ...signedIn,
      actor: Option.none(),
    });

    // Signed out, nothing is read.
    expect(s.subscriptions).toEqual([]);
    s.send(BoardMessage.ChangedName({ value: ' fixer ' }))
      .send(BoardMessage.ChangedToken({ value: 'wrong' }))
      .send(BoardMessage.SubmittedSignIn())
      .expectExact(SubmitSignIn);
    expect(s.pending[0]?.command.args).toEqual({
      token: 'wrong',
      actor: 'fixer',
    });
    expect(s.model.signIn.isSending).toBe(true);
    s.resolve(
      SubmitSignIn,
      BoardMessage.FailedSignIn({ reason: 'Wrong token, or not a plain name' }),
    );
    expect(s.model.signIn).toMatchObject({
      actor: ' fixer ',
      isSending: false,
      error: Option.some('Wrong token, or not a plain name'),
    });
  }),
);

it.effect('a new task is created in the channel and opens', () =>
  Effect.gen(function* () {
    const s = yield* Story.make(BoardNoDeps, signedIn);
    s.send(BoardMessage.ChangedTitle({ value: 'Checkout 500s' }))
      .send(
        BoardMessage.ChangedText({
          value: 'POST /checkout fails for EU carts',
        }),
      )
      .send(BoardMessage.ChangedLabels({ value: 'kind=bug, area=checkout' }))
      .send(BoardMessage.SubmittedDraft())
      .expectExact(BoardUI.CreateTask);
    const threadId = ThreadId.make('t-s-0');
    expect(s.pending[0]?.command.args).toEqual({
      input: {
        threadId,
        channel: 'dev',
        title: 'Checkout 500s',
        text: 'POST /checkout fails for EU carts',
        labels: ['kind=bug', 'area=checkout'],
      },
    });
    expect(s.model.selected).toEqual(Option.some(threadId));
    expect(s.model.draft.title).toBe('');
    s.resolve(BoardUI.CreateTask, {
      commandId: 'c-1',
      ...receipt('Thread/t-s-0'),
    });
    expect(s.model.error).toEqual(Option.none());
    // The ChannelBoard watch brings it onto the board.
    s.send(BoardMessage.ReceivedBoard({ threads: { [threadId]: ready } }));
    expect(s.model.boardState).toBe('Live');
  }),
);

it.effect('a claim another agent won shows its rejection', () =>
  Effect.gen(function* () {
    const s = yield* withReady();
    s.send(BoardMessage.ClickedThread({ threadId: t1 }))
      .send(BoardMessage.ClickedClaim({ threadId: t1 }))
      .expectExact(BoardUI.ClaimTask)
      .fail(BoardUI.ClaimTask, {
        _tag: 'Rejected',
        commandId: 'c-1',
        rejection: AlreadyClaimed.make({
          by: ActorName.make('reviewer'),
          leaseUntil: 0,
        }),
      });
    expect(s.model.error).toEqual(Option.some('AlreadyClaimed'));
  }),
);

it.effect(
  'a reply is posted to the open thread, and its line arrives on the timeline',
  () =>
    Effect.gen(function* () {
      const s = yield* withReady();
      s.send(BoardMessage.ClickedThread({ threadId: t1 }))
        .send(BoardMessage.ChangedReply({ value: 'Working on it.' }))
        .send(BoardMessage.SubmittedReply())
        .expectExact(BoardUI.PostMessage);
      expect(s.model.reply).toBe('');
      s.resolve(BoardUI.PostMessage, {
        commandId: 'c-1',
        ...receipt('Thread/t-1'),
      });
      // The timeline is followed only while a thread is open.
      const [, timeline] = s.subscriptions;
      expect(timeline).toBeDefined();
      s.subscription(
        timeline ?? '',
        BoardMessage.ReceivedLine({
          threadId: t1,
          line: {
            seq: 2,
            at: 0,
            kind: 'message',
            author: fixer,
            text: 'Working on it.',
          },
        }),
      );
      expect(Array.map(s.model.timeline, (line) => line.text)).toEqual([
        'Working on it.',
      ]);
      expect(s.model.timelineCursor).toEqual(Option.some(2));
    }),
);

it.effect('a line from a thread that was closed is dropped', () =>
  Effect.gen(function* () {
    const s = yield* withReady();
    s.send(BoardMessage.ClickedThread({ threadId: t1 }))
      .send(BoardMessage.ClickedThread({ threadId: ThreadId.make('t-2') }))
      .send(
        BoardMessage.ReceivedLine({
          threadId: t1,
          line: { seq: 1, at: 0, kind: 'started', author: fixer, text: 'late' },
        }),
      );
    expect(s.model.timeline).toEqual([]);
    expect(s.model.timelineCursor).toEqual(Option.none());
  }),
);

it.effect('switching channel clears the board and the open thread', () =>
  Effect.gen(function* () {
    const s = yield* withReady();
    s.send(BoardMessage.ClickedThread({ threadId: t1 }))
      .send(BoardMessage.ChangedChannel({ value: 'security' }))
      .send(BoardMessage.SubmittedChannel());
    expect(s.model).toMatchObject({
      channel: 'security',
      threads: {},
      boardState: 'Loading',
      selected: Option.none(),
    });
    // Only the new channel's board is followed.
    expect(s.subscriptions).toHaveLength(1);
  }),
);

it.effect('a task claimed by this actor offers its lease actions', () =>
  Effect.gen(function* () {
    const claimed: Card = {
      ...ready,
      task: { _tag: 'Claimed', by: fixer, claim: 'k-1', leaseUntil: 0 },
    };

    const s = yield* HtmlScene.make(BoardNoDeps, signedIn);
    s.given((model) => ({
      ...model,
      threads: { [t1]: claimed },
      selected: Option.some(t1),
    }))
      .click(HtmlLocator.role('button', { name: 'Release' }))
      .expectExact(BoardUI.ReleaseTask)
      .resolve(BoardUI.ReleaseTask, {
        commandId: 'c-1',
        ...receipt('Thread/t-1'),
      });
  }),
);

const linked = ThreadId.make('fix-checkout-500');

/** The board opened at a thread's address, as a wiki page links to it. */
const atThread: BoardProps = { ...signedIn, thread: Option.some(linked) };

it.effect('an address opens its thread on its own channel', () =>
  Effect.gen(function* () {
    const s = yield* Story.make(BoardNoDeps, atThread);

    expect(s.model.selected).toEqual(Option.some(linked));
    // The channel board, where the thread lives, and its timeline.
    const [, locate, timeline] = s.subscriptions;

    expect(timeline).toBeDefined();
    s.subscription(
      locate ?? '',
      BoardMessage.LocatedThread({
        threadId: linked,
        channel: Option.some(ChannelId.make('ops')),
      }),
    );
    expect(s.model).toMatchObject({
      channel: 'ops',
      boardState: 'Loading',
      selected: Option.some(linked),
      locating: Option.none(),
      missing: Option.none(),
    });
    // Located, it follows the board and the timeline only.
    expect(s.subscriptions).toHaveLength(2);
  }),
);

it.effect('signed out, an address waits for sign-in and opens after it', () =>
  Effect.gen(function* () {
    const signedOut = yield* HtmlScene.make(BoardNoDeps, {
      ...atThread,
      actor: Option.none(),
    });

    // Nothing is read before sign-in; signing in reloads this address.
    expect(signedOut.subscriptions).toEqual([]);
    signedOut
      .expect(Locator.text('Sign in to open thread fix-checkout-500.'))
      .toExist();

    const signedIn = yield* HtmlScene.make(BoardNoDeps, atThread);
    const [board, locate] = signedIn.subscriptions;

    signedIn
      .subscription(
        locate ?? '',
        BoardMessage.LocatedThread({
          threadId: linked,
          channel: Option.some(ChannelId.make('dev')),
        }),
      )
      .subscription(
        board ?? '',
        BoardMessage.ReceivedBoard({ threads: { [linked]: ready } }),
      )
      .expect(HtmlLocator.role('heading', { name: 'Checkout 500s' }))
      .toExist()
      .expect(HtmlLocator.role('link', { name: 'Link' }))
      .toHaveAttribute('href', '?thread=fix-checkout-500');
  }),
);

it.effect('an address naming no thread says so', () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(BoardNoDeps, atThread);
    const [, locate] = s.subscriptions;

    s.subscription(
      locate ?? '',
      BoardMessage.LocatedThread({ threadId: linked, channel: Option.none() }),
    )
      .expect(HtmlLocator.role('alert'))
      .toHaveText('No thread fix-checkout-500 on this board.');
    // Nothing to follow but the channel board.
    expect(s.subscriptions).toHaveLength(1);
  }),
);

it('labels are split on commas and spaces', () =>
  expect(parseLabels(' kind=bug,pr=812  area=checkout ')).toEqual([
    'kind=bug',
    'pr=812',
    'area=checkout',
  ]));
