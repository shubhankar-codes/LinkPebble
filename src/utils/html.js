const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function page(title, content, head = '') {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)} · LinkPebble</title><script src="/theme.js"></script><link rel="icon" href="/mark.svg"><link rel="stylesheet" href="/style.css">${head}</head><body class="public-page"><main class="gate"><a href="/" class="brand"><img alt="" src="/mark.svg" width="34" height="34">LinkPebble</a>${content}</main></body></html>`;
}
module.exports = { escape, page };
