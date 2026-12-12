import { afterAll, beforeAll, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-wealth-import-'));
process.env.ASSET_TRACKER_DB_PATH = path.join(directory, 'test.sqlite');
process.env.NODE_ENV = 'test';

let db: any;
let server: any;
let baseUrl: string;
let cny: number;
let cash: number;


beforeAll(async () => {
  db = require('../src/services/database.cjs');
  cny = db.prepare("SELECT id FROM currencies WHERE code = 'CNY'").get().id;
  cash = db.prepare("SELECT id FROM asset_types WHERE name = 'cash'").get().id;
  const express = require('express');
  const app = express();
  app.use(express.json());
  app.use((req: any, _res: any, next: any) => { req.user = { username: 'import-test' }; next(); });
  app.use('/api/v2', require('../src/routes/v2.cjs'));
  await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v2`;
});

afterAll(async () => {
  if (server) await new Promise<void>((resolve) => server.close(resolve));
  db?.close();
  fs.rmSync(directory, { recursive: true, force: true });
});

async function request(route: string, method = 'GET', body?: unknown) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: { 'Content-Type': 'application/json', Origin: new URL(baseUrl).origin },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, payload: response.status === 204 ? null : await response.json() };
}

function account(name: string) {
  return Number(db.prepare("INSERT INTO platforms (name, account_type) VALUES (?, 'bank')").run(name).lastInsertRowid);
}

const header = '账户名称,资产代码,资产名称,资产类型,币种,数量,单位成本(原币)';
const preview = (csv: string) => request('/asset-imports/preview', 'POST', { csv });
const commit = (token: string) => request('/asset-imports', 'POST', { token });

it('previews ten rows, deduplicates exports and preserves edited records on undo', async () => {
  account('Import account 1');
  const rows = Array.from({length: 6}, (_, i) => `Import account 1,C${i},"a,b",cash,CNY,12,1`);
  const csv = [header, ...rows, rows[0], rows[1], 'unknown,X,,cash,CNY,1,1', 'Import account 1,Z,,cash,CNY,bad,1'].join('\r\n');
  const { token, details } = (await preview(csv)).payload.data;
  expect(details.map((d: any) => d.status)).toEqual([...Array(6).fill('new'), 'duplicate','duplicate','error','error']);
  const count = () => db.prepare('SELECT count(*) n FROM assets WHERE archived_at IS NULL').get().n;
  expect(count()).toBe(0);
  const batch = (await commit(token)).payload.data;
  expect(batch.count).toBe(6);
  expect((await commit(token)).status).toBe(409);
  const exported = require('../src/services/exportService.cjs').exportAssets();
  expect((await preview(exported)).payload.data.details.every((r: any) => r.status === 'duplicate')).toBe(true);
  const id = db.prepare('SELECT id FROM assets LIMIT 1').get().id;
  expect((await request('/assets/'+id,'PATCH',{shares: 20})).status).toBe(200);
  const history = (await request('/asset-imports')).payload.data;
  expect(history[0].eligible).toHaveLength(5);
  expect(history[0].conflicts).toEqual([id]);
  const undo = '/asset-imports/'+batch.id+'/undo';
  expect((await request(undo,'POST')).status).toBe(200);
  expect(count()).toBe(1);
  expect(db.prepare('SELECT shares FROM assets WHERE archived_at IS NULL').get().shares).toBe(20);
  expect((await request(undo,'POST')).status).toBe(404);
});

it('rolls back earlier inserts if a later holding was added after preview', async () => {
  const platform_id = account('Import account 2');
  const { token } = (await preview(header+'\nImport account 2,A,,cash,CNY,10,1\nImport account 2,B,,cash,CNY,10,1')).payload.data;
  await request('/assets','POST',{platform_id,code:'B',asset_type_id:cash,currency_id:cny,shares:1,cost_price:1});
  expect((await commit(token)).status).toBe(409);
  expect(db.prepare("SELECT id FROM assets WHERE code='A'").get()).toBeUndefined();
});

it('rejects invalid files and excludes synced holdings, invalid currencies and malformed quantities', async () => {
  account('Import account 3');
  expect((await preview('bad,header')).status).toBe(400);
  expect((await preview(header+'\n"broken')).status).toBe(400);
  const csv = [header+',数据来源',
    "Import account 3,'=X,,cash,CNY,1,1,trading212",
    'Import account 3,Y,,cash,ZZZ,2,1,',
    'Import account 3,Z,,fund,CNY,-3,1,',
  ].join('\n');
  const data = (await preview(csv)).payload.data;
  expect(data.details[0].code).toBe('=X');
  expect(data.details.map((r: any) => r.reason)).toEqual(['同步持仓不可导入','未知币种','持仓数量应大于零']);
  expect((await commit(data.token)).status).toBe(409);
});

it('keeps two previews for the same signed-in user independent', async () => {
  account('Tabs');
  const first = await preview(header+'\nTabs,FIRST,,cash,CNY,10,1');
  const second = await preview(header+'\nTabs,SECOND,,cash,CNY,20,1');
  expect((await commit(first.payload.data.token)).status).toBe(200);
  expect((await commit(second.payload.data.token)).status).toBe(200);
});
