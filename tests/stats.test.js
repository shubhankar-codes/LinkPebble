jest.mock('../src/lib/db', () => ({ query: jest.fn() }));
const { dates } = require('../src/services/stats');
const { validateLink } = require('../src/services/links');
const now = Date.parse('2024-04-01T02:00:00Z');
test('inclusive UTC calendars compare consecutive periods across leap day', () => {
  expect(dates({ from: '2024-03-01', to: '2024-03-03' }, now)).toMatchObject({
    days: 3,
    previousFrom: '2024-02-27',
    previousTo: '2024-02-29',
    until: new Date('2024-03-04T00:00:00Z'),
  });
});
test('allows 90 calendar days including today', () => {
  expect(dates({ from: '2024-01-03', to: '2024-04-01' }, now).days).toBe(90);
});
test.each([
  ['2024-02-30', '2024-03-01'],
  ['2024-02-29', '2024-02-28'],
  ['2024-01-02', '2024-04-01'],
  ['2024-04-01', '2024-04-02'],
  ['2024-04-01', undefined],
  [['2024-04-01'], '2024-04-01'],
])('rejects invalid bounds %s through %s', (from, to) => {
  expect(() => dates({ from, to }, now)).toThrow();
});
test.each([{ max_clicks: 2147483648 }, { password: 'é'.repeat(37) }])(
  'rejects unsupported link settings %j',
  async (settings) => {
    await expect(validateLink({ url: 'https://example.org', ...settings })).rejects.toMatchObject({
      status: 400,
    });
  },
);
