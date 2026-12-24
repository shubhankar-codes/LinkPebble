const db = require('../lib/db');
const { check, publicLink } = require('./links');
const day = 86400000;
const iso = (timestamp) => new Date(timestamp).toISOString().slice(0, 10);

function dates({ from, to }, now = Date.now()) {
  const parse = (value) => {
    check(
      typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value),
      'Use calendar dates in YYYY-MM-DD format',
    );
    const time = Date.parse(value);
    check(Number.isFinite(time) && iso(time) === value, 'Use calendar dates in YYYY-MM-DD format');
    return time;
  };
  const start = parse(from),
    end = parse(to) + day;
  const days = (end - start) / day;
  check(days >= 1 && days <= 90 && end - day <= now, 'Select 1 to 90 days through today (UTC)');
  return {
    from,
    to,
    days,
    previousFrom: iso(start - days * day),
    previousTo: iso(start - day),
    until: new Date(end),
  };
}

async function stats(row, query) {
  const range = query.from !== undefined || query.to !== undefined ? dates(query) : null;
  // Keep the rolling window for API callers that only supply days.
  const days = range?.days ?? Math.min(90, Math.max(1, Number(query.days) || 30));
  const where = range
    ? 'url_id=$1 AND created_at >= $2 AND created_at < $3'
    : "url_id=$1 AND created_at >= NOW()-($2*INTERVAL '1 day')";
  const params = range ? [row.id, new Date(range.from), range.until] : [row.id, days];
  const groups = {};
  for (const field of [
    'country',
    'device',
    'browser',
    'referrer',
    'utm_source',
    'utm_medium',
    'utm_campaign',
  ]) {
    groups[field] = (
      await db.query(
        `SELECT COALESCE(${field},'Unknown / direct') AS label,COUNT(*)::int AS count
      FROM clicks WHERE ${where} GROUP BY 1 ORDER BY 2 DESC,1 LIMIT 20`,
        params,
      )
    ).rows;
  }
  const hourly = (
    await db.query(
      `SELECT EXTRACT(HOUR FROM created_at AT TIME ZONE 'UTC')::int AS hour,COUNT(*)::int AS count
    FROM clicks WHERE ${where} GROUP BY 1 ORDER BY 1`,
      params,
    )
  ).rows;
  const rows = (
    await db.query(
      `SELECT to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS day,COUNT(*)::int AS count
    FROM clicks WHERE ${where} GROUP BY 1 ORDER BY 1`,
      range ? [row.id, new Date(range.previousFrom), range.until] : params,
    )
  ).rows;
  const result = { link: publicLink(row), days, daily: rows, hourly, groups, timezone: 'UTC' };
  if (range) {
    result.daily = rows.filter((r) => r.day >= range.from);
    result.previous = {
      from: range.previousFrom,
      to: range.previousTo,
      daily: rows.filter((r) => r.day < range.from),
    };
  }
  return result;
}

module.exports = { stats, dates };
