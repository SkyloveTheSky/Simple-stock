import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, formatDate } from "../api.js";
import Banner from "../components/Banner.jsx";

const STATUS_LABELS = {
  en_cours: "En cours",
  valide: "Validé",
  annule: "Annulé",
};

function statusClass(status) {
  if (status === "valide") return "ok";
  if (status === "annule") return "bad";
  return "warn";
}

export default function InventoriesPage({ auth }) {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [openInventory, setOpenInventory] = useState(null);
  const [status, setStatus] = useState("");
  const [form, setForm] = useState({ name: "", categoryId: "", notes: "" });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load(nextStatus = status) {
    const params = new URLSearchParams();
    if (nextStatus) params.set("status", nextStatus);
    const [inventories, cats, open] = await Promise.all([
      api(`/api/inventories?${params.toString()}`),
      api("/api/categories"),
      api("/api/inventories/open"),
    ]);
    setItems(inventories);
    setCategories(cats);
    setOpenInventory(open);
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    try {
      const created = await api("/api/inventories", {
        method: "POST",
        body: {
          name: form.name,
          categoryId: form.categoryId || null,
          notes: form.notes,
        },
      });
      navigate(`/inventaires/${created.id}`);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Inventaires</h1>
        </div>
      </header>
      <Banner error={error} success={success} />
      {auth.canMove && (
        <form className="panel inline-form" onSubmit={submit}>
          <label>
            Nom
            <input
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
              placeholder="Inventaire mensuel"
            />
          </label>
          <label>
            Catégorie
            <select
              value={form.categoryId}
              onChange={(e) => update("categoryId", e.target.value)}
            >
              <option value="">Tout le catalogue</option>
              {categories.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Notes
            <input value={form.notes} onChange={(e) => update("notes", e.target.value)} />
          </label>
          <button className="btn primary" disabled={Boolean(openInventory)}>
            Ouvrir l’inventaire
          </button>
        </form>
      )}
      {openInventory && (
        <p className="muted">
          Un inventaire est déjà en cours :{" "}
          <Link to={`/inventaires/${openInventory.id}`}>{openInventory.code}</Link>.
        </p>
      )}
      <form
        className="panel inline-form"
        onSubmit={(event) => {
          event.preventDefault();
          load().catch((err) => setError(err.message));
        }}
      >
        <label>
          Statut
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Tous</option>
            <option value="en_cours">En cours</option>
            <option value="valide">Validé</option>
            <option value="annule">Annulé</option>
          </select>
        </label>
        <button className="btn">Filtrer</button>
      </form>
      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>Numéro</th>
              <th>Nom</th>
              <th>Périmètre</th>
              <th>Statut</th>
              <th>Comptés</th>
              <th>Écarts</th>
              <th>Ouvert le</th>
              <th>Par</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan="8">Aucun inventaire.</td>
              </tr>
            )}
            {items.map((item) => (
              <tr key={item.id}>
                <td>
                  <Link to={`/inventaires/${item.id}`}>{item.code}</Link>
                </td>
                <td>{item.name}</td>
                <td>{item.categoryName || "Tout le catalogue"}</td>
                <td>
                  <span className={`pill ${statusClass(item.status)}`}>
                    {STATUS_LABELS[item.status]}
                  </span>
                </td>
                <td>
                  {item.countedCount} / {item.lineCount}
                </td>
                <td>{item.varianceCount}</td>
                <td>{formatDate(item.createdAt)}</td>
                <td>{item.createdByName}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
