import { useEffect, useMemo, useState } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { api, getToken, setToken } from "./api.js";
import Layout from "./components/Layout.jsx";
import FirstAdminPage from "./pages/FirstAdminPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import StockPage from "./pages/StockPage.jsx";
import ProductsPage from "./pages/ProductsPage.jsx";
import ProductDetailPage from "./pages/ProductDetailPage.jsx";
import CategoriesPage from "./pages/CategoriesPage.jsx";
import MovementsPage from "./pages/MovementsPage.jsx";
import HistoryPage from "./pages/HistoryPage.jsx";
import AlertsPage from "./pages/AlertsPage.jsx";
import InventoriesPage from "./pages/InventoriesPage.jsx";
import InventoryDetailPage from "./pages/InventoryDetailPage.jsx";
import UsersPage from "./pages/UsersPage.jsx";
import AuditPage from "./pages/AuditPage.jsx";
import SettingsPage from "./pages/SettingsPage.jsx";
import TransferPage from "./pages/TransferPage.jsx";
import DocumentsPage from "./pages/DocumentsPage.jsx";
import DocumentDetailPage from "./pages/DocumentDetailPage.jsx";

function MenuBridge() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!window.stockApp?.onNavigate) return undefined;
    return window.stockApp.onNavigate((route) => navigate(route));
  }, [navigate]);
  return null;
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [needsAdmin, setNeedsAdmin] = useState(false);
  const [user, setUser] = useState(null);
  const [organizationName, setOrganizationName] = useState("Simple-stock");
  const [currency, setCurrency] = useState("MGA");
  const [bootError, setBootError] = useState("");

  async function refreshSession() {
    const health = await api("/api/health");
    setOrganizationName(health.organizationName || "Simple-stock");
    setCurrency(health.currency || "MGA");
    setNeedsAdmin(Boolean(health.needsAdmin));
    if (health.needsAdmin) {
      setUser(null);
      return;
    }
    if (!getToken()) {
      setUser(null);
      return;
    }
    try {
      const me = await api("/api/auth/me");
      setUser(me.user);
      setOrganizationName(me.organizationName || health.organizationName);
      setCurrency(me.currency || health.currency || "MGA");
    } catch {
      setToken(null);
      setUser(null);
    }
  }

  async function boot() {
    setBooting(true);
    setBootError("");
    try {
      await refreshSession();
    } catch (error) {
      setBootError(error.message);
    } finally {
      setBooting(false);
    }
  }

  useEffect(() => {
    boot();
  }, []);

  const auth = useMemo(
    () => ({
      user,
      organizationName,
      currency,
      isAdmin: user?.role === "admin",
      canMove: user?.role === "admin" || user?.role === "magasinier",
      async login(username, password) {
        const result = await api("/api/auth/login", {
          method: "POST",
          body: { username, password },
        });
        setToken(result.token);
        setUser(result.user);
        setNeedsAdmin(false);
      },
      async logout() {
        try {
          await api("/api/auth/logout", { method: "POST" });
        } catch {
          /* ignore */
        }
        setToken(null);
        setUser(null);
      },
      async completeAdmin(payload) {
        const result = await api("/api/setup/admin", {
          method: "POST",
          body: payload,
        });
        setToken(result.token);
        setUser(result.user);
        setNeedsAdmin(false);
        setOrganizationName(payload.organizationName || organizationName);
      },
    }),
    [user, organizationName, currency]
  );

  if (booting) {
    return (
      <div className="splash">
        <p>Ouverture de Simple-stock…</p>
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="auth-screen">
        <div className="auth-card">
          <h1>Application indisponible</h1>
          <p className="muted">{bootError}</p>
          <button className="btn primary" onClick={boot}>
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  if (needsAdmin) {
    return <FirstAdminPage onCreated={auth.completeAdmin} organizationName={organizationName} />;
  }

  if (!user) {
    return <LoginPage organizationName={organizationName} onLogin={auth.login} />;
  }

  return (
    <Layout auth={auth}>
      <MenuBridge />
      <Routes>
        <Route path="/" element={<DashboardPage auth={auth} />} />
        <Route path="/stock" element={<StockPage auth={auth} />} />
        <Route path="/articles" element={<ProductsPage auth={auth} />} />
        <Route path="/articles/:id" element={<ProductDetailPage auth={auth} />} />
        <Route path="/categories" element={<CategoriesPage auth={auth} />} />
        <Route path="/mouvements" element={<MovementsPage auth={auth} />} />
        <Route path="/bons" element={<DocumentsPage auth={auth} />} />
        <Route path="/bons/:id" element={<DocumentDetailPage auth={auth} />} />
        <Route path="/inventaires" element={<InventoriesPage auth={auth} />} />
        <Route path="/inventaires/:id" element={<InventoryDetailPage auth={auth} />} />
        <Route path="/historique" element={<HistoryPage />} />
        <Route path="/alertes" element={<AlertsPage auth={auth} />} />
        <Route path="/donnees" element={<TransferPage auth={auth} />} />
        <Route
          path="/utilisateurs"
          element={auth.isAdmin ? <UsersPage /> : <Navigate to="/" replace />}
        />
        <Route
          path="/journal"
          element={auth.isAdmin ? <AuditPage /> : <Navigate to="/" replace />}
        />
        <Route
          path="/parametres"
          element={
            auth.isAdmin ? (
              <SettingsPage
                onReload={boot}
                onRestored={() => {
                  setToken(null);
                  setUser(null);
                }}
              />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
