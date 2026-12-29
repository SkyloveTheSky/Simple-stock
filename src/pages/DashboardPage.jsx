import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatDate, formatMoney, formatQty, MOVEMENT_LABELS } from "../api.js";
import Banner from "../components/Banner.jsx";
import {
  CategoryValueChart,
  MovementsChart,
  StockStatusChart,
} from "../components/Charts.jsx";

export default function DashboardPage({ auth }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/api/dashboard")
      .then(setData)
      .catch((err) => setError(err.message));
  }, []);

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Tableau de bord</h1>
        </div>
      </header>
      <Banner error={error} />
      {data && (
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
