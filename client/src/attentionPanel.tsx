import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertCircle, ChevronDown, RefreshCw } from 'lucide-react';
import { api } from './api';
import './attentionPanel.css';

interface AttentionItem {
  id: string;
  kind: string;
  severity: 'high' | 'medium' | 'low';
  title: string;
  description: string;
  actionLabel: string;
  href: string;
  assetId?: number;
  accountId?: number;
  cash?: { balance: number; currency: string };
  quoteTime?: string;
  assetName?: string;
  accountName?: string;
}

interface AttentionData {
  asOf: string;
  total: number;
  counts: { high: number; medium: number; low: number };
  items: AttentionItem[];
}

export function AttentionPanel({ privateMode }: { privateMode: boolean }) {
  const [confirmed, setConfirmed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const checklist = useQuery({
    queryKey: ['attention'],
    queryFn: () => api.get<AttentionData>('/attention'),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  const data = checklist.data;
  const items = expanded ? data?.items : data?.items.slice(0, 3);
  const asOf = data?.asOf ? new Date(data.asOf) : null;

  return <section className="attention-panel" aria-label="待核对清单">
    <div className="attention-heading">
      <div><h3><AlertCircle size={17} /> 待核对清单{data && !checklist.isError && <span>{data.total} 项</span>}</h3>
        <p>先处理影响估值的缺失数据，再核对余额与同步。</p></div>
      <button className="secondary-button" type="button" disabled={checklist.isFetching}
        aria-label="刷新待核对清单" onClick={() => checklist.refetch()}>
        <RefreshCw size={14} className={checklist.isFetching ? 'spin' : ''} /><span>刷新</span>
      </button>
    </div>
    {checklist.isPending ? <p className="attention-state" role="status">正在检查资产数据…</p>
      : checklist.isError ? <div className="attention-state attention-error" role="alert">
        <strong>待核对清单暂时无法读取</strong><span>{checklist.error.message}</span>
        <button className="secondary-button" type="button" onClick={() => checklist.refetch()}>重试读取待核对清单</button>
      </div>
      : data && <>
        {confirmed && <p className="attention-state" role="status">余额已确认 · 剩余 {data.total} 项待核对</p>}
        {data.total === 0 ? <p className="attention-state">本次未发现上述待核对项。请继续定期与账户原始记录核对。</p>
          : <ul className="attention-items">{items?.map((item) => <li key={item.id}>
            <span className={`attention-priority ${item.severity}`}>{item.severity === 'high' ? '影响估值' : '建议复核'}</span>
            <div className="attention-content"><strong>{item.title}</strong>
              <small>{privateMode ? item.assetId ? '资产记录 · 信息已隐藏' : '账户记录 · 信息已隐藏'
                : [item.assetName, item.accountName].filter(Boolean).join(' · ')}</small>
              <p>{item.description}</p>
              {item.quoteTime && <small>最近行情 · {item.quoteTime}</small>}
              {!privateMode && item.cash && item.assetId &&
                <QuickCash key={item.cash.balance} id={item.assetId} cash={item.cash} onSaved={() => setConfirmed(true)} />}
            </div>
            <Link to={item.href}>{item.actionLabel}<span aria-hidden="true"> →</span></Link>
          </li>)}</ul>}
        <div className="attention-footer">
          {asOf && Number.isFinite(asOf.getTime()) && <small>检查时间：{asOf.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })}</small>}
          {data.total > 3 && <button type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
            {expanded ? '收起清单' : `展开其余 ${data.total - 3} 项`}<ChevronDown size={14} className={expanded ? 'rotated' : ''} />
          </button>}
        </div>
      </>}
  </section>;
}

function QuickCash({ id, cash, onSaved }: {
  id: number;
  cash: { balance: number; currency: string };
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (balance: number) => api.patch(`/assets/${id}/cash-balance`, {
      balance, previous: cash.balance,
      confirmed_on: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date()),
    }),
    onSuccess: async () => {
      await Promise.all(['dashboard', 'accounts', 'assets'].map(
        key => client.invalidateQueries({ queryKey: [key] })
      ));
      onSaved();
    },
  });
  return <div className="quick-cash">
    <strong>{cash.currency} {cash.balance.toLocaleString('zh-CN', { maximumFractionDigits: 10 })}</strong>
    {editing ? <form onSubmit={event => {
      event.preventDefault();
      save.mutate(Number(new FormData(event.currentTarget).get('balance')));
    }}>
      <input aria-label="实际余额" type="number" inputMode="decimal" step="any" name="balance"
        required autoFocus defaultValue={cash.balance} />
      <button className="primary-button" disabled={save.isPending}>保存余额</button>
      <button className="secondary-button" type="button" disabled={save.isPending}
        onClick={() => { setEditing(false); save.reset(); }}>取消</button>
    </form> : <>
      <button className="primary-button" disabled={save.isPending}
        onClick={() => save.mutate(cash.balance)}>余额未变</button>
      <button className="secondary-button" disabled={save.isPending} onClick={() => setEditing(true)}>修改余额</button>
    </>}
    {save.error && <span className="negative" role="alert">{save.error.message}</span>}
  </div>;
}
