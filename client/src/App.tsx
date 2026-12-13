import { lazy, Suspense, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useMarketTracking } from "./marketSync";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import {
  Check,
  ChevronRight,
  CircleDollarSign,
  Eye,
  EyeOff,
  Gauge,
  Landmark,
  LayoutDashboard,
  Moon,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Sun,
  WalletCards,
} from "lucide-react";
import { api } from "./api";
import { AttentionPanel } from "./attentionPanel";
import type { DashboardData } from "./types";

const loadPages = () => import("./pages");
const AccountsPage = lazy(() =>
  loadPages().then(({ AccountsPage }) => ({ default: AccountsPage })),
);
const AssetsPage = lazy(() =>
  loadPages().then(({ AssetsPage }) => ({ default: AssetsPage })),
);
const StatusPage = lazy(() =>
  loadPages().then(({ StatusPage }) => ({ default: StatusPage })),
);
const TransactionsPage = lazy(() =>
  loadPages().then(({ TransactionsPage }) => ({ default: TransactionsPage })),
);
const AgentPage = lazy(() => import("./agentPage"));

const nav = [
  { label: "总览", mobileLabel: "总览", icon: LayoutDashboard, path: "/" },
  { label: "资产", mobileLabel: "资产", icon: Landmark, path: "/assets" },
  {
    label: "收支记录",
    mobileLabel: "收支",
    icon: WalletCards,
    path: "/transactions",
  },
  { label: "账户", mobileLabel: "账户", icon: CircleDollarSign, path: "/accounts" },
  { label: "数据状态", mobileLabel: "状态", icon: Gauge, path: "/status" },
  { label: "Agent 授权", mobileLabel: "Agent", icon: ShieldCheck, path: "/agent" },
];

