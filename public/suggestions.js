// Keep suggestions compatible with existing stored replies. A short, readable
// UTC line precedes the optional message; old replies remain plain text.
const PREFIX = 'Suggested alternative (UTC): ';
const ISO_MINUTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;
export const NOTE_LIMIT = 500;

function minute(value) {
  const date = new Date(value);
  if (!Number.isFinite(+date)) throw Error('Choose a valid date and time.');
  return date.toISOString().slice(0, 16) + 'Z';
}

export function validateSuggestion(start, end, now = Date.now()) {
  if (!start || !end) throw Error('Choose a start and end time.');
  const s = minute(start), e = minute(end);
  if (Date.parse(s) < now) throw Error('Choose a time in the future.');
  if (Date.parse(e) <= Date.parse(s)) throw Error('The end time must be after the start.');
  return {start:s, end:e};
}

export function unpackReply(note = '') {
  note = String(note || '');
  const [first, ...rest] = note.split('\n');
  if (first.startsWith(PREFIX)) {
    const [start, end, extra] = first.slice(PREFIX.length).split(' / ');
    if (!extra && ISO_MINUTE.test(start || '') && ISO_MINUTE.test(end || '') &&
        Number.isFinite(Date.parse(start)) && Date.parse(end) > Date.parse(start)) {
      return {suggestion:{start,end},note:rest.join('\n')};
    }
  }
  return {suggestion:null,note};
}

export function packReply(note, suggestion) {
  note = String(note || '').trim();
  const encoded = suggestion
    ? PREFIX + minute(suggestion.start) + ' / ' + minute(suggestion.end) + (note ? '\n' + note : '')
    : note;
  if (encoded.length > NOTE_LIMIT) throw Error('Please shorten your optional note to fit your suggested date.');
  return encoded;
}

export function noMatch(slots, votes) {
  return slots.length > 0 && slots.every(s => ['no','maybe'].includes(votes[s.id]));
}

export function sameSuggestion(a,b) {
  return a?.start === b?.start && a?.end === b?.end;
}
