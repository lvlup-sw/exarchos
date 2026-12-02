/** The component kit of the console. Each function returns the HTML of one part. */

/** The characters that HTML text must not hold, with their entities. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with each HTML special character as an entity. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns the attributes of a tag as text. A value of `true` gives a bare attribute. A value of `false`, `null` or `undefined` gives none. */
function attributes(attrs) {
  return Object.entries(attrs)
    .filter(([, value]) => value !== false && value !== null && value !== undefined)
    .map(([name, value]) => (value === true ? ` ${name}` : ` ${name}="${escapeHtml(value)}"`))
    .join('');
}

/** Returns a table. A column is `{ key, label }`, and its label is HTML. `rows` holds the HTML of each body row. */
export function dataTable({ id, columns, rows, attrs = {} }) {
  const head = columns.map((column) => `<th class="kit-table__head" scope="col" data-col="${escapeHtml(column.key)}">${column.label}</th>`).join('');
  return `<table class="kit-table" data-kit="table"${attributes({ id, ...attrs })}><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

/** Returns one body row. `cells` holds the HTML of each cell in column order. A selected row has `aria-selected="true"`. */
export function tableRow({ cells, selected = false, attrs = {} }) {
  const body = cells.map((cell) => `<td class="kit-table__cell">${cell}</td>`).join('');
  return `<tr class="kit-table__row" data-kit="row"${attributes({ 'aria-selected': selected ? 'true' : false, ...attrs })}>${body}</tr>`;
}

/** Returns one badge. The tone is `neutral`, `highlight`, `success`, `warning` or `danger`. */
export function badge({ label, tone = 'neutral' }) {
  return `<span class="kit-badge" data-kit="badge" data-tone="${escapeHtml(tone)}">${escapeHtml(label)}</span>`;
}

/** Returns one button. The kind is `primary`, `secondary` or `danger`. */
export function button({ label, kind = 'secondary', type = 'button', name, value, disabled = false, attrs = {} }) {
  return `<button class="kit-button" data-kit="button" data-kind="${escapeHtml(kind)}"${attributes({ type, name, value, disabled, ...attrs })}>${escapeHtml(label)}</button>`;
}

/** Returns one checkbox with no visible text. The label is its accessible name. */
export function checkbox({ name, value, label, checked = false, disabled = false }) {
  return `<span class="kit-check" data-kit="checkbox"><input class="kit-check__box" type="checkbox"${attributes({ name, value, 'aria-label': label, checked, disabled })}></span>`;
}

/** Returns the error text of a field, or an empty text for a field with no error. */
function errorOf(id, error) {
  return error === '' ? '' : `<p class="kit-field__error" id="${escapeHtml(id)}-error" role="alert">${escapeHtml(error)}</p>`;
}

/** Returns the opening tag and the label of a field. A field with an error has `data-invalid="true"`. */
function openField(id, name, label, error) {
  const start = `<div class="kit-field" data-kit="field"${attributes({ 'data-field': name, 'data-invalid': error === '' ? false : 'true' })}>`;
  return `${start}<label class="kit-field__label" for="${escapeHtml(id)}">${escapeHtml(label)}</label>`;
}

/** Returns the attributes that each control of a field has. A control with an error has `aria-invalid="true"`. */
function controlAttributes(id, name, error, attrs) {
  return attributes({ id, name, 'aria-invalid': error === '' ? false : 'true', ...attrs });
}

/** Returns one text field: a label, an input and the error text. */
export function textField({ id, name, label, value = '', type = 'text', error = '', attrs = {} }) {
  const control = `<input class="kit-field__control" type="${escapeHtml(type)}" value="${escapeHtml(value)}"${controlAttributes(id, name, error, attrs)}>`;
  return `${openField(id, name, label, error)}${control}${errorOf(id, error)}</div>`;
}

/** Returns one multi-line field: a label, a textarea and the error text. */
export function textArea({ id, name, label, value = '', rows = 3, error = '', attrs = {} }) {
  const control = `<textarea class="kit-field__control" rows="${escapeHtml(rows)}"${controlAttributes(id, name, error, attrs)}>${escapeHtml(value)}</textarea>`;
  return `${openField(id, name, label, error)}${control}${errorOf(id, error)}</div>`;
}

/** Returns one choice field: a label and a select element. An option is `{ value, label }`. */
export function selectField({ id, name, label, options, value = '', error = '', attrs = {} }) {
  const items = options.map((option) => `<option value="${escapeHtml(option.value)}"${option.value === value ? ' selected' : ''}>${escapeHtml(option.label)}</option>`);
  const control = `<select class="kit-field__control"${controlAttributes(id, name, error, attrs)}>${items.join('')}</select>`;
  return `${openField(id, name, label, error)}${control}${errorOf(id, error)}</div>`;
}

/** Returns one dialog. `body` and `footer` are HTML. The title names the dialog for a screen reader. */
export function dialog({ id, title, body, footer = '' }) {
  const heading = `<h2 class="kit-dialog__title" id="${escapeHtml(id)}-title">${escapeHtml(title)}</h2>`;
  const parts = `<div class="kit-dialog__body" data-part="body">${body}</div><div class="kit-dialog__footer" data-part="footer">${footer}</div>`;
  return `<div class="kit-dialog" data-kit="dialog" role="dialog" aria-modal="true" id="${escapeHtml(id)}" aria-labelledby="${escapeHtml(id)}-title">${heading}${parts}</div>`;
}

/** Returns one empty state: a heading, a text and an action. `action` is HTML. */
export function emptyState({ title, body = '', action = '' }) {
  const text = body === '' ? '' : `<p class="kit-empty__body">${escapeHtml(body)}</p>`;
  return `<div class="kit-empty" data-kit="empty"><h2 class="kit-empty__title">${escapeHtml(title)}</h2>${text}${action}</div>`;
}

/** Returns one banner. The tone `error` gives an alert, and each other tone gives a status. `action` is HTML. */
export function banner({ text, tone = 'info', action = '' }) {
  const role = tone === 'error' ? 'alert' : 'status';
  return `<div class="kit-banner" data-kit="banner" data-tone="${escapeHtml(tone)}" role="${role}"><p class="kit-banner__text">${escapeHtml(text)}</p>${action}</div>`;
}
