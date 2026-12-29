import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatMoney, formatQty } from "../api.js";
import Banner from "../components/Banner.jsx";

function statusOf(item) {
  if (Number(item.quantity) <= 0) return { key: "rupture", label: "Rupture", className: "bad" };
  if (item.lowStock) return { key: "alerte", label: "Alerte", className: "warn" };
  return { key: "ok", label: "OK", className: "ok" };
}

const EMPTY_FILTERS = { q: "", categoryId: "", status: "" };

export default function StockPage({ auth }) {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [applied, setApplied] = useState(EMPTY_FILTERS);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api("/api/stock"), api("/api/categories")])
      .then(([stock, cats]) => {
        setItems(stock);
        setCategories(cats);
      })
      .catch((err) => setError(err.message));
  }, []);

  function update(key, value) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  const visible = useMemo(() => {
    const query = applied.q.trim().toLowerCase();
    return items.filter((item) => {
      if (query) {
        const haystack = `${item.reference} ${item.name}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      if (applied.categoryId === "none" && item.categoryId) return false;
      if (applied.categoryId && applied.categoryId !== "none" && String(item.categoryId) !== applied.categoryId) {
        return false;
      }
      if (applied.status && statusOf(item).key !== applied.status) return false;
      return true;
    });
  }, [items, applied]);

  const totalValue = visible.reduce((sum, item) => sum + Number(item.stockValue || 0), 0);
  const hasFilter = Boolean(applied.q.trim() || applied.categoryId || applied.status);

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Stock actuel</h1>
        </div>
      </header>
      <Banner error={error} />
      <form
        className="panel inline-form"
        onSubmit={(event) => {
          event.preventDefault();
          setApplied(filters);
        }}
      >
        <label>
          Recherche
          <input
            value={filters.q}
            onChange={(e) => update("q", e.target.value)}
            placeholder="Référence ou nom"
          />
        </label>
        <label>
          Catégorie
          <select value={filters.categoryId} onChange={(e) => update("categoryId", e.target.value)}>
            <option value="">Toutes</option>
            <option value="none">Sans catégorie</option>
            {categories.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Statut
          <select value={filters.status} onChange={(e) => update("status", e.target.value)}>
            <option value="">Tous</option>
            <option value="ok">OK</option>
            <option value="alerte">Alerte</option>
            <option value="rupture">Rupture</option>
          </select>
        </label>
        <button className="btn">Filtrer</button>
      </form>
      <p className="muted">
        {visible.length} article{visible.length > 1 ? "s" : ""}
        {" — "}
        Valeur du stock : {formatMoney(totalValue, auth.currency)}
      </p>
      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>Référence</th>
              <th>Article</th>
              <th>Catégorie</th>
              <th>Quantité</th>
              <th>Prix unitaire</th>
              <th>Valeur</th>
              <th>Seuil</th>
              <th>Statut</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr>
                <td colSpan="8">
                  {items.length === 0
                    ? "Aucun article dans le catalogue."
                    : hasFilter
                      ? "Aucun article ne correspond au filtre."
                      : "Aucun article dans le catalogue."}
                </td>
              </tr>
            )}
            {visible.map((item) => {
              const status = statusOf(item);
              return (
                <tr key={item.id}>
                  <td>{item.reference}</td>
                  <td>
                    <Link to={`/articles/${item.id}`}>{item.name}</Link>
                  </td>
                  <td>{item.categoryName || "—"}</td>
                  <td>{formatQty(item.quantity, item.unit)}</td>
                  <td>{formatMoney(item.unitPrice, auth.currency)}</td>
                  <td>{formatMoney(item.stockValue, auth.currency)}</td>
                  <td>{item.alertThreshold}</td>
                  <td>
                    <span className={`pill ${status.className}`}>{status.label}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
