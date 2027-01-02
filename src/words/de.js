// The words of a panel in German. See "Words and locale" in the README.

const records = (count) => (count === 1 ? "1 Datensatz" : `${count} Datensätze`)
// After "von".
const ofRecords = (count) => (count === 1 ? "1 Datensatz" : `${count} Datensätzen`)

export default {
  // The names of things.
  "Record": "Datensatz",
  "Records": "Datensätze",
  "True": "Ja",
  "False": "Nein",
  "Null": "Leer",

  // Buttons.
  "Show": "Anzeigen",
  "Edit": "Bearbeiten",
  "Delete": "Löschen",
  "New": "Neu",
  "Refresh": "Neu laden",
  "Export": "Exportieren",
  "Filters": "Filter",
  "Filters (on)": "Filter (aktiv)",
  "Scopes": "Bereiche",
  "All": "Alle",
  "Help": "Hilfe",
  "Pause": "Anhalten",
  "Resume": "Fortsetzen",
  "More": "Mehr",
  "Actions": "Aktionen",
  "Close": "Schließen",
  "Cancel": "Abbrechen",
  "Save": "Speichern",
  "Create": "Anlegen",
  "Update": "Aktualisieren",
  "Clear": "Zurücksetzen",
  "Dismiss": "Schließen",
  "Undo": "Rückgängig",
  "Remove": "Entfernen",
  "Try again": "Erneut versuchen",
  "Previous": "Zurück",
  "Next": "Weiter",

  // Titles and names of controls.
  "New {record}": "{record} anlegen",
  "Show {record}": "{record} anzeigen",
  "Edit {record}": "{record} bearbeiten",
  "Edit {field}": "{field} bearbeiten",
  "Add {record}": "{record} hinzufügen",
  "Remove {record}": "{record} entfernen",
  "Undo: {record}": "Rückgängig: {record}",
  "Select {record} {id}": "{record} {id} auswählen",
  "Select row {number}": "Zeile {number} auswählen",
  "Select all records": "Alle Datensätze auswählen",
  "Selected records": "Ausgewählte Datensätze",
  "Search": "Suchen",
  "Search {field}": "{field} suchen",
  "Add filter": "Filter hinzufügen",
  "Remove filter {field}": "Filter {field} entfernen",
  "No such filter.": "Kein passender Filter.",
  "{field} from": "{field} von",
  "{field} to": "{field} bis",
  "Columns": "Spalten",
  "Move {field} up": "{field} nach oben",
  "Move {field} down": "{field} nach unten",
  "Reset": "Zurücksetzen",
  "Any": "Alle",
  "page": "Seite",
  "Page {number}": "Seite {number}",
  "Go to page": "Gehe zu Seite",
  "per page": "pro Seite",
  "Records per page": "Datensätze pro Seite",
  "Summary": "Zusammenfassung",
  "sum": "Summe",
  "average": "Durchschnitt",
  "min": "Min.",
  "max": "Max.",
  "count": "Anzahl",

  // The editor of rich text.
  "Formatting": "Formatierung",
  "Bold": "Fett",
  "Italic": "Kursiv",
  "Heading": "Überschrift",
  "Link": "Link",
  "Bulleted list": "Aufzählung",
  "Numbered list": "Nummerierte Liste",
  "Quote": "Zitat",
  "Code": "Code",
  "Preview": "Vorschau",
  "Visual": "Visuell",
  "Address of the link": "Adresse des Links",
  "This text has parts that the visual editor cannot keep. Change it as text.":
    "Dieser Text enthält Teile, die der visuelle Editor nicht beibehalten kann. Bearbeiten Sie ihn als Text.",

  // What the panel says of its state.
  "Loading": "Lädt",
  "Loading…": "Lädt…",
  "No records.": "Keine Datensätze.",
  "Nothing loaded.": "Nichts geladen.",
  "{shown} total": "{shown} insgesamt",
  "{shown} of {count} total": "{shown} von {count} insgesamt",
  "{count} selected": "{count} ausgewählt",
  "+{count} more": "+{count} mehr",
  "To be removed when you save.": "Wird beim Speichern entfernt.",
  "Reconnecting…": "Verbindung wird wiederhergestellt…",
  "Connected again.": "Wieder verbunden.",
  "Some of the selected records do not permit this.":
    "Einige der ausgewählten Datensätze erlauben das nicht.",

  // Questions and results.
  "Are you sure you want to delete this record?": "Möchten Sie diesen Datensatz wirklich löschen?",
  "Are you sure you want to delete {count} records?": ({ count }) =>
    `Möchten Sie ${records(count)} wirklich löschen?`,
  "Deleted {count} records.": ({ count }) => `${records(count)} gelöscht.`,
  "Deleted {done} of {count} records. {error}": ({ done, count, error }) =>
    `${done} von ${ofRecords(count)} gelöscht. ${error}`,
  "Done for {done} of {count} records. {error}": ({ done, count, error }) =>
    `Für ${done} von ${ofRecords(count)} erledigt. ${error}`,
  "The records changed, so nothing was done.":
    "Die Datensätze haben sich geändert; es wurde keine Aktion ausgeführt.",
  "The list changed during the export. Records can be missing from the file.":
    "Die Liste hat sich während des Exports geändert. In der Datei können Datensätze fehlen.",
  "The list changed while it loaded. Records can be missing. Refresh to load it again.":
    "Die Liste hat sich beim Laden geändert. Es können Datensätze fehlen. Laden Sie sie neu.",
  "Too many records: only the first {count} are here.":
    "Zu viele Datensätze: Es werden nur die ersten {count} angezeigt.",

  // Problems.
  "Expected one record": "Ein Datensatz wurde erwartet",
  "Expected one record, but got a list":
    "Ein Datensatz wurde erwartet, aber eine Liste wurde empfangen",
  "Expected a list of records": "Eine Liste von Datensätzen wurde erwartet",
  "The response is not a list and not a record.":
    "Die Antwort ist weder eine Liste noch ein Datensatz.",
  "Request failed ({error})": "Anfrage fehlgeschlagen ({error})",
  "Bad response (invalid JSON)": "Fehlerhafte Antwort (ungültiges JSON)",
  "must be a whole number": "muss eine ganze Zahl sein",
  "must be a number": "muss eine Zahl sein",
  "must be a date and time": "muss ein Datum mit Uhrzeit sein",
  "must be valid JSON": "muss gültiges JSON sein",
  "is too large": "ist zu groß",
}