function MobileNavigation() {
  return (
    <nav className="mobile-nav" aria-label="移动端导航">
      {nav.filter((item) => item.path !== "/agent").map((item) => (
        <NavLink
          className={({ isActive }) => (isActive ? "active" : "")}
          end={item.path === "/"}
          to={item.path}
          key={item.label}
        >
          <item.icon size={20} aria-hidden="true" />
          <span>{item.mobileLabel}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function App() {
  useMarketTracking(useLocation().pathname === "/status");
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const handleExpiry = () => setExpired(true);
    window.addEventListener("stone-session-expired", handleExpiry);
    return () => window.removeEventListener("stone-session-expired", handleExpiry);
  }, []);
  const hour = new Date().getHours();
  const greeting = hour < 5 || hour >= 19 ? "晚上好" : hour < 11 ? "早上好" : hour < 14 ? "中午好" : "下午好";
  const [theme, setTheme] = useState(
    () => localStorage.getItem("stone-theme") || "light",
  );
  const [privateMode, setPrivateMode] = useState(
    () => localStorage.getItem("stone-private") === "true",
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("stone-theme", theme);
  }, [theme]);
  useEffect(
    () => localStorage.setItem("stone-private", String(privateMode)),
    [privateMode],
  );

  return (
    <div className="app-shell">
      {expired && <div role="alert" className="session-expired">
        登录已过期。请先保留未提交的内容。
        <button onClick={()=>window.location.reload()}>返回当前页重新登录</button>
      </div>}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">S</div>
          <div>
            <strong>Stone Wealth</strong>
            <span>家庭财务中心</span>
          </div>
        </div>
        <nav className="side-nav" aria-label="主导航">
          {nav.map((item) => (
            <NavLink
              className={({ isActive }) => (isActive ? "active" : "")}
              end={item.path === "/"}
              to={item.path}
              key={item.label}
            >
              <item.icon size={19} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="user-avatar">
            {(window.__USER__?.username || "L").slice(0, 1).toUpperCase()}
          </div>
          <div>
            <strong>{window.__USER__?.username || "本地预览"}</strong>
            <span>家庭成员 · 可编辑</span>
          </div>
          <Settings2 size={17} />
        </div>
      </aside>
      <main className="main-content">
        <header className="topbar">
          <div>
            <span className="eyebrow">家庭财务驾驶舱</span>
            <h1>{greeting}，欢迎回家</h1>
          </div>
          <div className="top-actions">
            <NavLink
              className={({ isActive }) => `icon-button agent-access-button${isActive ? " active" : ""}`}
              aria-label="Agent 授权"
              title="Agent 授权"
              to="/agent"
            >
              <ShieldCheck aria-hidden="true" />
            </NavLink>
            <button
              className="icon-button"
              aria-label="隐私模式"
              onClick={() => setPrivateMode(!privateMode)}
            >
              {privateMode ? <EyeOff /> : <Eye />}
            </button>
            <button
              className="icon-button"
              aria-label="切换主题"
              onClick={() => setTheme(theme === "light" ? "dark" : "light")}
            >
              {theme === "light" ? <Moon /> : <Sun />}
            </button>
          </div>
        </header>
        <Suspense fallback={<div className="state-card" role="status">正在加载页面…</div>}>
          <Routes>
            <Route path="/" element={<Dashboard privateMode={privateMode} />} />
            <Route
              path="/assets"
              element={<AssetsPage privateMode={privateMode} />}
            />
            <Route
              path="/transactions"
              element={<TransactionsPage privateMode={privateMode} />}
            />
            <Route
              path="/accounts"
              element={<AccountsPage privateMode={privateMode} />}
            />
            <Route path="/status" element={<StatusPage privateMode={privateMode} />} />
            <Route path="/agent" element={<AgentPage privateMode={privateMode} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>
      <MobileNavigation />
    </div>
  );
}

function Dashboard({ privateMode }: { privateMode: boolean }) {
  const query = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.get<DashboardData>("/dashboard"),
  });
  const data = query.data;
  const accountsQuery = useQuery({
    queryKey: ["accounts"],
    queryFn: () => api.get<Array<{ id: number }>>("/accounts"),
    enabled: data?.totals.assetCount === 0,
  });

  const currency = (value: number, compact = false, currencyCode = "CNY") =>
    privateMode
      ? "••••••"
      : new Intl.NumberFormat("zh-CN", {
          style: "currency",
          currency: currencyCode,
          maximumFractionDigits: compact ? 0 : 2,
          notation:
            compact && Math.abs(value) >= 1_000_000 ? "compact" : "standard",
        }).format(value || 0);

  if (query.isLoading) return <DashboardSkeleton />;
  if (query.isError || !data)
    return (
      <div className="page-stack">
      <AttentionPanel privateMode={privateMode} />
      <div className="state-card">
        <strong>暂时无法加载数据</strong>
        <span>{query.error?.message}</span>
        <button onClick={() => query.refetch()}>重新加载</button>
      </div>
      </div>
    );

  if (data.totals.assetCount === 0 && accountsQuery.isPending)
    return <DashboardSkeleton />;
  if (data.totals.assetCount === 0 && accountsQuery.isError)
    return (
      <div className="state-card">
        <strong>暂时无法读取账户</strong>
        <span>{accountsQuery.error.message}</span>
        <button onClick={() => accountsQuery.refetch()}>重新加载</button>
      </div>
    );

  if (data.totals.assetCount === 0) {
    const hasAccount = (accountsQuery.data?.length || 0) > 0;
    return (
      <section className="first-use-panel" aria-labelledby="first-use-title">
        <span className="first-use-eyebrow">建立你的家庭资产台账</span>
        <h2 id="first-use-title">
          {hasAccount ? "账户已准备好，录入第一项资产" : "先添加一个账户，再录入资产"}
        </h2>
        <p>
          {hasAccount
            ? "可以从一笔现金、基金或股票开始。保存后，总览会根据真实记录生成。"
            : "账户代表资产所在的位置，例如银行、支付宝或证券平台。这里暂时没有资产记录。"}
        </p>
        <div className="first-use-steps" aria-label="首次使用步骤">
          <div className={hasAccount ? "done" : "current"}>
            <b>{hasAccount ? <Check size={16} aria-label="已完成" /> : "1"}</b>
            <strong>添加账户</strong>
            <span>填写平台或子账户名称</span>
          </div>
          <div className={hasAccount ? "current" : "upcoming"}>
            <b>2</b>
            <strong>录入第一项资产</strong>
            <span>填写数量、成本和币种</span>
          </div>
        </div>
        <NavLink className="primary-button" to={hasAccount ? "/assets" : "/accounts"}>
          {hasAccount ? "去添加资产" : "去添加账户"}
          <ChevronRight size={16} aria-hidden="true" />
        </NavLink>
      </section>
    );
  }

  const classCards = ["cash", "fund", "stock", "alternative"].map(
    (code) =>
      data.allocations.byClass.find((item) => item.code === code) || {
        code,
        label: (
          {
            cash: "现金",
            fund: "基金",
            stock: "股票",
            alternative: "另类资产",
          } as Record<string, string>
        )[code],
        valueCny: 0,
        percent: 0,
        count: 0,
      },
  );
  const unclassified = data.allocations.byClass.find(
    (item) => item.code === "unclassified",
  );
  return (
    <div className="dashboard-grid">
      <section className="hero-card">
        <div className="hero-head">
          <div>
            <span>家庭总资产</span>
            <strong>{currency(data.totals.marketValueCny)}</strong>
            <small className="hero-data-note">
              页面生成于 {new Date(data.asOf).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}
              {" · "}{data.freshness.staleCount} 项行情待关注
            </small>
          </div>
          <span className="live-pill">
            <i /> CNY 基准
          </span>
        </div>
        <div className="hero-metrics">
          <div>
            <span>资产项目</span>
            <strong>{data.totals.assetCount}</strong>
          </div>
          <div>
            <span>账户平台</span>
            <strong>{data.totals.accountCount}</strong>
          </div>
          <div>
            <span>待分类资产</span>
            <strong>{currency(unclassified?.valueCny || 0)}</strong>
          </div>
        </div>
      </section>

      <div className="dashboard-attention"><AttentionPanel privateMode={privateMode} /></div>
      <section className="asset-class-grid">
        {classCards.map((item, index) => (
          <article
            className={`class-card ${item.code === "fund" || item.code === "stock" ? "with-profit" : ""}`}
            key={String(item.code)}
          >
            <div className={`class-icon tone-${index}`}>
              <span />
            </div>
            <div>
              <span>{item.label}</span>
              <strong>{currency(item.valueCny, true)}</strong>
              {(item.code === "fund" || item.code === "stock") && (
                <small
                  className={(item.profitCny || 0) >= 0 ? "positive" : "negative"}
                >
                  持有盈亏 {currency(item.profitCny || 0)} · {Number(item.profitPercent || 0).toFixed(1)}%
                </small>
              )}
            </div>
            <small className="class-share">{item.percent.toFixed(1)}%</small>
          </article>
        ))}
      </section>

      <section className="panel allocation-panel">
        <PanelTitle title="资产配置" subtitle="按资产类别" />
        <div className="allocation-content">
          <div className="donut-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.allocations.byClass.filter((x) => x.valueCny > 0)}
                  dataKey="valueCny"
                  innerRadius={54}
                  outerRadius={76}
                  paddingAngle={3}
                  stroke="none"
                >
                  {data.allocations.byClass.map((entry) => (
                    <Cell
                      key={String(entry.code)}
                      fill={entry.color || "#64748b"}
                    />
                  ))}
                </Pie>
                <Tooltip formatter={(value) => currency(Number(value))} />
              </PieChart>
            </ResponsiveContainer>
            <div>
              <strong>{privateMode ? "••" : "100"}</strong>
              <span>%</span>
            </div>
          </div>
          <div className="allocation-list">
            {data.allocations.byClass.map((item) => (
              <div key={String(item.code)}>
                <i style={{ background: item.color }} />
                <span>{item.label}</span>
                <strong>{item.percent.toFixed(1)}%</strong>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="panel account-panel">
        <PanelTitle title="主要账户" subtitle="按市值排序" />
        <div className="account-list">
          {data.topAccounts.slice(0, 5).map((item, index) => (
            <div key={String(item.code)}>
              <span className="account-rank">{index + 1}</span>
              <div>
                <strong>{item.label}</strong>
                <small>{item.count} 项资产</small>
              </div>
              <span>{currency(item.valueCny, true)}</span>
            </div>
          ))}
        </div>
      </section>

      <div className="data-note">
        <RefreshCw size={14} />
        <span>
          {data.freshness.market.state === "error"
            ? "行情或汇率更新有异常"
            : data.freshness.staleCount
            ? `${data.freshness.staleCount} 项行情需要更新`
            : "行情暂无待更新项"}{" "}
          · 页面生成于{" "}
          {new Date(data.asOf).toLocaleTimeString("zh-CN", {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
      </div>
    </div>
  );
}

function PanelTitle({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="panel-title">
      <div>
        <h2>{title}</h2>
        {subtitle && <span>{subtitle}</span>}
      </div>
      {action}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="dashboard-grid skeleton-grid">
      {Array.from({ length: 8 }).map((_, i) => (
        <div className="skeleton" key={i} />
      ))}
    </div>
  );
}

export default App;
