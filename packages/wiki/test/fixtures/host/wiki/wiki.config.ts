import { Schema } from 'effect';
import { defineWiki, directive } from 'shoemaker-wiki';

// A host island: a chart of one training run.
export default defineWiki({
  directives: {
    Chart: directive(Schema.Struct({ run: Schema.String }), (h, { run }) =>
      h.figure
        .class('[--host-chart:1]')
        .attr('data-run', run)
        .children(h.figcaption(`Run ${run}`)),
    ),
  },
  bannedPhrases: [/\bper our chat\b/iu],
});
