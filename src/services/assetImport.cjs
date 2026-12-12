const { parse } = require('csv-parse/sync');
const db = require('./database.cjs');
const wealth = require('./wealthService.cjs');

function key(row) {
  return JSON.stringify([row.platform_id, row.code.trim().toUpperCase(), row.currency_id]);
}

function importContext() {
  const accounts = db.prepare("SELECT id, name FROM platforms WHERE archived_at IS NULL AND COALESCE(external_source,'') <> 'trading212'").all();
  const existing = db.prepare('SELECT platform_id, code, currency_id FROM assets WHERE archived_at IS NULL').all();
  return {
    accounts: new Map(accounts.map(a => [a.name, a.id])),
    keys: new Set(existing.map(key)),
    rates: wealth.getStoredRates(),
  };
}

function preview(csv, schema) {
  let records;
  try {
    records = parse(csv, { bom: true, skip_empty_lines: true, trim: true });
  } catch {
    throw Object.assign(new Error('CSV 引号或列数不正确，请检查文件'), { status: 400 });
  }
  const [columns, ...rows] = records;
  const required = ['账户名称', '资产代码', '资产类型', '币种', '数量', '单位成本(原币)'];
  if (!rows.length || new Set(columns).size !== columns.length || required.some(c => !columns.includes(c))) {
    throw Object.assign(new Error('请使用模板或本站持仓导出文件，检查表头及数据行'), { status: 400 });
  }
  const { accounts, keys, rates } = importContext();
  const types = new Map(db.prepare('SELECT id,name FROM asset_types').all().map(t => [t.name,t.id]));
  const currencies = new Map(db.prepare('SELECT id,code FROM currencies').all().map(c => [c.code,c.id]));
  const accepted = [];
  const details = rows.map((values, i) => {
    const row = Object.fromEntries(columns.map((field, j) => [field, values[j].replace(/^'(?=[\s\p{Cc}\p{Cf}]*[=+@-]|[\t\r\n])/u, '').trim()]));
    const account = row['账户名称'];
    const code = row['资产代码'];
    const currency = row['币种'].toUpperCase();
    const type = row['资产类型'];
    const item = { line: i + 2, account, code, currency, type, quantity: row['数量'], cost: row['单位成本(原币)'] };
    const error = reason => ({ ...item, status: 'error', reason });
    if (row['数据来源'] === 'trading212' || code === 'T212-TOTAL') return error('同步持仓不可导入');
    if (!accounts.has(account)) return error('账户不存在、已归档或由同步管理');
    if (!types.has(type)) return error('未知资产类型');
    if (!currencies.has(currency)) return error('未知币种');
    if (currency !== 'CNY' && !(rates[currency] > 0)) return error('缺少有效汇率');
    if (!item.quantity) return error('请填写数量');
    if (!item.cost) return error('请填写单位成本');
    if (type !== 'cash' && code.startsWith('CASH-')) return error('CASH- 前缀仅用于现金');
    if (type !== 'cash' && Number(item.quantity) <= 0 && row['数量确认状态'] !== 'missing') return error('持仓数量应大于零');
    if (type === 'cash' && Number(item.cost) !== 1) return error('现金单位成本应为 1');
    const result = schema.safeParse({
      platform_id: accounts.get(account), asset_type_id: types.get(type), currency_id: currencies.get(currency),
      code, name: row['资产名称'], shares: item.quantity, cost_price: item.cost,
      quote_code: row['行情代码'], valuation_mode: row['估值模式'] || undefined,
      quantity_status: row['数量确认状态'] || undefined, valuation_as_of: row['参考估值日期'] || null,
      imported_market_value: row['导入市值(原币参考值)'] || null,
      imported_cost_value: row['导入成本(原币参考值)'] || null,
    });
    if (!result.success) {
      const field = result.error.issues[0].path[0];
      const labels = { shares: '数量', cost_price: '单位成本', name: '资产名称', code: '资产代码', quote_code: '行情代码',
        quantity_status: '数量确认状态', valuation_mode: '估值模式', valuation_as_of: '参考估值日期',
        imported_market_value: '导入市值', imported_cost_value: '导入成本' };
      return error((labels[field] || field) + '不正确');
    }
    const identity = key(result.data);
    if (keys.has(identity)) return { ...item, status: 'duplicate', reason: '账户、代码和币种重复' };
    keys.add(identity);
    accepted.push({ input: result.data, account, currency });
    return { ...item, status: 'new', reason: '可新增' };
  });
  return { details, accepted };
}

module.exports = { preview, importContext, key };
