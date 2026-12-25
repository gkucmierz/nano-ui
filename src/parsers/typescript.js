import typescriptGrammar from 'highlight.js/lib/languages/typescript';
import { patchUnicodeObjectKeys } from './javascript.js';

const unicodeTypescriptGrammar = (hljs) => patchUnicodeObjectKeys(typescriptGrammar(hljs));

export const typescriptParser = {
  id: 'typescript',
  name: 'TypeScript',
  aliases: ['ts', 'tsx'],
  grammar: unicodeTypescriptGrammar,
};

export default typescriptParser;
