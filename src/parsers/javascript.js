import javascriptGrammar from 'highlight.js/lib/languages/javascript';

/**
 * Matches ECMAScript unquoted Unicode IdentifierName object property keys
 * (e.g. `bitcoinów:`, `łódź:`, `giteą:`, `α:`) while rejecting leading digits (`1abc:`)
 * and spaces/special punctuation. Uses explicit Unicode Latin/Greek/Cyrillic ranges
 * compatible with highlight.js's non-`/u` master regex compiler.
 */
const UNICODE_IDENT_START = '[A-Za-z$_\\u00C0-\\u024F\\u0370-\\u03FF\\u0400-\\u04FF\\u1E00-\\u1EFF]';
const UNICODE_IDENT_CONTINUE = '[0-9A-Za-z$_\\u00C0-\\u024F\\u0370-\\u03FF\\u0400-\\u04FF\\u1E00-\\u1EFF]';
const UNICODE_ATTR_RE = new RegExp(`${UNICODE_IDENT_START}${UNICODE_IDENT_CONTINUE}*(?=\\s*:)`);

export function patchUnicodeObjectKeys(langDef) {
  if (!langDef || !Array.isArray(langDef.contains)) return langDef;
  const idx = langDef.contains.findIndex(
    (mode) => mode && mode.scope === 'attr' && mode.match
  );
  if (idx !== -1) {
    langDef.contains[idx] = {
      ...langDef.contains[idx],
      match: UNICODE_ATTR_RE,
    };
  }
  return langDef;
}

const unicodeJavascriptGrammar = (hljs) => patchUnicodeObjectKeys(javascriptGrammar(hljs));

export const javascriptParser = {
  id: 'javascript',
  name: 'JavaScript',
  aliases: ['js', 'jsx', 'mjs', 'cjs'],
  grammar: unicodeJavascriptGrammar,
};

export default javascriptParser;
