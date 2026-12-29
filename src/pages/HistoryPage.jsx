import { useEffect, useState } from "react";
import { api, formatDate, formatQty, MOVEMENT_LABELS } from "../api.js";
import Banner from "../components/Banner.jsx";

export default function HistoryPage() {
  const [items, setItems] = useState([]);
  const [products, setProducts] = useState([]);
  const [filters, setFilters] = useState({
    productId: "",
    type: "",
    from: "",
    to: "",
  });
  const [error, setError] = useState("");

  async function load(next = filters) {
    const params = new URLSearchParams();
    Object.entries(next).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    setItems(await api(`/api/movements?${params.toString()}`));
  }

  useEffect(() => {
    Promise.all([load(), api("/api/products").then(setProducts)]).catch((err) =>
      setError(err.message)
    );
  }, []);

  function update(key, value) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Historique</h1>
        </div>
      </header>
      <Banner error={error} />
      <form
        className="panel inline-form"
        onSubmit={(event) => {
          event.preventDefault();
          load().catch((err) => setError(err.message));
        }}
      >
        <label>
          Article
          <select value={filters.productId} onChange={(e) => update("productId", e.target.value)}>
            <option value="">Tous</option>
            {products.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Type
          <select value={filters.type} onChange={(e) => update("type", e.target.value)}>
            <option value="">Tous</option>
            <option value="entree">Entrée</option>
            <option value="sortie">Sortie</option>
            <option value="ajustement">Ajustement</option>
          </select>
        </label>
        <label>
          Du
          <input type="date" value={filters.from} onChange={(e) => update("from", e.target.value)} />
        </label>
        <label>
          Au
          <input type="date" value={filters.to} onChange={(e) => update("to", e.target.value)} />
        </label>
        <button className="btn">Filtrer</button>
      </form>
      <p className="muted">{items.length} mouvement{items.length > 1 ? "s" : ""}</p>
      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Article</th>
              <th>Type</th>
              <th>Avant</th>
              <th>Après</th>
              <th>Motif</th>
              <th>Utilisateur</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan="7">Aucun mouvement.</td>
              </tr>
            )}
            {items.map((item) => (
              <tr key={item.id}>
                <td>{formatDate(item.createdAt)}</td>
                <td>
                  {item.reference} — {item.productName}
                </td>
                <td>{MOVEMENT_LABELS[item.type]}</td>
                <td>{formatQty(item.quantityBefore, item.unit)}</td>
                <td>{formatQty(item.quantityAfter, item.unit)}</td>
                <td>{item.reason || "—"}</td>
                <td>{item.userName}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
