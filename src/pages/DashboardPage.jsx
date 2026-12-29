import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, formatDate, formatMoney, formatQty, MOVEMENT_LABELS } from "../api.js";
import Banner from "../components/Banner.jsx";
import {
  CategoryValueChart,
  MovementsChart,
  StockStatusChart,
} from "../components/Charts.jsx";

function MagasinierHome({ auth, data }) {
  const navigate = useNavigate();
  const [scan, setScan] = useState("");
  const [scanError, setScanError] = useState("");

  async function submitScan(event) {
    event.preventDefault();
    const code = scan.trim();
    if (!code) return;
    setScanError("");
    try {
      const product = await api(`/api/products/lookup?code=${encodeURIComponent(code)}`);
      navigate(`/articles/${product.id}`);
    } catch (err) {
      setScanError(err.message);
    }
  }

  return (
    <>
      <div className="stats">
        <article>
          <small>Alertes</small>
          <strong>{data.alertCount}</strong>
        </article>
        <article>
          <small>Ruptures</small>
          <strong>{data.ruptureCount}</strong>
        </article>
        <article>
          <small>Bons en brouillon</small>
          <strong>{data.draftDocuments || 0}</strong>
        </article>
        <article>
          <small>Inventaire</small>
          <strong>{data.openInventory ? data.openInventory.code : "Aucun"}</strong>
        </article>
      </div>
      <form className="panel inline-form" onSubmit={submitScan}>
        <label>
          Scan ou référence
          <input
            value={scan}
            onChange={(e) => setScan(e.target.value)}
            placeholder="Douchette USB ou saisie clavier"
            autoFocus
            autoComplete="off"
          />
        </label>
        <button className="btn primary">Ouvrir l’article</button>
      </form>
      {scanError && <div className="banner error">{scanError}</div>}
      <div className="actions" style={{ marginBottom: 10 }}>
        <Link className="btn primary" to="/bons">
          Bons
        </Link>
        <Link className="btn" to="/mouvements">
          Mouvements
        </Link>
        <Link className="btn" to="/inventaires">
          Inventaires
        </Link>
        <Link className="btn" to="/stock">
          Stock actuel
        </Link>
      </div>
      {data.openInventory && (
        <div className="banner">
          Inventaire en cours :{" "}
          <Link to={`/inventaires/${data.openInventory.id}`}>
            {data.openInventory.code} — {data.openInventory.name}
          </Link>
          {" "}
          ({data.openInventory.countedCount}/{data.openInventory.lineCount} comptés)
        </div>
      )}
      <div className="split">
        <div className="panel">
          <div className="panel-head">
            <h2>Alertes et ruptures</h2>
            <Link to="/alertes">Tout voir</Link>
          </div>
          <table>
            <thead>
              <tr>
                <th>Article</th>
                <th>Emplacement</th>
                <th>Stock</th>
                {auth.canMove && <th></th>}
              </tr>
            </thead>
            <tbody>
              {(data.alerts || []).length === 0 && (
                <tr>
                  <td colSpan="4">Aucune alerte.</td>
                </tr>
              )}
              {(data.alerts || []).map((item) => (
                <tr key={item.id}>
                  <td>
                    <Link to={`/articles/${item.id}`}>{item.name}</Link>
                  </td>
                  <td>{item.location || "—"}</td>
                  <td>{formatQty(item.quantity, item.unit)}</td>
                  {auth.canMove && (
                    <td className="actions">
                      <Link className="btn" to={`/mouvements?article=${item.id}&type=entree`}>
                        Entrée
                      </Link>
                      <Link className="btn" to={`/mouvements?article=${item.id}&type=sortie`}>
                        Sortie
                      </Link>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="panel">
          <div className="panel-head">
            <h2>Derniers mouvements</h2>
            <Link to="/historique">Tout voir</Link>
          </div>
          <table>
            <thead>
              <tr>
                <th>Article</th>
                <th>Type</th>
                <th>Après</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {data.recentMovements.length === 0 && (
                <tr>
                  <td colSpan="4">Aucun mouvement pour le moment.</td>
                </tr>
              )}
              {data.recentMovements.map((item) => (
                <tr key={item.id}>
                  <td>{item.productName}</td>
                  <td>{MOVEMENT_LABELS[item.type]}</td>
                  <td>{formatQty(item.quantityAfter, item.unit)}</td>
                  <td>{formatDate(item.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

export default function DashboardPage({ auth }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/api/dashboard")
      .then(setData)
      .catch((err) => setError(err.message));
  }, []);

  const magasinierHome = auth.user?.role === "magasinier";

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>{magasinierHome ? "Accueil magasin" : "Tableau de bord"}</h1>
        </div>
      </header>
      <Banner error={error} />
      {data && magasinierHome && <MagasinierHome auth={auth} data={data} />}
      {data && !magasinierHome && (
        <>
          {data.openInventory && (
            <div className="banner">
              Inventaire en cours :{" "}
              <Link to={`/inventaires/${data.openInventory.id}`}>
                {data.openInventory.code} — {data.openInventory.name}
              </Link>
              {" "}
              ({data.openInventory.countedCount}/{data.openInventory.lineCount} comptés)
            </div>
          )}
          <div className="stats">
            <article>
              <small>Articles</small>
              <strong>{data.productCount}</strong>
            </article>
            <article>
              <small>Catégories</small>
              <strong>{data.categoryCount}</strong>
            </article>
            <article>
              <small>Alertes</small>
              <strong>{data.alertCount}</strong>
            </article>
            <article>
              <small>Ruptures</small>
              <strong>{data.ruptureCount}</strong>
            </article>
            <article>
              <small>Valeur du stock</small>
              <strong>{formatMoney(data.stockValue, data.currency || auth.currency)}</strong>
            </article>
          </div>
          <div className="charts">
            <div className="panel">
              <div className="panel-head">
                <h2>Valeur par catégorie</h2>
              </div>
              <CategoryValueChart
                items={data.valueByCategory || []}
                currency={data.currency || auth.currency}
              />
            </div>
            <div className="panel">
              <div className="panel-head">
                <h2>Mouvements sur 30 jours</h2>
              </div>
              <MovementsChart days={data.movements30Days || []} />
            </div>
            <div className="panel">
              <div className="panel-head">
                <h2>État du stock</h2>
                <Link to="/stock">Stock actuel</Link>
              </div>
              <StockStatusChart
                status={data.stockStatus || { ok: 0, alert: 0, rupture: 0 }}
                total={data.productCount}
              />
            </div>
          </div>
          <div className="split">
            <div className="panel">
              <div className="panel-head">
                <h2>Derniers mouvements</h2>
                <Link to="/historique">Tout voir</Link>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Article</th>
                    <th>Type</th>
                    <th>Quantité</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentMovements.length === 0 && (
                    <tr>
                      <td colSpan="4">Aucun mouvement pour le moment.</td>
                    </tr>
                  )}
                  {data.recentMovements.map((item) => (
                    <tr key={item.id}>
                      <td>{item.productName}</td>
                      <td>{MOVEMENT_LABELS[item.type]}</td>
                      <td>{formatQty(item.quantityAfter, item.unit)}</td>
                      <td>{formatDate(item.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="panel">
              <div className="panel-head">
                <h2>Sous le seuil</h2>
                <Link to="/alertes">Alertes</Link>
              </div>
              <ul className="alert-list">
                {data.alerts.length === 0 && <li>Aucune alerte.</li>}
                {data.alerts.map((item) => (
                  <li key={item.id}>
                    <Link to={`/articles/${item.id}`}>{item.name}</Link>
                    <span>
                      {formatQty(item.quantity, item.unit)} / seuil {item.alertThreshold}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
