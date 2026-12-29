import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, formatDate, formatMoney, formatQty, MOVEMENT_LABELS } from "../api.js";
import Banner from "../components/Banner.jsx";
import { printPage } from "../print.js";

export default function ProductDetailPage({ auth }) {
  const { id } = useParams();
  const [item, setItem] = useState(null);
  const [location, setLocation] = useState("");
  const [barcode, setBarcode] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    const data = await api(`/api/products/${id}`);
    setItem(data);
    setLocation(data.location || "");
    setBarcode(data.barcode || "");
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, [id]);

  async function saveWarehouse(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    try {
      const updated = await api(`/api/products/${id}/warehouse`, {
        method: "PATCH",
        body: { location, barcode },
      });
      setItem((current) => ({ ...current, ...updated }));
      setSuccess("Emplacement et code-barres enregistrés.");
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="print-area">
      <header className="page-head">
        <div>
          <h1>{item ? item.name : "Article"}</h1>
        </div>
        <div className="actions no-print">
          <button type="button" className="btn" onClick={printPage}>
            Imprimer la fiche
          </button>
          <Link to="/articles">Retour au catalogue</Link>
        </div>
      </header>
      <Banner error={error} success={success} />
      {item && (
        <>
          <div className="stats">
            <article>
              <small>Référence</small>
              <strong>{item.reference}</strong>
            </article>
            <article>
              <small>Stock</small>
              <strong>{formatQty(item.quantity, item.unit)}</strong>
            </article>
            <article>
              <small>Seuil</small>
              <strong>{item.alertThreshold}</strong>
            </article>
            <article>
              <small>Catégorie</small>
              <strong>{item.categoryName || "—"}</strong>
            </article>
          </div>
          <div className="stats">
            <article>
              <small>Prix unitaire</small>
              <strong>{formatMoney(item.unitPrice, auth.currency)}</strong>
            </article>
            <article>
              <small>Valeur du stock</small>
              <strong>{formatMoney(item.stockValue, auth.currency)}</strong>
            </article>
            <article>
              <small>Emplacement</small>
              <strong>{item.location || "—"}</strong>
            </article>
            <article>
              <small>Code-barres</small>
              <strong>{item.barcode || "—"}</strong>
            </article>
          </div>
          {auth.canMove && (
            <p className="no-print actions">
              <Link className="btn primary" to={`/mouvements?article=${item.id}&type=entree`}>
                Entrée
              </Link>
              <Link className="btn" to={`/mouvements?article=${item.id}&type=sortie`}>
                Sortie
              </Link>
            </p>
          )}
          {auth.canMove && (
            <form className="panel inline-form no-print" onSubmit={saveWarehouse}>
              <label>
                Emplacement
                <input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Allée, étagère, casier"
                />
              </label>
              <label>
                Code-barres
                <input value={barcode} onChange={(e) => setBarcode(e.target.value)} />
              </label>
              <button className="btn">Enregistrer</button>
            </form>
          )}
          <div className="panel">
            <h2>Mouvements récents</h2>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Avant</th>
                  <th>Après</th>
                  <th>Motif</th>
                  <th>Utilisateur</th>
                </tr>
              </thead>
              <tbody>
                {item.movements.length === 0 && (
                  <tr>
                    <td colSpan="6">Aucun mouvement.</td>
                  </tr>
                )}
                {item.movements.map((movement) => (
                  <tr key={movement.id}>
                    <td>{formatDate(movement.createdAt)}</td>
                    <td>{MOVEMENT_LABELS[movement.type]}</td>
                    <td>{formatQty(movement.quantityBefore, item.unit)}</td>
                    <td>{formatQty(movement.quantityAfter, item.unit)}</td>
                    <td>{movement.reason || "—"}</td>
                    <td>{movement.userName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
