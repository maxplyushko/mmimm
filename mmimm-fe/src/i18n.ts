export type Locale = 'en' | 'ru'
export const LOCALES: [Locale, string][] = [
  ['en', 'English'],
  ['ru', 'Русский'],
]

const KEY = 'mmimm.locale'

const RU: Record<string, string> = {
  'My Money is My Money': 'Мои деньги — мои деньги',
  'Sign in to continue': 'Войдите, чтобы продолжить',
  'Sign in with Google': 'Войти через Google',
  'Continue as guest': 'Продолжить как гость',
  'Group name / invite code': 'Название группы / код приглашения',
  'Invite code:': 'Код приглашения:',
  Create: 'Создать',
  Join: 'Войти',
  'Category type': 'Тип категории',
  Expense: 'Расход',
  Visibility: 'Видимость',
  'Group balance': 'Баланс группы',
  'Counted in group balance': 'Учитывается в балансе группы',
  'Counted in own balance': 'Учитывается в личном балансе',
  'Only me': 'Только я',
  'Hidden from group': 'Скрыто от группы',
  'Visible to group': 'Видно группе',
  Income: 'Доход',
  Transfer: 'Перевод',
  'Sent to': 'Кому',
  'Received from': 'От',
  Recipient: 'Получатель',
  Icon: 'Иконка',
  Name: 'Название',
  Remove: 'Удалить',
  'Move up': 'Переместить вверх',
  'Move down': 'Переместить вниз',
  Save: 'Сохранить',
  Week: 'Неделя',
  Month: 'Месяц',
  Year: 'Год',
  Custom: 'Период',
  Mine: 'Мои',
  'Whose transactions': 'Чьи операции',
  'Previous period': 'Предыдущий период',
  'Next period': 'Следующий период',
  'Period length': 'Длина периода',
  From: 'С',
  To: 'По',
  'Shared group': 'Общая группа',
  'Default view': 'Вид по умолчанию',
  'Translation': 'Перевод',
  'Edit categories': 'Изменить категории',
  Back: 'Назад',
  'Unsaved changes': 'Есть несохранённые изменения',
  'Add category': 'Добавить категорию',
  Add: 'Добавить',
  'New category': 'Новая категория',
  'Category already exists': 'Такая категория уже есть',
  'Save changes': 'Сохранить изменения',
  'Remove category': 'Удалить категорию',
  'Discard changes?': 'Отменить изменения?',
  'Keep editing': 'Продолжить',
  Discard: 'Отменить',
  'Saved translations cannot be changed': 'Сохранённый перевод нельзя изменить',
  'Shared categories (everyone)': 'Общие категории (для всех)',
  Preferences: 'Настройки',
  Categories: 'Категории',
  Copy: 'Копировать',
  Copied: 'Скопировано',
  'Log out': 'Выйти',
  'Display name': 'Отображаемое имя',
  Language: 'Язык',
  Report: 'Отчёт',
  Transactions: 'Операции',
  Account: 'Аккаунт',
  Sections: 'Разделы',
  'Add transaction': 'Добавить операцию',
  'Loading…': 'Загрузка…',
  'Saving…': 'Сохранение…',
  Cancel: 'Отмена',
  'Edit transaction': 'Изменить операцию',
  'New transaction': 'Новая операция',
  Type: 'Тип',
  Amount: 'Сумма',
  Currency: 'Валюта',
  Category: 'Категория',
  'Show all': 'Показать все',
  'Show fewer': 'Свернуть',
  Date: 'Дата',
  Note: 'Заметка',
  Optional: 'Необязательно',
  'Delete this transaction?': 'Удалить эту операцию?',
  Keep: 'Оставить',
  Delete: 'Удалить',
  'Delete transaction': 'Удалить операцию',
  'Period summary': 'Итоги периода',
  'Current balance': 'Текущий баланс',
  'Adjust balance': 'Корректировка баланса',
  'New balance': 'Новый баланс',
  Spent: 'Потрачено',
  'No transactions in this period.': 'Нет операций за этот период.',
  'Tap + to record what you spent or earned.': 'Нажмите +, чтобы записать расход или доход.',
  'Added by': 'Добавил(а):',
  'Added by a group member': 'Добавлено участником группы',
  Edit: 'Изменить',
  Today: 'Сегодня',
  Yesterday: 'Вчера',
  Show: 'Показать',
  Spending: 'Расходы',
  'No spending in this period.': 'Нет расходов за этот период.',
  'No income in this period.': 'Нет доходов за этот период.',
  'Spending by category': 'Расходы по категориям',
  'Income by category': 'Доходы по категориям',
  Total: 'Итого',
  'By month': 'По месяцам',
  'By day': 'По дням',
  'Spending per month': 'Расходы по месяцам',
  'Spending per day': 'Расходы по дням',
  'Income per month': 'Доходы по месяцам',
  'Income per day': 'Доходы по дням',
  Close: 'Закрыть',
  Average: 'Среднее',
  Largest: 'Крупнейшая',
  Latest: 'Новые',
  Sort: 'Сортировка',
  Peak: 'Пик',
  you: 'вы',
  'Paid by': 'Платили',
  'Received by': 'Получали',
  'of all spending': 'всех расходов',
  'of all income': 'всех доходов',
}

const RU_PLURAL_NOTE = new Intl.PluralRules('ru')

let locale: Locale = (() => {
  const saved = localStorage.getItem(KEY)
  return saved === 'ru' || saved === 'en' ? saved : 'en'
})()
document.documentElement.lang = locale

export const getLocale = () => locale
export function setLocale(l: Locale) {
  locale = l
  localStorage.setItem(KEY, l)
  document.documentElement.lang = l
}

export const t = (s: string) => (locale === 'ru' ? RU[s] ?? s : s)

export function otherCurrencyNote(n: number) {
  if (locale === 'en') return `${n} transaction${n > 1 ? 's' : ''} in other currencies not counted.`
  const form = RU_PLURAL_NOTE.select(n)
  const noun = form === 'one' ? 'операция' : form === 'few' ? 'операции' : 'операций'
  return `${n} ${noun} в других валютах не учтено.`
}
