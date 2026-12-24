import { $, all, esc, button, icon, modal, dialog, formTask, skeleton, retry, toast } from './ui.js';

function field(title, name, value = '', attrs = '') {
  return `<label>${title}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
}
const slugAttrs =
  'minlength="3" maxlength="30" pattern="[a-zA-Z0-9\\-]{3,30}" title="3–30 letters, numbers or hyphens"';
const save = (title) =>
  `<p role="alert"></p><div class="form-end"><button type="button" data-close>Cancel</button><button class="primary" type="submit">${title}</button></div>`;
const urlAttrs = 'type="url" required placeholder="https://…"';
function localDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}
function addRow(parent, content, label, focus) {
  const el = document.createElement('div');
  el.className = 'editor-row';
  el.innerHTML = content + button('x', 'Remove ' + label);
  parent.append(el);
  $('button', el).onclick = () => {
    el.remove();
    parent.nextElementSibling.focus();
  };
  if (focus) $('input,select', el).focus();
  return el;
}
function ruleRow(data, focus) {
  const current = data || { type: 'device' };
  const el = addRow(
    $('#rules'),
    `<label>Rule<select><option value="device">Device</option><option value="country">Country</option></select></label><label>Match<span></span></label>${field('Destination', 'destination', current.destination, urlAttrs)}`,
    'rule',
    focus,
  );
  const type = $('select', el);
  type.value = current.type;
  type.onchange = () => {
    $('span', el).innerHTML =
      type.value === 'country'
        ? '<input aria-label="Country code" required placeholder="IN" maxlength="2" pattern="[a-zA-Z]{2}">'
        : '<select aria-label="Device"><option value="mobile">Mobile</option><option value="desktop">Desktop</option><option value="tablet">Tablet</option></select>';
  };
  type.onchange();
  if (data) $('span > *', el).value = data.match;
}
export function linkEditor(link, saveLink) {
  const l = link || {};
  dialog(
    link ? 'Edit /' + link.slug : 'Customize link',
    `<form class="stack">
 ${field('Destination URL', 'url', link ? l.long_url : $('#url').value, urlAttrs + ' autofocus')}
 ${link ? '' : field('Custom slug', 'custom_slug', '', slugAttrs + ' placeholder="Leave blank to generate one"')}
 <div class="pair">${field('Expires at · local time', 'expires_at', localDate(l.expires_at), 'type="datetime-local" step="1"')}${field('Click limit', 'max_clicks', l.max_clicks, 'type="number" min="1" max="2147483647" placeholder="Unlimited"')}</div>
 ${field(l.protected ? 'Change password' : 'Password protection', 'password', '', 'type="password" autocomplete="new-password" minlength="6" maxlength="72" placeholder="' + (l.protected ? 'Leave blank to keep' : 'Optional · 6 or more characters') + '"')}
 ${l.protected ? '<label class="check"><input type="checkbox" name="remove">Remove password protection</label>' : ''}
 <details><summary>Redirect rules</summary><p>The first matching rule wins. Use two-letter country codes.</p>
 <div id="rules"></div><button type="button" id="add-rule">${icon('plus')} Add rule</button></details>
 <details><summary>Social preview</summary><div class="stack">
 ${field('Title', 'og_title', l.og_title, 'maxlength="100"')}
 ${field('Description', 'og_description', l.og_description, 'maxlength="200"')}
 ${field('Image URL', 'og_image', l.og_image, 'type="url" placeholder="https://…"')}</div></details>
 ${save(link ? 'Save changes' : 'Shorten link')}</form>`,
  );
  const form = $('form', modal);
  if (l.protected)
    form.elements.remove.onchange = (e) => {
      form.elements.password.disabled = e.target.checked;
    };
  for (const r of l.rules || []) ruleRow(r, false);
  $('#add-rule').onclick = () => {
    if ($('#rules').childElementCount >= 20) return toast('Use up to 20 rules');
    ruleRow(null, true);
  };
  form.addEventListener(
    'invalid',
    (e) => {
      const section = e.target.closest('details');
      if (section) section.open = true;
    },
    true,
  );
  formTask(form, async (values) => {
    const data = Object.fromEntries(values);
    delete data.destination;
    data.rules = all('#rules .editor-row').map((row) => {
      const type = $('select', row).value,
        match = $('span > *', row).value;
      return {
        type,
        match: type === 'country' ? match.toUpperCase() : match,
        destination: $('[name=destination]', row).value,
      };
    });
    if (data.remove) data.password = '';
    else if (!data.password) delete data.password;
    delete data.remove;
    data.expires_at = data.expires_at ? new Date(data.expires_at).toISOString() : null;
    data.max_clicks = data.max_clicks ? Number(data.max_clicks) : null;
    await saveLink(data, link);
  });
}
function bioEditor(page, api, reload) {
  dialog(
    page ? 'Edit bio page' : 'Create bio page',
    `<form class="stack">
 ${field('Username', 'username', page?.username, slugAttrs + (page ? ' readonly' : ' required autofocus'))}
 ${field('Title', 'title', page?.title, 'required maxlength="100"')}
 <label>Bio<textarea name="bio" maxlength="2000">${esc(page?.bio)}</textarea></label>
 <div id="bio-links"></div><button type="button" id="add-bio">${icon('plus')} Add link</button>
 ${save(page ? 'Save changes' : 'Publish page')}</form>`,
  );
  const add = (link, focus) =>
    addRow(
      $('#bio-links'),
      field('Label', 'label', link?.label, 'required maxlength="100"') +
        field('URL', 'url', link?.url, urlAttrs),
      'link',
      focus,
    );
  for (const link of page?.links || [{}]) add(link, false);
  $('#add-bio').onclick = () => {
    if ($('#bio-links').childElementCount >= 30) return toast('Use up to 30 links');
    add(null, true);
  };
  const form = $('form', modal);
  formTask(form, async (values) => {
    const { username, title, bio } = Object.fromEntries(values);
    const links = all('#bio-links .editor-row').map((row) => ({
      label: $('[name=label]', row).value,
      url: $('[name=url]', row).value,
    }));
    await api('/bio', 'POST', { username, title, bio, links });
    if (form.isConnected) modal.close();
    toast(page ? 'Bio updated' : 'Bio published');
    reload();
  });
}
export async function bioPages(root, api) {
  root.innerHTML = skeleton;
  const previous = root.firstChild;
  const reload = () => bioPages(root, api);
  try {
    const pages = await api('/bio');
    if (!previous.isConnected) return;
    root.innerHTML = `<button class="primary" id="new-page">${icon('plus')} Create bio page</button>
 ${pages
   .map(
     (
       p,
       i,
     ) => `<article class="panel bio-item"><div><h3>${esc(p.title)}</h3><a href="/b/${esc(p.username)}" target="_blank" rel="noopener">/b/${esc(p.username)} ${icon('arrow-up-right')}</a></div>
 <div class="actions">${button('copy', 'Copy page URL', `data-copy="${esc(p.url || location.origin + '/b/' + p.username)}"`)}${button('pencil', 'Edit ' + p.title, `data-page="${i}"`)}</div></article>`,
   )
   .join('')}`;
    $('#new-page').onclick = () => bioEditor(null, api, reload);
    for (const el of all('[data-page]', root))
      el.onclick = () => bioEditor(pages[el.dataset.page], api, reload);
  } catch (e) {
    if (previous.isConnected) {
      root.innerHTML = retry(e.message);
      $('[data-retry]', root).onclick = reload;
    }
  }
}
