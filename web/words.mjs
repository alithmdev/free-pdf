// Every word the app says. A new language is a copy of this file.
const s = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)
export default {
  add: 'Add files', undo: 'Undo', redo: 'Redo', save: 'Save PDF', other: 'More ways to save', choose: 'Choose files',
  pageOf: (n, all, name) => `Page ${n} of ${all}, from ${name}`, chosen: (n) => s(n, 'page') + ' chosen', all: (n) => s(n, 'page'),
  open: 'Write or sign', left: 'Turn left', right: 'Turn right', copy: 'Copy', remove: 'Remove', earlier: 'Move earlier', later: 'Move later', none: 'Choose none', every: 'Choose all',
  range: 'Choose pages, like 1-3, 5', rangeShort: 'Pages 1-3, 5', badRange: (n) => `Write page numbers from 1 to ${n}, like 1-3, 5`,
  reading: (name) => `Opening ${name}`, making: (n, all) => `Page ${n} of ${all}`, preparing: 'Getting your file ready', saved: (name, size) => `${name} is ready, ${size}`,
  locked: (name) => `${name} is locked in a way Free PDF can't open. Open it in your browser or PDF program, print it to a new PDF, and add that one.`,
  owner: (name) => `The owner of ${name} doesn't allow changes or printing, so it can't be added.`, skipped: (name) => `${name} was not added.`,
  limits: (name) => `The owner of ${name} set some limits. The PDF you save won't have them.`,
  hadPassword: (name) => `${name} had a password. The PDF you save won't have one.`,
  lock: { title: 'This file has a password', label: (name) => `Password for ${name}`, show: 'Show', hide: 'Hide', open: 'Open', skip: 'Skip this file', wrong: "That password doesn't open this file. Try again." },
  broken: (name) => `${name} can't be opened. It may be damaged or not a complete file.`, unknown: (name) => `${name} isn't a PDF or a photo.`, empty: (name) => `${name} is empty.`,
  extras: (name, x) => `The ${[x.marks && 'bookmarks', x.files && 'attached files'].filter(Boolean).join(' and ')} of ${name} won't be in the PDF you save. Its pages will.`,
  hidden: (n) => `The place and other hidden notes were taken out of ${s(n, 'photo')}.`, failed: 'The file could not be made. Your pages are still here. Try again without the page you added last.',
  menu: { title: 'Save', paper: 'Paper for photos', letter: 'US Letter', a4: 'A4', photo: 'Like the photo', numbers: 'Page numbers', noNumbers: 'None', small: 'Smaller file', smallHint: 'Photos inside get fewer dots. Text stays sharp.', one: 'One PDF with all pages', only: (n) => `Only the ${s(n, 'chosen page')}`, split: 'Each page as its own PDF', pictures: 'Pages as pictures (JPG)', close: 'Close' },
  write: { title: (n) => `Page ${n}`, text: 'Text', sign: 'Signature', date: 'Date', check: 'Check mark', done: 'Done', before: 'Page before', after: 'Page after', bigger: 'Bigger', smaller: 'Smaller', remove: 'Remove', hint: 'Choose what to add, then tap the page.', place: 'Now tap where it goes.', color: 'Color', black: 'Black ink', blue: 'Blue ink', red: 'Red ink', textLabel: 'Text on the page', move: 'Move. Arrow keys work too.' },
  sign: { title: 'Your signature', hint: 'Sign here with a finger, a pen or the mouse.', type: 'Or type your name', use: 'Use it', clear: 'Clear', cancel: 'Cancel' },
  numberOf: (n, all) => `${n} of ${all}`,
  file: { pages: 'pages', more: (n) => ` and ${n} more`, chosen: ', chosen pages', fresh: ', new' },
  leave: 'Pages', offline: 'Works without internet now',
}
