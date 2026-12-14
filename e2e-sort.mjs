import { chromium } from 'playwright';

const BASE = 'http://localhost:3050';
const loginRes = await fetch(`${BASE}/api/login/account`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: '13090533', type: 'account' }),
});
const cookie = (loginRes.headers.getSetCookie?.() ?? [])
  .map((c) => c.split(';')[0])
  .join('; ');
await loginRes.json();
const api = async (path) => {
  const r = await fetch(`${BASE}${path}`, { headers: { Cookie: cookie } });
  return r.json();
};

const mainAsc = await api('/api/main?current=1&pageSize=100&sort_field=sign_date&sort_order=asc');
const mainDesc = await api('/api/main?current=1&pageSize=100&sort_field=sign_date&sort_order=desc');
const mainDefault = await api('/api/main?current=1&pageSize=100');
const mainStartAsc = await api('/api/main?current=1&pageSize=100&sort_field=start_date&sort_order=asc');
const subAsc = await api('/api/sub?current=1&pageSize=100&sort_field=sign_date&sort_order=asc');
const badSort = await api('/api/main?current=1&pageSize=100&sort_field=id;DROP TABLE users&sort_order=asc');

const vals = (rows, f) => rows.data.map((r) => r[f] ?? '-');
console.log('API main sign_date asc :', JSON.stringify(vals(mainAsc, 'sign_date')));
console.log('API main sign_date desc:', JSON.stringify(vals(mainDesc, 'sign_date')));
console.log('API main start_date asc:', JSON.stringify(vals(mainStartAsc, 'start_date')));
console.log('API sub  sign_date asc :', JSON.stringify(vals(subAsc, 'sign_date')));
console.log(
  'API default order unchanged:',
  JSON.stringify(vals(mainDefault, 'id')) === JSON.stringify(vals(badSort, 'id')),
  '| ids:',
  JSON.stringify(vals(mainDefault, 'id')),
);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 160));
});
page.on('pageerror', (e) => errors.push(`PAGEERROR ${e.message}`));

await page.goto('http://localhost:8050/user/login', { waitUntil: 'networkidle' });
await page.fill('#username', 'admin');
await page.fill('#password', '13090533');
await page.getByRole('button', { name: /登\s*录/ }).click();
await page.waitForURL('**/main', { timeout: 15000 });
await page.waitForTimeout(1200);

const readCol = async (title) =>
  page.evaluate((t) => {
    const ths = Array.from(document.querySelectorAll('.ant-table-thead th')).map(
      (th) => th.innerText.replace(/\s+/g, ' ').trim(),
    );
    const idx = ths.findIndex((h) => h.includes(t));
    const rows = Array.from(document.querySelectorAll('tbody tr')).filter(
      (tr) => tr.querySelectorAll('button').length > 0,
    );
    return {
      idx,
      values: rows.map((tr) =>
        (tr.querySelectorAll('td')[idx]?.innerText || '').replace(/\s+/g, ' ').trim(),
      ),
    };
  }, title);

const clickHeader = async (title) => {
  await page
    .locator('.ant-table-thead th')
    .filter({ hasText: title })
    .locator('.ant-table-column-sorters')
    .click();
  await page.waitForTimeout(1000);
};

console.log('\n=== /main 签约日期 ===');
console.log('sorter header exists:', (await page.locator('.ant-table-thead th').filter({ hasText: '签约日期' }).locator('.ant-table-column-sorter').count()) > 0);
await clickHeader('签约日期');
let cur = await readCol('签约日期');
console.log('click1 asc :', JSON.stringify(cur.values), 'matches API:', JSON.stringify(cur.values) === JSON.stringify(vals(mainAsc, 'sign_date')));
await clickHeader('签约日期');
cur = await readCol('签约日期');
console.log('click2 desc:', JSON.stringify(cur.values), 'matches API:', JSON.stringify(cur.values) === JSON.stringify(vals(mainDesc, 'sign_date')));
await clickHeader('签约日期');
cur = await readCol('签约日期');
console.log('click3 none:', JSON.stringify(cur.values), 'matches default:', JSON.stringify(cur.values) === JSON.stringify(vals(mainDefault, 'sign_date')));

console.log('\n=== /main 开工日期 ===');
await clickHeader('开工日期');
cur = await readCol('开工日期');
console.log('click1 asc :', JSON.stringify(cur.values), 'matches API:', JSON.stringify(cur.values) === JSON.stringify(vals(mainStartAsc, 'start_date')));

console.log('\n=== /sub 签订日期 ===');
await page.goto('http://localhost:8050/sub', { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
console.log('sorter header exists:', (await page.locator('.ant-table-thead th').filter({ hasText: '签订日期' }).locator('.ant-table-column-sorter').count()) > 0);
await clickHeader('签订日期');
cur = await readCol('签订日期');
console.log('click1 asc :', JSON.stringify(cur.values), 'matches API:', JSON.stringify(cur.values) === JSON.stringify(vals(subAsc, 'sign_date')));

console.log('\nconsole errors:', errors.length, errors.slice(0, 3).join(' | '));
await browser.close();
