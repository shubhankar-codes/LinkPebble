export const $ = (q, root = document) => root.querySelector(q);
export const all = (q, root = document) => [...root.querySelectorAll(q)];
export const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const icon = (name) =>
  '<svg class="ico" aria-hidden="true"><use href="/icons.svg#' + name + '"/></svg>';
export const button = (name, label, attrs = '') =>
  '<button type="button" class="icon-btn" aria-label="' +
  esc(label) +
  '" title="' +
  esc(label) +
  '" ' +
  attrs +
  '>' +
  icon(name) +
  '</button>';
export const fmt = (n) => Number(n).toLocaleString();
export const modal = $('#modal');
export function dialog(title, html) {
  if ($('#toast', modal)) document.body.append($('#toast'));
  modal.innerHTML =
    '<div class="dialog-head"><h2 id="dialog-title">' +
    esc(title) +
    '</h2>' +
    button('x', 'Close', 'data-close') +
    '</div>' +
    html;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  ($('[autofocus]', modal) || $('[data-close]', modal)).focus();
}
let timer;
export function toast(message) {
  const el = $('#toast');
  (modal.open ? modal : document.body).append(el);
  el.textContent = message;
  el.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (el.hidden = true), 3500);
}
modal.addEventListener('close', () => {
  if (modal.open) return;
  const el = $('#toast', modal);
  if (el) document.body.append(el);
  modal.replaceChildren();
});
export const skeleton =
  '<div class="panel skeleton" role="status" aria-label="Loading"><i></i><i></i><i></i></div>';
export const empty = (glyph, title, hint, action = '') =>
  '<div class="panel empty"><span class="empty-icon">' +
  icon(glyph) +
  '</span><h3>' +
  esc(title) +
  '</h3><p>' +
  esc(hint) +
  '</p>' +
  action +
  '</div>';
export const retry = (msg) =>
  empty('circle-alert', 'Unable to load', msg, '<button data-retry>Try again</button>');
export function formTask(form, task) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.ariaBusy === 'true') return;
    const submit = $('[type=submit]', form),
      err = $('[role=alert]', form);
    err.textContent = '';
    form.ariaBusy = 'true';
    submit.disabled = true;
    try {
      await task(new FormData(form));
    } catch (error) {
      err.textContent = error.message;
      err.scrollIntoView({ block: 'nearest' });
    } finally {
      submit.disabled = false;
      form.ariaBusy = 'false';
    }
  });
}
