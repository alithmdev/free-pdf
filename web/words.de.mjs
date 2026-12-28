// Every word the app says, in German.
const s = (n, one, many) => n + ' ' + (n === 1 ? one : many), seiten = (n) => s(n, 'Seite', 'Seiten')
export default {
  add: 'Dateien hinzufügen', undo: 'Rückgängig', redo: 'Wiederholen', save: 'PDF speichern', other: 'Weitere Arten zu speichern', choose: 'Dateien auswählen',
  pageOf: (n, all, name) => `Seite ${n} von ${all}, aus ${name}`, chosen: (n) => seiten(n) + ' ausgewählt', all: seiten,
  open: 'Text oder Unterschrift', left: 'Nach links drehen', right: 'Nach rechts drehen', copy: 'Kopieren', remove: 'Entfernen', earlier: 'Nach vorn', later: 'Nach hinten', none: 'Auswahl aufheben', every: 'Alle auswählen',
  range: 'Seiten auswählen, zum Beispiel 1-3, 5', rangeShort: 'Seiten 1-3, 5', badRange: (n) => `Gib Seitenzahlen von 1 bis ${n} ein, zum Beispiel 1-3, 5`,
  reading: (name) => `${name} wird geöffnet`, making: (n, all) => `Seite ${n} von ${all}`, preparing: 'Deine Datei wird vorbereitet', saved: (name, size) => `${name} ist fertig, ${size}`,
  locked: (name) => `${name} ist so geschützt, dass Free PDF die Datei nicht öffnen kann. Öffne sie im Browser oder in deinem PDF-Programm, drucke sie in ein neues PDF und füge dieses hinzu.`,
  owner: (name) => `Der Besitzer von ${name} erlaubt weder Änderungen noch Drucken. Die Datei kann deshalb nicht hinzugefügt werden.`, skipped: (name) => `${name} wurde nicht hinzugefügt.`,
  limits: (name) => `Der Besitzer von ${name} hat einige Einschränkungen festgelegt. Im gespeicherten PDF gibt es sie nicht mehr.`,
  hadPassword: (name) => `${name} hatte ein Passwort. Das gespeicherte PDF hat keins.`,
  lock: { title: 'Diese Datei hat ein Passwort', label: (name) => `Passwort für ${name}`, show: 'Anzeigen', hide: 'Verbergen', open: 'Öffnen', skip: 'Datei überspringen', wrong: 'Mit diesem Passwort lässt sich die Datei nicht öffnen. Versuch es noch einmal.' },
  broken: (name) => `${name} lässt sich nicht öffnen. Die Datei ist vielleicht beschädigt oder unvollständig.`, unknown: (name) => `${name} ist weder ein PDF noch ein Foto.`, empty: (name) => `${name} ist leer.`,
  extras: (name) => `Die Anhänge von ${name} kommen nicht mit ins gespeicherte PDF. Die Seiten schon.`,
  hidden: (n) => `Standort und andere versteckte Angaben wurden aus ${s(n, 'Foto', 'Fotos')} entfernt.`, failed: 'Die Datei konnte nicht erstellt werden. Deine Seiten sind noch da. Versuch es ohne die Seite, die du zuletzt hinzugefügt hast.',
  menu: { title: 'Speichern', paper: 'Papier für Fotos', letter: 'US Letter', a4: 'A4', photo: 'Wie das Foto', numbers: 'Seitenzahlen', noNumbers: 'Keine', small: 'Kleinere Datei', smallHint: 'Fotos bekommen weniger Bildpunkte. Text bleibt scharf.', one: 'Ein PDF mit allen Seiten', only: (n) => (n === 1 ? 'Nur die ausgewählte Seite' : `Nur die ${n} ausgewählten Seiten`), split: 'Jede Seite als eigenes PDF', pictures: 'Seiten als Bilder (JPG)', close: 'Schließen' },
  write: { title: (n) => `Seite ${n}`, text: 'Text', sign: 'Unterschrift', date: 'Datum', check: 'Häkchen', done: 'Fertig', before: 'Vorherige Seite', after: 'Nächste Seite', bigger: 'Größer', smaller: 'Kleiner', remove: 'Entfernen', hint: 'Wähle aus, was du hinzufügen willst, und tippe dann auf die Seite.', place: 'Tippe jetzt auf die Stelle.', color: 'Farbe', black: 'Schwarze Tinte', blue: 'Blaue Tinte', red: 'Rote Tinte', textLabel: 'Text auf der Seite', move: 'Verschieben. Das geht auch mit den Pfeiltasten.' },
  sign: { title: 'Deine Unterschrift', hint: 'Unterschreib hier mit dem Finger, einem Stift oder der Maus.', type: 'Oder gib deinen Namen ein', use: 'Übernehmen', clear: 'Löschen', cancel: 'Abbrechen' },
  numberOf: (n, all) => `${n} von ${all}`,
  file: { pages: 'Seiten', more: (n) => ` und ${n} weitere`, chosen: ', ausgewählte Seiten', fresh: ', neu' },
  leave: 'Seiten', offline: 'Funktioniert jetzt auch ohne Internet',
}
