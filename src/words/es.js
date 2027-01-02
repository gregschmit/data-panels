// The words of a panel in Spanish. See "Words and locale" in the README.

/** @param {number} count */
const records = (count) => (count === 1 ? "1 registro" : `${count} registros`)

export default {
  // The names of things.
  "Record": "Registro",
  "Records": "Registros",
  "True": "Sí",
  "False": "No",
  "Null": "Vacío",

  // Buttons.
  "Show": "Ver",
  "Edit": "Editar",
  "Delete": "Eliminar",
  "New": "Nuevo",
  "Refresh": "Recargar",
  "Export": "Exportar",
  "Filters": "Filtros",
  "Filters (on)": "Filtros (activos)",
  "Scopes": "Ámbitos",
  "All": "Todos",
  "Help": "Ayuda",
  "Trying again…": "Reintentando…",
  "Automatic updates paused.": "Actualización automática en pausa.",
  "Automatic updates on.": "Actualización automática activada.",
  "The server does not answer.": "El servidor no responde.",
  "The server answers. Click to pause the automatic updates.":
    "El servidor responde. Haga clic para pausar la actualización automática.",
  "The automatic updates are paused. Click to continue them.":
    "La actualización automática está en pausa. Haga clic para reanudarla.",
  "The server does not answer. Click to try again now.":
    "El servidor no responde. Haga clic para reintentar ahora.",
  "The connection for updates is lost. Click to try again now.":
    "Se perdió la conexión para las actualizaciones. Haga clic para reintentar ahora.",
  "The server does not answer, and the automatic updates are paused. Click to continue them.":
    "El servidor no responde y la actualización automática está en pausa. Haga clic para reanudarla.",
  "More": "Más",
  "Actions": "Acciones",
  "Close": "Cerrar",
  "Cancel": "Cancelar",
  "Save": "Guardar",
  "Create": "Crear",
  "Update": "Actualizar",
  "Clear": "Limpiar",
  "Dismiss": "Cerrar",
  "Undo": "Deshacer",
  "Remove": "Quitar",
  "Try again": "Reintentar",
  "Previous": "Anterior",
  "Next": "Siguiente",

  // Titles and names of controls. A verb goes with a name of any gender.
  "New {record}": "Crear {record}",
  "Show {record}": "Ver {record}",
  "Edit {record}": "Editar {record}",
  "Edit {field}": "Editar {field}",
  "Add {record}": "Añadir {record}",
  "Remove {record}": "Quitar {record}",
  "Undo: {record}": "Deshacer: {record}",
  "Select {record} {id}": "Seleccionar {record} {id}",
  "Select row {number}": "Seleccionar la fila {number}",
  "Select all records": "Seleccionar todos los registros",
  "Selected records": "Registros seleccionados",
  "Search": "Buscar",
  "Search {field}": "Buscar {field}",
  "Add filter": "Añadir filtro",
  "Remove filter {field}": "Quitar el filtro {field}",
  "No such filter.": "No se encontró ningún filtro.",
  "{field} from": "{field} desde",
  "{field} to": "{field} hasta",
  "Columns": "Columnas",
  "Move {field} up": "Subir {field}",
  "Move {field} down": "Bajar {field}",
  "Reset": "Restablecer",
  "Any": "Cualquiera",
  "page": "Página",
  "Page {number}": "Página {number}",
  "Go to page": "Ir a la página",
  "per page": "por página",
  "Records per page": "Registros por página",
  "Summary": "Resumen",
  "sum": "suma",
  "average": "promedio",
  "min": "mín.",
  "max": "máx.",
  "count": "recuento",

  // The editor of rich text.
  "Preview": "Vista previa",

  // The detail view of a record.
  "Details": "Detalles",
  "Meta": "Metadatos",
  "Section": "Sección",
  "Empty": "Vacío",

  // What the panel says of its state.
  "Loading": "Cargando",
  "Loading…": "Cargando…",
  "No records.": "No hay registros.",
  "Nothing loaded.": "No se ha cargado nada.",
  "{shown} total": "{shown} en total",
  "{shown} of {count} total": "{shown} de {count} en total",
  "{count} selected": (/** @type {{count: number}} */ { count }) =>
    count === 1 ? "1 seleccionado" : `${count} seleccionados`,
  "+{count} more": "+{count} más",
  "To be removed when you save.": "Se quitará al guardar.",
  "Reconnecting…": "Reconectando…",
  "Connected again.": "Conexión restablecida.",
  "Some of the selected records do not permit this.":
    "Algunos de los registros seleccionados no lo permiten.",

  // Questions and results.
  "Are you sure you want to delete this record?": "¿Seguro que quiere eliminar este registro?",
  "Are you sure you want to delete {count} records?": (/** @type {{count: number}} */ { count }) =>
    `¿Seguro que quiere eliminar ${records(count)}?`,
  "Deleted {count} records.": (/** @type {{count: number}} */ { count }) =>
    count === 1 ? "Se eliminó 1 registro." : `Se eliminaron ${count} registros.`,
  "Deleted {done} of {count} records. {error}": (
    /** @type {{done: number, count: number, error: string}} */ { done, count, error },
  ) => `Eliminados: ${done} de ${count}. ${error}`,
  "Done for {done} of {count} records. {error}": (
    /** @type {{done: number, count: number, error: string}} */ { done, count, error },
  ) => `Completado para ${done} de ${records(count)}. ${error}`,
  "The records changed, so nothing was done.":
    "Los registros cambiaron, por lo que no se realizó ninguna acción.",
  "The list changed during the export. Records can be missing from the file.":
    "La lista cambió durante la exportación. Pueden faltar registros en el archivo.",
  "The list changed while it loaded. Records can be missing. Refresh to load it again.":
    "La lista cambió mientras se cargaba. Pueden faltar registros. Recargue para cargarla de nuevo.",
  "Too many records: only the first {count} are here.":
    "Demasiados registros: solo se muestran los primeros {count}.",

  // Problems.
  "Expected one record": "Se esperaba un registro",
  "Expected one record, but got a list": "Se esperaba un registro, pero se recibió una lista",
  "Expected a list of records": "Se esperaba una lista de registros",
  "The response is not a list and not a record.": "La respuesta no es una lista ni un registro.",
  "Request failed ({error})": "La solicitud falló ({error})",
  "Bad response (invalid JSON)": "Respuesta incorrecta (JSON no válido)",
  "must be a whole number": "debe ser un número entero",
  "must be a number": "debe ser un número",
  "must be a date and time": "debe ser una fecha y hora",
  "must be valid JSON": "debe ser JSON válido",
  "is too large": "es demasiado grande",
}
