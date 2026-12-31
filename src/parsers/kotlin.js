import kotlinGrammar from 'highlight.js/lib/languages/kotlin';

export const kotlinParser = {
  id: 'kotlin',
  name: 'Kotlin',
  aliases: ['kt', 'kts', 'kotlin'],
  grammar: kotlinGrammar,
};

export default kotlinParser;
