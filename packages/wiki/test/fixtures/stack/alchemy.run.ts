// A host stack with a private wiki beside the board, whose thread
// references link into the board's app. Typechecked only, never deployed.
import * as Cloudflare from '@alchemy.run/cloudflare';
import * as DomainCloudflare from '@alchemy.run/domain/Cloudflare';
import * as Alchemy from 'alchemy';
import { Effect, Layer } from 'effect';
import { Board } from 'shoemaker-board/alchemy';
import { Wiki } from 'shoemaker-wiki/alchemy';

export default Alchemy.Stack(
  'wiki-host',
  {
    providers: Layer.mergeAll(
      Cloudflare.providers(),
      DomainCloudflare.providers(),
    ),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    const board = yield* Board();

    const wiki = yield* Wiki({
      root: import.meta.dirname,
      domain: 'wiki.example.com',
      boardAppUrl: board.appUrl,
    });

    const publicWiki = yield* Wiki({
      root: import.meta.dirname,
      visibility: 'public',
    });

    return {
      boardApp: board.appUrl,
      wiki: wiki.url,
      publicWiki: publicWiki.url,
    };
  }),
);
