// The words of a panel in French. See "Words and locale" in the README.

/**
 * French has the singular for 0 and for 1.
 *
 * @param {number} count
 */
const records = (count) => (count < 2 ? `${count} enregistrement` : `${count} enregistrements`)

export default {
  // The names of things.
  "Record": "Enregistrement",
  "Records": "Enregistrements",
  "True": "Oui",
  "False": "Non",
  "Null": "Vide",

  // Buttons.
  "Show": "Afficher",
  "Edit": "Modifier",
  "Delete": "Supprimer",
  "New": "Nouveau",
  "Refresh": "Actualiser",
  "Export": "Exporter",
  "Filters": "Filtres",
  "Filters (on)": "Filtres (actifs)",
  "Scopes": "Périmètres",
  "All": "Tous",
  "Help": "Aide",
  "Trying again…": "Nouvel essai…",
  "Automatic updates paused.": "Mises à jour automatiques en pause.",
  "Automatic updates on.": "Mises à jour automatiques activées.",
  "The server does not answer.": "Le serveur ne répond pas.",
  "The server answers. Click to pause the automatic updates.":
    "Le serveur répond. Cliquez pour mettre en pause les mises à jour automatiques.",
  "The automatic updates are paused. Click to continue them.":
    "Les mises à jour automatiques sont en pause. Cliquez pour les reprendre.",
  "The server does not answer. Click to try again now.":
    "Le serveur ne répond pas. Cliquez pour réessayer maintenant.",
  "The connection for updates is lost. Click to try again now.":
    "La connexion pour les mises à jour est perdue. Cliquez pour réessayer maintenant.",
  "The server does not answer, and the automatic updates are paused. Click to continue them.":
    "Le serveur ne répond pas et les mises à jour automatiques sont en pause. Cliquez pour les reprendre.",
  "More": "Plus",
  "Actions": "Actions",
  "Close": "Fermer",
  "Cancel": "Annuler",
  "Save": "Enregistrer",
  "Create": "Créer",
  "Update": "Mettre à jour",
  "Clear": "Effacer",
  "Dismiss": "Fermer",
  "Undo": "Restaurer",
  "Remove": "Retirer",
  "Try again": "Réessayer",
  "Previous": "Précédent",
  "Next": "Suivant",

  // Titles and names of controls. A verb goes with a name of any gender.
  "New {record}": "Créer {record}",
  "Show {record}": "Afficher {record}",
  "Edit {record}": "Modifier {record}",
  "Edit {field}": "Modifier {field}",
  "Add {record}": "Ajouter {record}",
  "Remove {record}": "Retirer {record}",
  "Undo: {record}": "Restaurer : {record}",
  "Select {record} {id}": "Sélectionner {record} {id}",
  "Select row {number}": "Sélectionner la ligne {number}",
  "Select all records": "Sélectionner tous les enregistrements",
  "Selected records": "Enregistrements sélectionnés",
  "Search": "Rechercher",
  "Search {field}": "Rechercher {field}",
  "Add filter": "Ajouter un filtre",
  "Remove filter {field}": "Retirer le filtre {field}",
  "No such filter.": "Aucun filtre de ce nom.",
  "{field} from": "{field} à partir de",
  "{field} to": "{field} jusqu’à",
  "Columns": "Colonnes",
  "Move {field} up": "Monter {field}",
  "Move {field} down": "Descendre {field}",
  "Reset": "Réinitialiser",
  "Any": "Tous",
  "page": "Page",
  "Page {number}": "Page {number}",
  "Go to page": "Aller à la page",
  "per page": "par page",
  "Records per page": "Enregistrements par page",
  "Summary": "Récapitulatif",
  "sum": "somme",
  "average": "moyenne",
  "min": "min.",
  "max": "max.",
  "count": "nombre",

  // The editor of rich text.
  "Preview": "Aperçu",

  // The detail view of a record.
  "Details": "Détails",
  "Meta": "Métadonnées",
  "Section": "Section",
  "Empty": "Vide",

  // What the panel says of its state.
  "Loading": "Chargement",
  "Loading…": "Chargement…",
  "No records.": "Aucun enregistrement.",
  "Nothing loaded.": "Rien n’a été chargé.",
  "{shown} total": "{shown} au total",
  "{shown} of {count} total": "{shown} sur {count} au total",
  "{count} selected": (/** @type {{count: number}} */ { count }) =>
    count < 2 ? `${count} sélectionné` : `${count} sélectionnés`,
  "+{count} more": (/** @type {{count: number}} */ { count }) =>
    count < 2 ? `+${count} autre` : `+${count} autres`,
  "To be removed when you save.": "Sera retiré à l’enregistrement.",
  "Reconnecting…": "Reconnexion…",
  "Connected again.": "Connexion rétablie.",
  "Some of the selected records do not permit this.":
    "Certains des enregistrements sélectionnés ne le permettent pas.",

  // Questions and results.
  "Are you sure you want to delete this record?":
    "Voulez-vous vraiment supprimer cet enregistrement ?",
  "Are you sure you want to delete {count} records?": (/** @type {{count: number}} */ { count }) =>
    `Voulez-vous vraiment supprimer ${records(count)} ?`,
  "Deleted {count} records.": (/** @type {{count: number}} */ { count }) =>
    count < 2 ? `${count} enregistrement supprimé.` : `${count} enregistrements supprimés.`,
  "Deleted {done} of {count} records. {error}": (
    /** @type {{done: number, count: number, error: string}} */ { done, count, error },
  ) => `Suppression : ${done} sur ${count}. ${error}`,
  "Done for {done} of {count} records. {error}": (
    /** @type {{done: number, count: number, error: string}} */ { done, count, error },
  ) => `Traitement : ${done} sur ${records(count)}. ${error}`,
  "The records changed, so nothing was done.":
    "Les enregistrements ont changé : aucune action n’a été effectuée.",
  "The list changed during the export. Records can be missing from the file.":
    "La liste a changé pendant l’export. Des enregistrements peuvent manquer dans le fichier.",
  "The list changed while it loaded. Records can be missing. Refresh to load it again.":
    "La liste a changé pendant son chargement. Des enregistrements peuvent manquer. Actualisez pour la recharger.",
  "Too many records: only the first {count} are here.":
    "Trop d’enregistrements : seuls les {count} premiers sont affichés.",

  // Problems.
  "Expected one record": "Un enregistrement était attendu",
  "Expected one record, but got a list":
    "Un enregistrement était attendu, mais une liste a été reçue",
  "Expected a list of records": "Une liste d’enregistrements était attendue",
  "The response is not a list and not a record.":
    "La réponse n’est ni une liste ni un enregistrement.",
  "Request failed ({error})": "La requête a échoué ({error})",
  "Bad response (invalid JSON)": "Réponse incorrecte (JSON non valide)",
  "must be a whole number": "doit être un nombre entier",
  "must be a number": "doit être un nombre",
  "must be a date and time": "doit être une date et une heure",
  "must be valid JSON": "doit être du JSON valide",
  "is too large": "est trop grand",
}
