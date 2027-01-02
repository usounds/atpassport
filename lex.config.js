import { defineLexiconConfig } from '@atcute/lex-cli';

export default defineLexiconConfig({
  lexicons: ['lexicons/**/*.json'],
  generate: {
    outdir: 'packages/frontend/src/lexicons/',
  },
  formatter: { type: 'prettier', passes: 'auto' },
});
