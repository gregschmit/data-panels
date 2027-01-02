// The words of a panel in Arabic. See "Words and locale" in the README. Arabic reads from right
// to left: set `dir="rtl"` on the page, or on an element around the panel.

const forms = new Intl.PluralRules("ar")

/**
 * A number of records, after a word such as "حذف". Arabic has a form for one, for two, for 3 to
 * 10, and for 11 to 99.
 *
 * @param {number} count
 */
function records(count) {
  return {
    zero: "0 سجلات",
    one: "سجل واحد",
    two: "سجلين",
    few: `${count} سجلات`,
    many: `${count} سجلًا`,
    other: `${count} سجل`,
  }[forms.select(count)]
}

export default {
  // The names of things.
  "Record": "سجل",
  "Records": "السجلات",
  "True": "نعم",
  "False": "لا",
  "Null": "فارغ",

  // Buttons.
  "Show": "عرض",
  "Edit": "تعديل",
  "Delete": "حذف",
  "New": "جديد",
  "Refresh": "إعادة تحميل",
  "Export": "تصدير",
  "Filters": "عوامل التصفية",
  "Filters (on)": "عوامل التصفية (مفعّلة)",
  "Scopes": "النطاقات",
  "All": "الكل",
  "Help": "مساعدة",
  "Trying again…": "جارٍ إعادة المحاولة…",
  "Automatic updates paused.": "تم إيقاف التحديث التلقائي مؤقتًا.",
  "Automatic updates on.": "التحديث التلقائي يعمل.",
  "The server does not answer.": "الخادم لا يستجيب.",
  "The server answers. Click to pause the automatic updates.":
    "الخادم يستجيب. انقر لإيقاف التحديث التلقائي مؤقتًا.",
  "The automatic updates are paused. Click to continue them.":
    "التحديث التلقائي متوقف مؤقتًا. انقر للاستئناف.",
  "The server does not answer. Click to try again now.":
    "الخادم لا يستجيب. انقر لإعادة المحاولة الآن.",
  "The connection for updates is lost. Click to try again now.":
    "انقطع اتصال التحديثات. انقر لإعادة المحاولة الآن.",
  "The server does not answer, and the automatic updates are paused. Click to continue them.":
    "الخادم لا يستجيب، والتحديث التلقائي متوقف مؤقتًا. انقر للاستئناف.",
  "More": "المزيد",
  "Actions": "إجراءات",
  "Close": "إغلاق",
  "Cancel": "إلغاء",
  "Save": "حفظ",
  "Create": "إنشاء",
  "Update": "تحديث",
  "Clear": "مسح",
  "Dismiss": "إغلاق",
  "Undo": "تراجع",
  "Remove": "إزالة",
  "Try again": "إعادة المحاولة",
  "Previous": "السابق",
  "Next": "التالي",

  // Titles and names of controls.
  "New {record}": "إنشاء {record}",
  "Show {record}": "عرض {record}",
  "Edit {record}": "تعديل {record}",
  "Edit {field}": "تعديل {field}",
  "Add {record}": "إضافة {record}",
  "Remove {record}": "إزالة {record}",
  "Undo: {record}": "تراجع: {record}",
  "Select {record} {id}": "تحديد {record} {id}",
  "Select row {number}": "تحديد الصف {number}",
  "Select all records": "تحديد كل السجلات",
  "Selected records": "السجلات المحددة",
  "Search": "بحث",
  "Search {field}": "بحث في {field}",
  "Add filter": "إضافة تصفية",
  "Remove filter {field}": "إزالة عامل التصفية {field}",
  "No such filter.": "لا توجد تصفية بهذا الاسم.",
  "{field} from": "{field} من",
  "{field} to": "{field} إلى",
  "Columns": "الأعمدة",
  "Move {field} up": "تحريك {field} لأعلى",
  "Move {field} down": "تحريك {field} لأسفل",
  "Reset": "إعادة الضبط",
  "Any": "الكل",
  "page": "الصفحة",
  "Page {number}": "الصفحة {number}",
  "Go to page": "الانتقال إلى الصفحة",
  "per page": "في الصفحة",
  "Records per page": "عدد السجلات في الصفحة",
  "Summary": "الملخص",
  "sum": "المجموع",
  "average": "المتوسط",
  "min": "الأدنى",
  "max": "الأعلى",
  "count": "العدد",

  // The editor of rich text.
  "Preview": "معاينة",

  // The detail view of a record.
  "Details": "التفاصيل",
  "Meta": "بيانات وصفية",
  "Section": "القسم",
  "Empty": "فارغ",

  // What the panel says of its state. A number after the words needs no form of the noun.
  "Loading": "جارٍ التحميل",
  "Loading…": "جارٍ التحميل…",
  "No records.": "لا توجد سجلات.",
  "Nothing loaded.": "لم يُحمَّل شيء.",
  "{shown} total": "الإجمالي: {shown}",
  "{shown} of {count} total": "{shown} من {count}",
  "{count} selected": "المحدد: {count}",
  "+{count} more": "+{count} أخرى",
  "To be removed when you save.": "سيُزال عند الحفظ.",
  "Reconnecting…": "جارٍ إعادة الاتصال…",
  "Connected again.": "عاد الاتصال.",
  "Some of the selected records do not permit this.": "بعض السجلات المحددة لا تسمح بذلك.",

  // Questions and results.
  "Are you sure you want to delete this record?": "هل أنت متأكد من حذف هذا السجل؟",
  "Are you sure you want to delete {count} records?": (/** @type {{count: number}} */ { count }) =>
    `هل أنت متأكد من حذف ${records(count)}؟`,
  "Deleted {count} records.": (/** @type {{count: number}} */ { count }) =>
    `تم حذف ${records(count)}.`,
  "Deleted {done} of {count} records. {error}": "تم حذف {done} من {count}. {error}",
  "Done for {done} of {count} records. {error}": "تم التنفيذ على {done} من {count}. {error}",
  "The records changed, so nothing was done.": "تغيّرت السجلات، لذا لم يُنفَّذ أي إجراء.",
  "The list changed during the export. Records can be missing from the file.":
    "تغيّرت القائمة أثناء التصدير. قد تكون بعض السجلات مفقودة في الملف.",
  "The list changed while it loaded. Records can be missing. Refresh to load it again.":
    "تغيّرت القائمة أثناء التحميل. قد تكون بعض السجلات مفقودة. أعد التحميل لعرضها من جديد.",
  "Too many records: only the first {count} are here.":
    "السجلات كثيرة جدًا: تُعرض هنا أول {count} منها فقط.",

  // Problems.
  "Expected one record": "كان المتوقع سجلًا واحدًا",
  "Expected one record, but got a list": "كان المتوقع سجلًا واحدًا، لكن وردت قائمة",
  "Expected a list of records": "كان المتوقع قائمة سجلات",
  "The response is not a list and not a record.": "الرد ليس قائمة وليس سجلًا.",
  "Request failed ({error})": "فشل الطلب ({error})",
  "Bad response (invalid JSON)": "رد غير صالح (JSON غير صالح)",
  "must be a whole number": "يجب أن يكون عددًا صحيحًا",
  "must be a number": "يجب أن يكون رقمًا",
  "must be a date and time": "يجب أن يكون تاريخًا ووقتًا",
  "must be valid JSON": "يجب أن يكون JSON صالحًا",
  "is too large": "كبير جدًا",
}
