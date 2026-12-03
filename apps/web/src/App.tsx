
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Users,
  BarChart3,
  Settings,
  Bell,
  Search,
  Plus,
  TrendingUp,
  IndianRupee,
  AlertTriangle,
  Receipt,
  ArrowUpRight,
} from "lucide-react";

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

import "./App.css";

const salesData = [
  { day: "Mon", sales: 12000 },
  { day: "Tue", sales: 18000 },
  { day: "Wed", sales: 15000 },
  { day: "Thu", sales: 24000 },
  { day: "Fri", sales: 21000 },
  { day: "Sat", sales: 32000 },
  { day: "Sun", sales: 28000 },
];

const transactions = [
  { id: "#INV-1024", customer: "Rahul Kumar", amount: "₹2,450", status: "Paid" },
  { id: "#INV-1023", customer: "Priya Sharma", amount: "₹1,280", status: "Paid" },
  { id: "#INV-1022", customer: "Amit Verma", amount: "₹890", status: "Pending" },
];

function App() {
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo">S</div>
          <div>
            <h2>Smart Dukaan</h2>
            <span>SHOP MANAGEMENT</span>
          </div>
        </div>

        <p className="nav-label">MENU</p>

        <nav>
          <a className="nav-item active"><LayoutDashboard /> Dashboard</a>
          <a className="nav-item"><ShoppingCart /> Billing / POS</a>
          <a className="nav-item"><Package /> Products</a>
          <a className="nav-item"><Users /> Customers</a>
          <a className="nav-item"><Receipt /> Transactions</a>
          <a className="nav-item"><BarChart3 /> Reports & Analytics</a>
        </nav>

        <div className="sidebar-bottom">
          <a className="nav-item"><Settings /> Settings</a>
          <div className="shop-profile">
            <div className="avatar">SD</div>
            <div>
              <strong>My Smart Store</strong>
              <span>Administrator</span>
            </div>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <h1>Dashboard</h1>
            <p>Welcome back! Here's what's happening today.</p>
          </div>

          <div className="top-actions">
            <button className="icon-btn" aria-label="Search"><Search /></button>
            <button className="icon-btn notification" aria-label="Notifications">
              <Bell />
            </button>
            <button className="profile-btn">SD</button>
          </div>
        </header>

        <section className="welcome-banner">
          <div>
            <span className="eyebrow">YOUR BUSINESS OVERVIEW</span>
            <h2>Grow your business smarter.</h2>
            <p>Manage sales, inventory and customers in one place.</p>
          </div>
          <button className="primary-btn">
            <Plus size={18} /> New Sale
          </button>
        </section>

        <section className="stats-grid">
          <StatCard title="Today's Sales" value="₹24,580" change="+12.8%" icon={<IndianRupee />} />
          <StatCard title="Total Orders" value="156" change="+8.2%" icon={<ShoppingCart />} />
          <StatCard title="Total Products" value="1,248" change="+4.5%" icon={<Package />} />
          <StatCard title="Low Stock Items" value="12" change="Needs attention" icon={<AlertTriangle />} warning />
        </section>

        <section className="content-grid">
          <div className="panel sales-panel">
            <div className="panel-heading">
              <div>
                <h3>Sales Overview</h3>
                <p>Your weekly sales performance</p>
              </div>
              <select aria-label="Sales period">
                <option>This Week</option>
                <option>This Month</option>
              </select>
            </div>

            <div className="chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={salesData}>
                  <defs>
                    <linearGradient id="salesGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10a477" stopOpacity={0.25} />
                      <stop offset="100%" stopColor="#10a477" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf0ee" />
                  <XAxis dataKey="day" axisLine={false} tickLine={false} />
                  <Tooltip formatter={(value) => [`₹${value}`, "Sales"]} />
                  <Area type="monotone" dataKey="sales" stroke="#07966b" strokeWidth={3} fill="url(#salesGradient)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="panel quick-panel">
            <h3>Quick Actions</h3>
            <p>Manage your store quickly.</p>
            <QuickAction icon={<Plus />} title="Add Product" />
            <QuickAction icon={<ShoppingCart />} title="Create New Sale" />
            <QuickAction icon={<Users />} title="Add Customer" />
            <QuickAction icon={<BarChart3 />} title="View Reports" />
          </div>
        </section>

        <section className="panel transactions-panel">
          <div className="panel-heading">
            <div>
              <h3>Recent Transactions</h3>
              <p>Your latest customer orders</p>
            </div>
            <button className="text-btn">View all <ArrowUpRight size={15} /></button>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Invoice ID</th>
                  <th>Customer</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((item) => (
                  <tr key={item.id}>
                    <td>{item.id}</td>
                    <td>{item.customer}</td>
                    <td>{item.amount}</td>
                    <td>
                      <span className={`status ${item.status.toLowerCase()}`}>
                        {item.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <footer>© 2026 Smart Dukaan. Built for smarter businesses.</footer>
      </main>
    </div>
  );
}

function StatCard({ title, value, change, icon, warning }: {
  title: string;
  value: string;
  change: string;
  icon: React.ReactNode;
  warning?: boolean;
}) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${warning ? "warning" : ""}`}>{icon}</div>
      <p>{title}</p>
      <h2>{value}</h2>
      <span className={warning ? "warning-text" : "positive"}>
        {!warning && <TrendingUp size={14} />} {change}
      </span>
    </div>
  );
}

function QuickAction({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <button className="quick-action">
      <span>{icon}</span>
      <strong>{title}</strong>
      <ArrowUpRight size={16} />
    </button>
  );
}

export default App;
