/**
 * Turns a Markdown reply into text that sounds right read aloud: no
 * asterisks or hashes, links read as their words, and code and tables
 * (which can't be read out usefully) replaced with a short mention.
 */
export function speakable(markdown: string) {
  return (
    markdown
      // Code blocks and tables are summarised, not read symbol by symbol.
      .replace(/```[\s\S]*?(```|$)/g, '\n(There is some code on screen.)\n')
      .replace(/(^\|.*\|[ \t]*$\n?)+/gm, '\n(There is a table on screen.)\n')
      // [words](url) reads as the words; bare links are just mentioned.
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/https?:\/\/\S+/g, 'a link')
      // Headings, quotes, list markers and horizontal rules.
      .replace(/^\s{0,3}#{1,6}\s+/gm, '')
      .replace(/^\s*>\s?/gm, '')
      .replace(/^\s*([-*+]|\d+[.)])\s+/gm, '')
      .replace(/^\s*([-*_]\s*){3,}$/gm, '')
      // Emphasis and inline code keep their words.
      .replace(/(\*\*|__)(.+?)\1/g, '$2')
      .replace(/(\*|_)(\S(?:.*?\S)?)\1/g, '$2')
      .replace(/`([^`]*)`/g, '$1')
      .replace(/~~(.+?)~~/g, '$1')
      // Each line ends as a sentence, so list items aren't run together.
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      // A line already ending a sentence, even inside a bracket or quote ("…screen.)"), keeps its own ending.
      .map((line) => (/[.!?:;।]["'”’)\]]*$/.test(line) ? line : `${line}.`))
      .join(' ')
  );
}

/**
 * Splits text into pieces no longer than `max`, at sentence ends where
 * possible, since Android's text to speech has a length limit per piece.
 */
export function speechChunks(text: string, max = 3900) {
  const chunks: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const window = rest.slice(0, max);
    const cut = Math.max(window.lastIndexOf('. '), window.lastIndexOf('? '), window.lastIndexOf('! '), window.lastIndexOf('। '));
    const at = cut > max / 2 ? cut + 1 : window.lastIndexOf(' ') > 0 ? window.lastIndexOf(' ') : max;
    chunks.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}
