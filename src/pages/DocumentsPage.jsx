import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, formatDate } from "../api.js";
import Banner from "../components/Banner.jsx";

const TYPE_LABELS = {
  reception: "Réception",
  preparation: "Préparation",
};

const STATUS_LABELS = {
  brouillon: "Brouillon",
  valide: "Validé",
  annule: "Annulé",
};

export default function DocumentsPage({ auth }) {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [type, setType] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const params = new URLSearchParams();
    if (type) params.set("type", type);
    setItems(await api(`/api/documents?${params.toString()}`));
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, [type]);

  async function create(kind) {
    setError("");
    setBusy(true);
    try {
      const created = await api("/api/documents", {
        method: "POST",
        body: { type: kind, documentDate: new Date().toISOString().slice(0, 10) },
      });
      navigate(`/bons/${created.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Bons de réception et de préparation</h1>
        </div>
        {auth.canMove && (
          <div className="actions">
            <button className="btn primary" disabled={busy} onClick={() => create("reception")}>
              Nouveau bon de réception
            </button>
            <button className="btn" disabled={busy} onClick={() => create("preparation")}>
              Nouveau bon de préparation
            </button>
          </div>
        )}
      </header>
      <Banner error={error} />
      <form className="panel inline-form" onSubmit={(event) => event.preventDefault()}>
        <label>
          Type
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Tous</option>
            <option value="reception">Réception</option>
            <option value="preparation">Préparation</option>
          </select>
        </label>
      </form>
      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>Code</th>
              <th>Type</th>
              <th>Statut</th>
              <th>Fournisseur</th>
              <th>Date</th>
              <th>Lignes</th>
              <th>Créé le</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan="7">Aucun bon pour le moment.</td>
              </tr>
            )}
            {items.map((item) => (
              <tr key={item.id}>
                <td>
                  <Link to={`/bons/${item.id}`}>{item.code}</Link>
                </td>
                <td>{TYPE_LABELS[item.type]}</td>
                <td>{STATUS_LABELS[item.status]}</td>
                <td>{item.supplierName || "—"}</td>
                <td>{item.documentDate}</td>
                <td>{item.lineCount}</td>
                <td>{formatDate(item.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
