import { $, all, esc, icon, button, fmt, skeleton, retry, empty } from './ui.js';

const DAY = 86400000;
const date = (time) => new Date(time).toISOString().slice(0, 10);
const offset = (from, n) => date(Date.parse(from) + n * DAY);
const total = (rows) => rows.reduce((n, r) => n + r.count, 0);
const label = (day) =>
  new Date(day).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const titles = {
  country: 'Countries',
  device: 'Devices',
  browser: 'Browsers',
  referrer: 'Referrers',
  utm_source: 'UTM sources',
  utm_medium: 'UTM media',
  utm_campaign: 'UTM campaigns',
};

function plot(container, data, from, hourly) {
  const previous = data.previous;
  const values = new Map(
    (hourly ? data.hourly : data.daily).map((r) => [hourly ? r.hour : r.day, r.count]),
  );
  const comparison = new Map(previous.daily.map((r) => [r.day, r.count]));
  const points = Array.from({ length: hourly ? 24 : data.days }, (_, i) => {
    const key = hourly ? i : offset(from, i),
      prior = offset(previous.from, i);
    return {
      name: hourly ? String(i).padStart(2, '0') + ':00' : label(key),
      count: values.get(key) || 0,
      prev: hourly ? null : comparison.get(prior) || 0,
    };
  });
  const max = Math.max(1, ...points.flatMap((p) => [p.count, p.prev]));
  const peak = Math.max(...points.map((p) => p.count));
  const height = (n) => (n ? Math.max(2, (100 * n) / max) : 0);
  const description = (p) =>
    p.name + ' · ' + fmt(p.count) + ' clicks' + (hourly ? '' : ' · ' + fmt(p.prev) + ' previous');
  container.innerHTML = `<div class="readout" aria-live="polite"></div>
 <div class="plot" role="group" aria-label="Clicks in UTC. Use arrow keys to explore.">
 ${points.map((p, i) => `<button type="button" tabindex="${i ? '-1' : '0'}" aria-label="${esc(description(p))}"><i style="height:${height(p.count)}%"></i>${hourly ? '' : `<i style="height:${height(p.prev)}%"></i>`}</button>`).join('')}</div>
 <div class="axis"><span>${points[0].name}</span>${points.length > 2 ? `<span>${points[Math.floor(points.length / 2)].name}</span>` : ''}${points.length > 1 ? `<span>${points.at(-1).name}</span>` : ''}</div>`;
  const bars = all('.plot button', container);
  const chart = $('.plot', container);
  // Scrub dense ranges without having to tap individual narrow bars.
  chart.onpointermove = (e) => {
    const bounds = chart.getBoundingClientRect();
    if (e.pointerType === 'touch')
      bars[Math.floor(((e.clientX - bounds.left) * bars.length) / bounds.width)]?.click();
  };
  let active;
  bars.forEach((el, i) => {
    const highlight = () => {
      if (active) {
        active.tabIndex = -1;
        active.classList.remove('highlight');
      }
      active = el;
      el.tabIndex = 0;
      el.classList.add('highlight');
      $('.readout', container).textContent = description(points[i]);
    };
    el.onpointerenter = el.onclick = el.onfocus = highlight;
    el.onkeydown = (e) => {
      const next = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: bars.length - 1 }[e.key];
      if (next !== undefined) {
        e.preventDefault();
        bars[next]?.focus();
      }
    };
  });

  bars[points.findIndex((p) => p.count === peak)].onclick();
}
function report(node, data, from) {
  const current = total(data.daily),
    previous = total(data.previous.daily),
    diff = current - previous;
  const change =
    diff === 0
      ? 'No change'
      : (diff > 0 ? '+' : '') + fmt(diff) + (Math.abs(diff) === 1 ? ' click' : ' clicks');
  const groups = Object.entries(data.groups)
    .map(
      ([key, items]) => `<details class="panel group" open>
 <summary>${titles[key]}</summary>${items.map((r) => `<div><span>${esc(r.label)}</span><strong>${fmt(r.count)}</strong><progress max="${current}" value="${r.count}"></progress></div>`).join('')}</details>`,
    )
    .join('');
  node.innerHTML = `<div class="panel chart"><div class="chart-head"><div><h3>Clicks · UTC</h3><strong>${fmt(current)}</strong></div>
 <div class="switch"><button aria-pressed="true">Daily</button><button aria-pressed="false">By hour</button></div></div>
 <p><b>${change}</b> compared with ${fmt(previous)} from ${data.previous.from} to ${data.previous.to}</p>
 <div id="graph"></div><div class="legend"></div></div>
 ${current ? `<div class="groups">${groups}</div>` : empty('mouse-pointer-click', 'No clicks in this range', 'Try a wider range or share your short link.', `<button data-copy="${esc(data.link.short_url)}">${icon('copy')} Copy link</button>`)}`;
  const toggles = all('.switch button', node);
  toggles.forEach(
    (el, i) =>
      (el.onclick = () => {
        toggles.forEach((b) => b.setAttribute('aria-pressed', String(el === b)));
        plot($('#graph', node), data, from, !!i);
        $('.legend', node).innerHTML = i
          ? 'Clicks by hour across all selected days'
          : '<span>Selected period</span><span>Previous period</span>';
      }),
  );
  toggles[0].click();
}
export function analytics(root, links, selected, api, onSelect) {
  const today = date(Date.now());
  root.innerHTML = `<div class="analytics-tools">
 <label class="select">${icon('link-2')}<select aria-label="Select link" id="tracked">${links.map((l) => `<option>${esc(l.slug)}</option>`).join('')}</select></label>
 <label class="select">${icon('calendar-days')}<select id="period" aria-label="Date range"><option value="7">Last 7 days</option><option value="30" selected>Last 30 days</option><option value="90">Last 90 days</option><option value="custom">Custom dates</option></select></label>
 ${button('refresh-cw', 'Refresh analytics', 'id="reload"')}</div>
 <form class="dates" hidden><label>From (UTC)<input required type="date" max="${today}" value="${offset(today, -29)}"></label><label>To (UTC)<input required type="date" max="${today}" value="${today}"></label><button type="submit">Apply</button></form>
 <div id="report"></div>`;
  const tracked = $('#tracked'),
    period = $('#period'),
    form = $('.dates'),
    node = $('#report');
  const [start, end] = all('input', form);
  if (links.some((l) => l.slug === selected)) tracked.value = selected;
  let revision = 0;
  async function load() {
    const id = ++revision;
    if (!form.hidden && (!start.value || !end.value)) {
      form.reportValidity();
      return;
    }
    const to = form.hidden ? date(Date.now()) : end.value;
    const from = form.hidden ? offset(to, 1 - Number(period.value)) : start.value;
    onSelect(tracked.value);
    node.innerHTML = skeleton;
    try {
      const data = await api(`/stats/${tracked.value}?from=${from}&to=${to}`);
      if (node.isConnected && id === revision) report(node, data, from);
    } catch (e) {
      if (id === revision && node.isConnected) {
        node.innerHTML = retry(e.message);
        $('[data-retry]', node).onclick = load;
      }
    }
  }
  period.onchange = () => {
    form.hidden = period.value !== 'custom';
    if (!form.hidden) start.focus();
    load();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    load();
  };
  form.oninput = () => {
    revision++;
    node.innerHTML = '<p>Apply your dates to update analytics.</p>';
  };
  tracked.onchange = $('#reload').onclick = load;
  load();
}
