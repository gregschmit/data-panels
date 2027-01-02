// The words of a panel in Portuguese, as Brazil writes it. See "Words and locale" in the README.

/** @param {number} count */
const records = (count) => (count === 1 ? "1 registro" : `${count} registros`)

export default {
  // The names of things.
  "Record": "Registro",
  "Records": "Registros",
  "True": "Sim",
  "False": "Não",
  "Null": "Vazio",

  // Buttons.
  "Show": "Ver",
  "Edit": "Editar",
  "Delete": "Excluir",
  "New": "Novo",
  "Refresh": "Recarregar",
  "Export": "Exportar",
  "Filters": "Filtros",
  "Filters (on)": "Filtros (ativos)",
  "Scopes": "Escopos",
  "All": "Todos",
  "Help": "Ajuda",
  "Trying again…": "Tentando novamente…",
  "Automatic updates paused.": "Atualização automática em pausa.",
  "Automatic updates on.": "Atualização automática ativada.",
  "The server does not answer.": "O servidor não responde.",
  "The server answers. Click to pause the automatic updates.":
    "O servidor responde. Clique para pausar a atualização automática.",
  "The automatic updates are paused. Click to continue them.":
    "A atualização automática está em pausa. Clique para retomá-la.",
  "The server does not answer. Click to try again now.":
    "O servidor não responde. Clique para tentar novamente agora.",
  "The connection for updates is lost. Click to try again now.":
    "A conexão para as atualizações foi perdida. Clique para tentar novamente agora.",
  "The server does not answer, and the automatic updates are paused. Click to continue them.":
    "O servidor não responde e a atualização automática está em pausa. Clique para retomá-la.",
  "More": "Mais",
  "Actions": "Ações",
  "Close": "Fechar",
  "Cancel": "Cancelar",
  "Save": "Salvar",
  "Create": "Criar",
  "Update": "Atualizar",
  "Clear": "Limpar",
  "Dismiss": "Dispensar",
  "Undo": "Desfazer",
  "Remove": "Remover",
  "Try again": "Tentar novamente",
  "Previous": "Anterior",
  "Next": "Próxima",

  // Titles and names of controls. A verb goes with a name of any gender.
  "New {record}": "Criar {record}",
  "Show {record}": "Ver {record}",
  "Edit {record}": "Editar {record}",
  "Edit {field}": "Editar {field}",
  "Add {record}": "Adicionar {record}",
  "Remove {record}": "Remover {record}",
  "Undo: {record}": "Desfazer: {record}",
  "Select {record} {id}": "Selecionar {record} {id}",
  "Select row {number}": "Selecionar a linha {number}",
  "Select all records": "Selecionar todos os registros",
  "Selected records": "Registros selecionados",
  "Search": "Buscar",
  "Search {field}": "Buscar {field}",
  "Add filter": "Adicionar filtro",
  "Remove filter {field}": "Remover o filtro {field}",
  "No such filter.": "Nenhum filtro encontrado.",
  "{field} from": "{field} de",
  "{field} to": "{field} até",
  "Columns": "Colunas",
  "Move {field} up": "Mover {field} para cima",
  "Move {field} down": "Mover {field} para baixo",
  "Reset": "Redefinir",
  "Any": "Qualquer",
  "page": "Página",
  "Page {number}": "Página {number}",
  "Go to page": "Ir para a página",
  "per page": "por página",
  "Records per page": "Registros por página",
  "Summary": "Resumo",
  "sum": "soma",
  "average": "média",
  "min": "mín.",
  "max": "máx.",
  "count": "contagem",

  // The editor of rich text.
  "Preview": "Pré-visualização",

  // The detail view of a record.
  "Details": "Detalhes",
  "Meta": "Metadados",
  "Section": "Seção",
  "Empty": "Vazio",

  // What the panel says of its state.
  "Loading": "Carregando",
  "Loading…": "Carregando…",
  "No records.": "Nenhum registro.",
  "Nothing loaded.": "Nada foi carregado.",
  "{shown} total": "{shown} no total",
  "{shown} of {count} total": "{shown} de {count} no total",
  "{count} selected": (/** @type {{count: number}} */ { count }) =>
    count === 1 ? "1 selecionado" : `${count} selecionados`,
  "+{count} more": "e mais {count}",
  "To be removed when you save.": "Será removido ao salvar.",
  "Reconnecting…": "Reconectando…",
  "Connected again.": "Conexão restabelecida.",
  "Some of the selected records do not permit this.":
    "Alguns dos registros selecionados não permitem isso.",

  // Questions and results.
  "Are you sure you want to delete this record?":
    "Tem certeza de que deseja excluir este registro?",
  "Are you sure you want to delete {count} records?": (/** @type {{count: number}} */ { count }) =>
    `Tem certeza de que deseja excluir ${records(count)}?`,
  "Deleted {count} records.": (/** @type {{count: number}} */ { count }) =>
    count === 1 ? "1 registro excluído." : `${count} registros excluídos.`,
  "Deleted {done} of {count} records. {error}": (
    /** @type {{done: number, count: number, error: string}} */ { done, count, error },
  ) => `Excluídos: ${done} de ${count}. ${error}`,
  "Done for {done} of {count} records. {error}": (
    /** @type {{done: number, count: number, error: string}} */ { done, count, error },
  ) => `Concluído para ${done} de ${records(count)}. ${error}`,
  "The records changed, so nothing was done.":
    "Os registros mudaram, portanto nenhuma ação foi executada.",
  "The list changed during the export. Records can be missing from the file.":
    "A lista mudou durante a exportação. Podem faltar registros no arquivo.",
  "The list changed while it loaded. Records can be missing. Refresh to load it again.":
    "A lista mudou durante o carregamento. Podem faltar registros. Recarregue para atualizar.",
  "Too many records: only the first {count} are here.":
    "Muitos registros: apenas os primeiros {count} são exibidos.",

  // Problems.
  "Expected one record": "Era esperado um registro",
  "Expected one record, but got a list": "Era esperado um registro, mas foi recebida uma lista",
  "Expected a list of records": "Era esperada uma lista de registros",
  "The response is not a list and not a record.": "A resposta não é uma lista nem um registro.",
  "Request failed ({error})": "A solicitação falhou ({error})",
  "Bad response (invalid JSON)": "Resposta inválida (JSON inválido)",
  "must be a whole number": "deve ser um número inteiro",
  "must be a number": "deve ser um número",
  "must be a date and time": "deve ser uma data e hora",
  "must be valid JSON": "deve ser um JSON válido",
  "is too large": "é grande demais",
}
