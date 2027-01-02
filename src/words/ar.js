// The words of a panel in Arabic. See "Words and locale" in the README. Arabic reads from right
// to left: set `dir="rtl"` on the page, or on an element around the panel.

const forms = new Intl.PluralRules("ar")

// A number of records, after a word such as "حذف". Arabic has a form for one, for two, for 3 to
// 10, and for 11 to 99.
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
  record: "سجل",
  records: "السجلات",
  true: "نعم",
  false: "لا",
  null: "فارغ",

  // Buttons.
  show: "عرض",
  edit: "تعديل",
  delete: "حذف",
  new: "جديد",
  refresh: "إعادة تحميل",
  export: "تصدير",
  filter: "عوامل التصفية",
  filterOn: "عوامل التصفية (مفعّلة)",
  help: "مساعدة",
  pause: "إيقاف مؤقت",
  resume: "استئناف",
  more: "المزيد",
  actions: "إجراءات",
  close: "إغلاق",
  cancel: "إلغاء",
  save: "حفظ",
  create: "إنشاء",
  update: "تحديث",
  clear: "مسح",
  dismiss: "إغلاق",
  undo: "تراجع",
  remove: "إزالة",
  tryAgain: "إعادة المحاولة",
  previous: "السابق",
  next: "التالي",

  // Titles and names of controls.
  newRecord: "إنشاء {record}",
  showRecord: "عرض {record}",
  editRecord: "تعديل {record}",
  editField: "تعديل {field}",
  addRecord: "إضافة {record}",
  removeRecord: "إزالة {record}",
  selectRecord: "تحديد {record} {id}",
  selectRow: "تحديد الصف {number}",
  selectAll: "تحديد كل السجلات",
  selectedRecords: "السجلات المحددة",
  search: "بحث",
  searchField: "بحث في {field}",
  addFilter: "إضافة تصفية",
  removeFilter: "إزالة عامل التصفية {field}",
  noFilter: "لا توجد تصفية بهذا الاسم.",
  rangeFrom: "{field} من",
  rangeTo: "{field} إلى",
  filters: "عوامل التصفية",
  columns: "الأعمدة",
  moveUp: "تحريك {field} لأعلى",
  moveDown: "تحريك {field} لأسفل",
  resetColumns: "إعادة الضبط",
  any: "الكل",
  page: "الصفحة",
  pageNumber: "الصفحة {number}",
  goToPage: "الانتقال إلى الصفحة",
  perPage: "في الصفحة",
  recordsPerPage: "عدد السجلات في الصفحة",

  // What the panel says of its state. A number after the words needs no form of the noun.
  loading: "جارٍ التحميل",
  loadingList: "جارٍ التحميل…",
  noRecords: "لا توجد سجلات.",
  nothingLoaded: "لم يُحمَّل شيء.",
  count: "الإجمالي: {shown}",
  countOf: "{shown} من {count}",
  selected: "المحدد: {count}",
  andMore: "+{count} أخرى",
  toBeRemoved: "سيُزال عند الحفظ.",
  reconnecting: "جارٍ إعادة الاتصال…",
  connectedAgain: "عاد الاتصال.",
  notPermitted: "بعض السجلات المحددة لا تسمح بذلك.",

  // Questions and results.
  deleteQuestion: "هل أنت متأكد من حذف هذا السجل؟",
  deleteManyQuestion: ({ count }) => `هل أنت متأكد من حذف ${records(count)}؟`,
  deleted: ({ count }) => `تم حذف ${records(count)}.`,
  deletedSome: "تم حذف {done} من {count}. {error}",
  doneSome: "تم التنفيذ على {done} من {count}. {error}",
  recordsChanged: "تغيّرت السجلات، لذا لم يُنفَّذ أي إجراء.",
  listChanged: "تغيّرت القائمة أثناء التصدير. قد تكون بعض السجلات مفقودة في الملف.",
  listMoved: "تغيّرت القائمة أثناء التحميل. قد تكون بعض السجلات مفقودة. أعد التحميل لعرضها من جديد.",
  tooMany: "السجلات كثيرة جدًا: تُعرض هنا أول {count} منها فقط.",

  // Problems.
  expectedRecord: "كان المتوقع سجلًا واحدًا",
  expectedOne: "كان المتوقع سجلًا واحدًا، لكن وردت قائمة",
  expectedList: "كان المتوقع قائمة سجلات",
  invalidPayload: "الرد ليس قائمة وليس سجلًا.",
  requestFailed: "فشل الطلب ({error})",
  badResponse: "رد غير صالح (JSON غير صالح)",
  mustBeWhole: "يجب أن يكون عددًا صحيحًا",
  mustBeNumber: "يجب أن يكون رقمًا",
  mustBeDateTime: "يجب أن يكون تاريخًا ووقتًا",
  mustBeJSON: "يجب أن يكون JSON صالحًا",
  tooLarge: "كبير جدًا",
}
