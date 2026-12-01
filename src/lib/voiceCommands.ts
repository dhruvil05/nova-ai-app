/**
 * Phrases that end a hands-free conversation (spec §9.1), in English,
 * Hindi and Gujarati, as typed or as the recogniser writes them in
 * Latin letters. Only the whole utterance counts, so "stop the music" is
 * a request for the AI, not a stop command.
 */
const STOP_PHRASES = [
  'stop',
  'stop it',
  'stop listening',
  'that is all',
  "that's all",
  'thats all',
  'thank you that is all',
  "thank you that's all",
  'bye',
  'goodbye',
  'bye nova',
  'bas',
  'bas karo',
  'ruko',
  'band karo',
  'बस',
  'बस करो',
  'रुको',
  'बंद करो',
  'બસ',
  'બસ કરો',
  'રોકો',
  'બંધ કરો',
];

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[.,!?।"'’]/g, (c) => (c === "'" || c === '’' ? "'" : ' '))
    .replace(/\s+/g, ' ')
    .trim();

const STOP = new Set(STOP_PHRASES.map(normalize));

/** True when the whole utterance means "stop the conversation". */
export function isStopCommand(text: string) {
  return STOP.has(normalize(text));
}
