// The words of a panel in Japanese. See "Words and locale" in the README.

export default {
  // The names of things.
  "Record": "レコード",
  "Records": "レコード",
  "True": "はい",
  "False": "いいえ",
  "Null": "なし",

  // Buttons.
  "Show": "表示",
  "Edit": "編集",
  "Delete": "削除",
  "New": "新規",
  "Refresh": "再読み込み",
  "Export": "エクスポート",
  "Filters": "フィルター",
  "Filters (on)": "フィルター（適用中）",
  "Scopes": "スコープ",
  "All": "すべて",
  "Help": "ヘルプ",
  "Trying again…": "再試行中…",
  "Automatic updates paused.": "自動更新を一時停止しました。",
  "Automatic updates on.": "自動更新を再開しました。",
  "The server does not answer.": "サーバーが応答しません。",
  "The server answers. Click to pause the automatic updates.":
    "サーバーは応答しています。クリックすると自動更新を一時停止します。",
  "The automatic updates are paused. Click to continue them.":
    "自動更新は一時停止中です。クリックすると再開します。",
  "The server does not answer. Click to try again now.":
    "サーバーが応答しません。クリックすると今すぐ再試行します。",
  "The connection for updates is lost. Click to try again now.":
    "更新用の接続が切れました。クリックすると今すぐ再試行します。",
  "The server does not answer, and the automatic updates are paused. Click to continue them.":
    "サーバーが応答しません。自動更新は一時停止中です。クリックすると再開します。",
  "More": "その他",
  "Actions": "操作",
  "Close": "閉じる",
  "Cancel": "キャンセル",
  "Save": "保存",
  "Create": "作成",
  "Update": "更新",
  "Clear": "クリア",
  "Dismiss": "閉じる",
  "Undo": "元に戻す",
  "Remove": "外す",
  "Try again": "再試行",
  "Previous": "前へ",
  "Next": "次へ",

  // Titles and names of controls.
  "New {record}": "新規{record}",
  "Show {record}": "{record}を表示",
  "Edit {record}": "{record}を編集",
  "Edit {field}": "{field}を編集",
  "Add {record}": "{record}を追加",
  "Remove {record}": "{record}を外す",
  "Undo: {record}": "元に戻す: {record}",
  "Select {record} {id}": "{record} {id} を選択",
  "Select row {number}": "{number} 行目を選択",
  "Select all records": "すべてのレコードを選択",
  "Selected records": "選択したレコード",
  "Search": "検索",
  "Search {field}": "{field}を検索",
  "Add filter": "フィルターを追加",
  "Remove filter {field}": "フィルター「{field}」を外す",
  "No such filter.": "該当するフィルターはありません。",
  "{field} from": "{field}（開始）",
  "{field} to": "{field}（終了）",
  "Columns": "列",
  "Move {field} up": "{field}を上へ",
  "Move {field} down": "{field}を下へ",
  "Reset": "リセット",
  "Any": "すべて",
  "page": "ページ",
  "Page {number}": "{number} ページ",
  "Go to page": "ページへ移動",
  "per page": "件／ページ",
  "Records per page": "1 ページあたりの件数",
  "Summary": "集計",
  "sum": "合計",
  "average": "平均",
  "min": "最小",
  "max": "最大",
  "count": "件数",

  // The editor of rich text.
  "Preview": "プレビュー",

  // The detail view of a record.
  "Details": "詳細",
  "Meta": "メタデータ",
  "Section": "セクション",
  "Empty": "空",

  // What the panel says of its state.
  "Loading": "読み込み中",
  "Loading…": "読み込み中…",
  "No records.": "レコードがありません。",
  "Nothing loaded.": "何も読み込まれていません。",
  "{shown} total": "全 {shown} 件",
  "{shown} of {count} total": "{count} 件中 {shown} 件",
  "{count} selected": "{count} 件を選択中",
  "+{count} more": "ほか {count} 件",
  "To be removed when you save.": "保存すると外されます。",
  "Reconnecting…": "再接続中…",
  "Connected again.": "再接続しました。",
  "Some of the selected records do not permit this.":
    "選択したレコードの一部では、この操作はできません。",

  // Questions and results.
  "Are you sure you want to delete this record?": "このレコードを削除してもよろしいですか？",
  "Are you sure you want to delete {count} records?":
    "{count} 件のレコードを削除してもよろしいですか？",
  "Deleted {count} records.": "{count} 件のレコードを削除しました。",
  "Deleted {done} of {count} records. {error}": "{count} 件中 {done} 件を削除しました。{error}",
  "Done for {done} of {count} records. {error}": "{count} 件中 {done} 件を処理しました。{error}",
  "The records changed, so nothing was done.": "レコードが変更されたため、操作を中止しました。",
  "The list changed during the export. Records can be missing from the file.":
    "エクスポート中に一覧が変更されました。ファイルに含まれていないレコードがある可能性があります。",
  "The list changed while it loaded. Records can be missing. Refresh to load it again.":
    "読み込み中に一覧が変更されました。表示されていないレコードがある可能性があります。再読み込みしてください。",
  "Too many records: only the first {count} are here.":
    "レコードが多すぎます。最初の {count} 件だけを表示しています。",

  // Problems.
  "Expected one record": "応答が 1 件のレコードではありません",
  "Expected one record, but got a list": "1 件のレコードではなく、一覧が返されました",
  "Expected a list of records": "応答がレコードの一覧ではありません",
  "The response is not a list and not a record.": "応答が一覧でもレコードでもありません。",
  "Request failed ({error})": "リクエストに失敗しました（{error}）",
  "Bad response (invalid JSON)": "不正な応答です（JSON が無効）",
  "must be a whole number": "整数で入力してください",
  "must be a number": "数値で入力してください",
  "must be a date and time": "日時で入力してください",
  "must be valid JSON": "有効な JSON で入力してください",
  "is too large": "値が大きすぎます",
}
