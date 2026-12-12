import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";

type Preview = {
  token: string;
  details: {
    line: number;
    account: string;
    code: string;
    currency: string;
    type: string;
    quantity: string;
    cost: string;
    status: "new" | "duplicate" | "error";
    reason: string;
  }[];
};
type Batch = { id: number; username: string; created: string; eligible: number[]; conflicts: number[] };
const template = "\uFEFF账户名称,资产代码,资产名称,资产类型,币种,数量,单位成本(原币),行情代码\r\n";

export function AssetImport() {
  const client = useQueryClient();
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("all");
  const history = useQuery({
    queryKey: ["asset-imports"],
    queryFn: () => api.get<Batch[]>("/asset-imports"),
    staleTime: 0,
  });
  const preview = useMutation({
    mutationFn: async (file: File) => {
      const csv = await file.text();
      if (new Blob([JSON.stringify({ csv })]).size > 102400)
        throw new Error("文件超过请求限制，请分成更小的 CSV 文件");
      return api.post<Preview>("/asset-imports/preview", { csv });
    },
  });
  const save = useMutation({
    mutationFn: async (action: { token: string } | { id: number }) => {
      if ("token" in action) {
        const result = await api.post<{ count: number; id: number }>("/asset-imports", action);
        return `批次 #${result.id} 已新增 ${result.count} 笔持仓`;
      }
      const result = await api.post<Batch>(`/asset-imports/${action.id}/undo`);
      return `已归档 ${result.eligible.length} 笔` +
        (result.conflicts.length ? `，保留已变动记录 #${result.conflicts.join("、#")}` : "");
    },
    onSuccess: (message) => {
      setNotice(message);
      preview.reset();
      return Promise.all(["asset-imports", "assets", "dashboard", "accounts", "recycle-bin"].map(
        key => client.invalidateQueries({ queryKey: [key] })
      ));
    },
  });
  const data = preview.data;
  const added = data?.details.filter(row => row.status === "new").length ?? 0;
  const errors = data?.details.filter(row => row.status === "error").length ?? 0;
  const busy = preview.isPending || save.isPending;
  return <div className="import-body">
    <div>使用本站导出的持仓 CSV，或<a download="持仓模板.csv" href={"data:text/csv;charset=utf-8," + encodeURIComponent(template)}>下载空白模板</a>。账户名称需与在用账户一致，资产类型填写 cash、fund、stock_us 等，现金单位成本填 1。</div>
    <label>选择 UTF-8 文件并预览
      <input type="file" accept=".csv,text/csv" disabled={busy} onChange={e => {
        const file = e.currentTarget.files?.[0];
        if (!file) return;
        setNotice("");
        save.reset();
        setFilter("all");
        preview.mutate(file);
        e.currentTarget.value = "";
      }} />
    </label>
    {preview.variables && <small>{preview.variables.name} · 预览有效期 15 分钟</small>}
    {preview.isPending && <span role="status">正在检查持仓…</span>}
    {notice && <strong role="status">{notice}</strong>}
    {(preview.error || save.error) && <div className="form-error" role="alert">{(preview.error || save.error)?.message}</div>}
    {data && <>
      <div className="import-summary">
        <strong>新增 {added} · 重复 {data.details.length - added - errors} · 错误 {errors}</strong>
        <select aria-label="筛选预览" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">全部记录</option><option value="new">可新增</option>
          <option value="duplicate">重复</option><option value="error">错误</option>
        </select>
      </div>
      <div className="import-list">{data.details.filter(row => filter === "all" || row.status === filter).map(row =>
        <div key={row.line}>
          <strong>第 {row.line} 行 · {row.account} / {row.code}</strong>
          <span className={row.status === "new" ? "positive" : "negative"}>{row.reason}</span>
          <small>{row.type} · 数量 {row.quantity} · 单位成本 {row.cost} {row.currency}</small>
        </div>)}</div>
      <button className="primary-button" disabled={!added || busy} onClick={() => save.mutate({ token: data.token })}>
        确认新增 {added} 笔，跳过 {data.details.length - added} 笔
      </button>
    </>}
    <strong>我的导入批次</strong>
    {history.isPending && <span>读取中…</span>}
    {history.error && <span role="alert">{history.error.message}</span>}
    {history.data?.length === 0 && <span>暂无可撤销的导入批次</span>}
    {history.data?.map(batch => <div className="import-summary" key={batch.id}>
      <div>#{batch.id} · {batch.username} · {new Date(batch.created.replace(" ", "T")+"Z").toLocaleString("zh-CN")}
        {!!batch.conflicts.length && <div>已变动，将保留 #{batch.conflicts.join("、#")}</div>}
      </div>
      <button className="secondary-button" disabled={busy || !batch.eligible.length} onClick={() => {
        if (window.confirm(`撤销批次 #${batch.id}？将归档其中未变动的 ${batch.eligible.length} 笔持仓。`))
          save.mutate({ id: batch.id });
      }}>撤销 {batch.eligible.length} 笔</button>
    </div>)}
  </div>;
}
