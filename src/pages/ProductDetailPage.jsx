import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, formatDate, formatMoney, formatQty, MOVEMENT_LABELS } from "../api.js";
import Banner from "../components/Banner.jsx";

export default function ProductDetailPage({ auth }) {
  const { id } = useParams();
  const [item, setItem] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api(`/api/products/${id}`)
      .then(setItem)
      .catch((err) => setError(err.message));
  }, [id]);

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>{item ? item.name : "Article"}</h1>
        </div>
        <Link to="/articles">Retour au catalogue</Link>
      </header>
      <Banner error={error} />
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
          </div>
          {auth.canMove && (
            <p>
              <Link className="btn primary" to={`/mouvements?article=${item.id}`}>
                Enregistrer un mouvement
              </Link>
            </p>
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
