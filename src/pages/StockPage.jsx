import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatMoney, formatQty } from "../api.js";
import Banner from "../components/Banner.jsx";
import { printPage } from "../print.js";

function statusOf(item) {
  if (Number(item.quantity) <= 0) return { key: "rupture", label: "Rupture", className: "bad" };
  if (item.lowStock) return { key: "alerte", label: "Alerte", className: "warn" };
  return { key: "ok", label: "OK", className: "ok" };
}

const EMPTY_FILTERS = { q: "", categoryId: "", status: "", location: "" };

export default function StockPage({ auth }) {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [locations, setLocations] = useState([]);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [applied, setApplied] = useState(EMPTY_FILTERS);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api("/api/stock"), api("/api/categories"), api("/api/locations")])
      .then(([stock, cats, places]) => {
        setItems(stock);
        setCategories(cats);
        setLocations(places);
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
        const haystack = `${item.reference} ${item.name} ${item.barcode || ""} ${item.location || ""}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      if (applied.categoryId === "none" && item.categoryId) return false;
      if (applied.categoryId && applied.categoryId !== "none" && String(item.categoryId) !== applied.categoryId) {
        return false;
      }
      if (applied.status && statusOf(item).key !== applied.status) return false;
      if (applied.location === "none" && item.location) return false;
      if (applied.location && applied.location !== "none" && item.location !== applied.location) {
        return false;
      }
      return true;
    });
  }, [items, applied]);

  const totalValue = visible.reduce((sum, item) => sum + Number(item.stockValue || 0), 0);
  const hasFilter = Boolean(applied.q.trim() || applied.categoryId || applied.status || applied.location);

  return (
    <section className="print-area">
      <header className="page-head">
        <div>
          <h1>Stock actuel</h1>
        </div>
        <button type="button" className="btn no-print" onClick={printPage}>
          Imprimer la liste
        </button>
      </header>
      <Banner error={error} />
      <form
        className="panel inline-form no-print"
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
            placeholder="Référence, nom, code-barres ou emplacement"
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
          Emplacement
          <select value={filters.location} onChange={(e) => update("location", e.target.value)}>
            <option value="">Tous</option>
            <option value="none">Sans emplacement</option>
            {locations.map((item) => (
              <option key={item} value={item}>
                {item}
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
              {auth.canMove && <th className="no-print">Actions</th>}
              <th>Catégorie</th>
              <th>Emplacement</th>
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
                <td colSpan={auth.canMove ? 10 : 9}>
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
                  {auth.canMove && (
                    <td className="actions no-print">
                      <Link className="btn" to={`/mouvements?article=${item.id}&type=entree`}>
                        Entrée
                      </Link>
                      <Link className="btn" to={`/mouvements?article=${item.id}&type=sortie`}>
                        Sortie
                      </Link>
                    </td>
                  )}
                  <td>{item.categoryName || "—"}</td>
                  <td>{item.location || "—"}</td>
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
