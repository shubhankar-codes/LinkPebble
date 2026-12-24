import {
  $,
  all,
  esc,
  icon,
  button,
  fmt,
  modal,
  dialog,
  toast,
  formTask,
  skeleton,
  empty,
  retry,
} from './ui.js';
import { linkEditor, bioPages } from './editors.js';
import { analytics } from './analytics.js';

let user,
  token,
  links = [],
  page = 1,
  revision = 0,
  selected,
  loadError,
  loading = false;
const pageSize = 6;
try {
  const stored = JSON.parse(sessionStorage.getItem('lf-user'));
  const bearer = sessionStorage.getItem('lf-token');
  if (typeof stored?.email === 'string' && bearer) {
    user = stored;
    token = bearer;
  }
} catch {
  /* A malformed or unavailable session starts in guest mode. */
}

async function api(path, method = 'GET', body) {
  const credential = token;
  let response;
  try {
    response = await fetch('/api' + path, {
      method,
      headers: {
        ...(credential ? { Authorization: 'Bearer ' + credential } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Connection failed. Check your network and try again.');
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (credential !== token) throw new Error('Account changed. Try again.');
  if (!response.ok || (!data && response.status !== 204)) {
    const message = data?.error?.message || 'The server could not complete this request. Try again.';
    if (response.status === 401 && credential) {
      session();
      toast('Session expired. Sign in again.');
    }
    throw new Error(message);
  }
  return data;
}
function session(data) {
  modal.close();
  user = data?.user;
  token = data?.token;
  links = [];
  selected = null;
  try {
    if (user) {
      sessionStorage.setItem('lf-user', JSON.stringify(user));
      sessionStorage.setItem('lf-token', token);
    } else {
      sessionStorage.removeItem('lf-user');
      sessionStorage.removeItem('lf-token');
    }
  } catch {
    if (user) toast('Storage is disabled. Refreshing will sign you out.');
  }
  $('#url').value = '';
  $('#quick [role=alert]').textContent = '';
  reset();
  account();
  refresh();
}
function account() {
  $('#refresh-links').hidden = !user;
  $('#session').innerHTML = user
    ? `<span class="email" title="${esc(user.email)}">${esc(user.email)}</span>${button('log-out', 'Sign out', 'id="logout"')}`
    : '<button class="plain" data-auth="login">Sign in</button><button class="primary" data-auth="register">Create account</button>';
}
function auth(action) {
  const register = action === 'register';
  dialog(
    register ? 'Create account' : 'Sign in',
    `<form class="stack">
 <p>${register ? 'Save new links, track clicks and publish a bio page.' : 'Access your saved links, analytics and bio pages.'}</p>
 <label>Email<input autofocus type="email" required name="email" autocomplete="email" maxlength="255"></label>
 <label>Password<input required type="password" name="password" autocomplete="${register ? 'new' : 'current'}-password" maxlength="72"><small>8–72 bytes</small></label>
 <p role="alert"></p><button class="primary" type="submit">${register ? 'Create account' : 'Sign in'}</button>
 <button type="button" class="plain" data-auth="${register ? 'login' : 'register'}">${register ? 'Already registered? Sign in' : 'New to LinkPebble? Create account'}</button></form>`,
  );
  const form = $('form', modal);
  formTask(form, async (values) => {
    const data = await api('/auth/' + action, 'POST', Object.fromEntries(values));
    if (form.isConnected && modal.open) {
      session(data);
      toast(register ? 'Account created' : 'Signed in');
    }
  });
}
function expired(l) {
  return (
    (l.expires_at && Date.parse(l.expires_at) <= Date.now()) ||
    (l.max_clicks && l.click_count >= l.max_clicks)
  );
}
const sorters = {
  new: (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  old: (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at),
  clicks: (a, b) => b.click_count - a.click_count,
  az: (a, b) => a.slug.localeCompare(b.slug),
};
function reset() {
  $('#search').value = '';
  $('#filter').value = 'all';
  $('#sort').value = 'new';
  page = 1;
}
function row(l) {
  const slug = esc(l.slug);
  return `<article class="link-row" data-slug="${slug}">
 <span class="tile" role="img" aria-label="${l.protected ? 'Password protected' : 'Public link'}">${icon(l.protected ? 'lock-keyhole' : 'link-2')}</span>
 <div class="details"><div class="name"><a href="${esc(l.short_url)}" target="_blank" rel="noopener">${esc(l.short_url.replace(/^https?:\/\//, ''))}</a>
 ${button('copy', 'Copy ' + l.slug, `data-copy="${esc(l.short_url)}"`)}${expired(l) ? '<small class="badge">Expired</small>' : ''}</div>
 <p title="${esc(l.long_url)}">${esc(l.long_url)}</p></div>
 <time>${new Date(l.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</time>
 <div class="actions">
 ${user ? `<a class="clicks" href="#analytics" data-stats="${slug}" aria-label="Analytics for ${slug}, ${l.click_count} clicks">${icon('chart-no-axes-column')} ${fmt(l.click_count)} clicks</a>` : ''}
 ${button('qr-code', 'QR code for ' + l.slug, 'data-qr')}
 ${expired(l) ? '' : `<a class="icon-btn" aria-label="Preview ${slug}" title="Preview" href="/preview/${slug}" target="_blank" rel="noopener">${icon('eye')}</a>`}
 ${user ? button('pencil', 'Edit ' + l.slug, 'data-edit') + button('trash-2', 'Delete ' + l.slug, 'data-delete') : ''}
 </div></article>`;
}
function render() {
  const filter = $('#filter').value,
    query = $('#search').value.toLowerCase().trim();
  const matches = links
    .filter(
      (l) =>
        `${l.slug} ${l.long_url} ${l.og_title || ''}`.toLowerCase().includes(query) &&
        { all: true, active: !expired(l), expired: expired(l), protected: l.protected }[filter],
    )
    .sort(sorters[$('#sort').value]);
  const pages = Math.ceil(matches.length / pageSize);
  page = Math.min(page, pages || 1);
  $('#summary').innerHTML =
    user && !loading && !loadError
      ? [
          ['link-2', 'Total links', links.length],
          ['circle-check', 'Active links', links.filter((l) => !expired(l)).length],
          ['mouse-pointer-click', 'Total clicks', links.reduce((n, l) => n + Number(l.click_count), 0)],
        ]
          .map(([i, title, n]) => `<div>${icon(i)}<span>${title}</span><strong>${fmt(n)}</strong></div>`)
          .join('')
      : '';
  $('#count').textContent = loading || loadError ? '' : matches.length;
  $('#collection').innerHTML = loading
    ? skeleton
    : loadError
      ? retry(loadError)
      : !links.length
        ? empty(
            'link',
            'Your links will appear here',
            user
              ? 'Paste a URL above to create your first short link.'
              : 'Guest links stay here until you leave or reload this page.',
            user
              ? '<button data-start>Create your first link</button>'
              : '<button class="plain accent" data-auth="login">Sign in to save future links ' +
                  icon('arrow-right') +
                  '</button>',
          )
        : !matches.length
          ? empty(
              'folder-search',
              'No matching links',
              'Try a different search or filter.',
              '<button data-clear>Clear filters</button>',
            )
          : `<div class="panel">${matches
              .slice((page - 1) * pageSize, page * pageSize)
              .map(row)
              .join('')}
 ${pages > 1 ? `<div class="pager">Page ${page} of ${pages} ${button('chevron-left', 'Previous page', 'data-prev ' + (page === 1 ? 'disabled' : ''))}${button('chevron-right', 'Next page', 'data-next ' + (page === pages ? 'disabled' : ''))}</div>` : ''}</div>`;
}
async function refresh() {
  const id = ++revision;
  loading = !!user;
  $('#refresh-links').disabled = loading;
  loadError = null;
  render();
  view();
  if (!user) return;
  try {
    const data = await api('/links');
    if (id === revision) links = data;
  } catch (e) {
    if (id === revision) loadError = e.message;
  } finally {
    if (id === revision) {
      loading = false;
      $('#refresh-links').disabled = false;
      render();
      view();
    }
  }
}
function view() {
  const key = ['analytics', 'bio'].find((k) => location.hash === '#' + k) || 'links';
  for (const section of all('main>section')) section.hidden = section.id !== key;
  for (const link of all('nav a')) {
    if (link.hash === '#' + key) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  for (const node of [$('#insights'), $('#pages')]) node.replaceChildren();
  if (key === 'links') return;
  const root = key === 'analytics' ? $('#insights') : $('#pages');
  if (!user) {
    root.innerHTML = empty(
      key === 'analytics' ? 'chart-spline' : 'layout-template',
      'Sign in to continue',
      key === 'analytics'
        ? 'Track clicks and compare traffic for links in your account.'
        : 'Sign in to create and manage your public pages.',
      '<button class="primary" data-auth="login">Sign in</button>',
    );
    return;
  }
  if (key === 'bio') {
    if (loading) root.innerHTML = skeleton;
    else bioPages(root, api);
    return;
  }
  if (loading || loadError) {
    root.innerHTML = loading ? skeleton : retry(loadError);
    return;
  }
  if (!links.length) {
    root.innerHTML = empty(
      'chart-spline',
      'No links yet',
      'Create a link to start measuring traffic.',
      '<a href="#links" class="button">Create a link</a>',
    );
    return;
  }
  analytics(root, links, selected, api, (slug) => (selected = slug));
}
async function saveLink(body, original) {
  const pendingForm = $('form', modal);
  const link = await api(
    original ? '/links/' + original.slug : '/shorten',
    original ? 'PUT' : 'POST',
    body,
  );
  if (original) {
    links = links.map((l) => (l.slug === link.slug ? link : l));
  } else {
    links.unshift(link);
    reset();
    $('#quick').reset();
    $('#quick [role=alert]').textContent = '';
  }
  if (user && (loading || loadError)) refresh();
  else render();
  if (original) {
    if (pendingForm?.isConnected) {
      modal.close();
      focusRow(link.slug);
    }
    toast('Changes saved');
    return;
  }
  if (modal.open && pendingForm !== $('form', modal)) {
    toast('Created /' + link.slug + '. Find it under Links.');
    return;
  }
  dialog(
    'Your short link is ready',
    `<div class="stack"><input aria-label="Short URL" readonly value="${esc(link.short_url)}">
 ${!user ? '<p>This guest link cannot be edited or added to your account later. Copy it before leaving.</p>' : ''}
 <button autofocus class="primary" data-copy="${esc(link.short_url)}">${icon('copy')} Copy link</button></div>`,
  );
}
function focusRow(slug) {
  ($('[data-slug="' + slug + '"] [data-edit]') || $('#search')).focus({ preventScroll: true });
}
function remove(link) {
  dialog(
    'Delete /' + link.slug + '?',
    `<form class="stack"><p>This permanently deletes the short link and its analytics. Shared links will stop working.</p><p role="alert"></p><div class="actions"><button type="button" data-close autofocus>Cancel</button><button type="submit" class="danger">Delete link</button></div></form>`,
  );
  formTask($('form', modal), async () => {
    const pendingForm = $('form', modal);
    await api('/links/' + link.slug, 'DELETE');
    links = links.filter((l) => l.slug !== link.slug);
    render();
    if (pendingForm.isConnected) {
      modal.close();
      $('#search').focus();
    }
    toast('Link deleted');
  });
}
function qr(link) {
  dialog(
    'QR code',
    `<div class="stack"><img class="qr" alt="QR code for /${esc(link.slug)}" src="/api/qr/${esc(link.slug)}"><p>${esc(link.short_url)}</p><a class="button primary" download="${esc(link.slug)}.png" href="/api/qr/${esc(link.slug)}">${icon('download')} Download PNG</a></div>`,
  );
  $('.qr', modal).onerror = () => {
    dialog('QR code', retry('Check your connection and retry.'));
    $('[data-retry]', modal).onclick = (e) => {
      e.stopPropagation();
      qr(link);
    };
  };
}
async function copy(el) {
  try {
    await navigator.clipboard.writeText(el.dataset.copy);
    const glyph = $('use', el);
    glyph.setAttribute('href', '/icons.svg#check');
    setTimeout(() => glyph.setAttribute('href', '/icons.svg#copy'), 1800);
    toast('Link copied');
  } catch {
    dialog('Copy manually', `<input aria-label="Short link" readonly value="${esc(el.dataset.copy)}">`);
    $('input', modal).select();
  }
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('button,a');
  if (!el) return;
  const link = links.find((l) => l.slug === el.closest('[data-slug]')?.dataset.slug);
  if (el.matches('[data-auth]')) auth(el.dataset.auth);
  if (el.matches('[data-close]')) modal.close();
  if (el.matches('#refresh-links')) refresh();
  if (el.matches('#logout')) {
    session();
    toast('Signed out');
  }
  if (el.matches('[data-copy]')) copy(el);
  if (el.matches('[data-clear]')) {
    reset();
    render();
    $('#search').focus();
  }
  if (el.matches('[data-start]')) $('#url').focus();
  if (el.matches('[data-prev],[data-next]')) {
    page += el.hasAttribute('data-prev') ? -1 : 1;
    render();
    $('.link-row a').focus();
  }
  if (el.matches('#custom,[data-edit]')) linkEditor(link, saveLink);
  if (el.matches('[data-delete]')) remove(link);
  if (el.matches('[data-qr]')) qr(link);
  if (el.matches('[data-stats]')) selected = link.slug;
  if (el.matches('#collection [data-retry],#insights>.empty [data-retry]')) refresh();
});
formTask($('#quick'), () => saveLink({ url: $('#url').value.trim() }));
for (const el of all('.tools input,.tools select'))
  el.oninput = () => {
    page = 1;
    render();
  };
$('.skip').onclick = (e) => {
  e.preventDefault();
  $('#main').focus();
};
document.addEventListener('keydown', (e) => {
  if (
    e.key === '/' &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !modal.open &&
    !$('#links').hidden &&
    !e.target.matches('input,select,textarea')
  ) {
    e.preventDefault();
    $('#search').focus();
  }
});
function theme() {
  const dark = document.documentElement.dataset.theme === 'dark',
    el = $('#theme');
  el.innerHTML = icon(dark ? 'sun' : 'moon');
  el.title = 'Switch to ' + (dark ? 'light' : 'dark') + ' theme';
  el.setAttribute('aria-label', el.title);
}
$('#theme').onclick = () => {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem('pebble-theme', root.dataset.theme);
  } catch {
    toast('Theme changed for this page only');
  }
  theme();
};
async function health() {
  const el = $('#health');
  el.disabled = true;
  el.title = 'Check database connection';
  try {
    await api('/health');
    el.innerHTML = '<i></i> Database connected';
  } catch {
    el.textContent = 'Connection failed · Retry';
  } finally {
    el.disabled = false;
  }
}
$('#health').onclick = health;
window.addEventListener('hashchange', () => {
  view();
  window.scrollTo(0, 0);
  $('#main').focus({ preventScroll: true });
});
for (const el of all('[data-icon]')) el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
account();
theme();
refresh();
health();
