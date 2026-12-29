import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatMoney, formatQty } from "../api.js";
import Banner from "../components/Banner.jsx";

export default function AlertsPage({ auth }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/api/alerts")
      .then(setItems)
      .catch((err) => setError(err.message));
  }, []);

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Alertes de seuil</h1>
        </div>
      </header>
      <Banner error={error} />
      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>Référence</th>
              <th>Article</th>
              <th>Stock</th>
              <th>Prix unitaire</th>
              <th>Seuil</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan="5">Aucun article sous le seuil.</td>
              </tr>
            )}
            {items.map((item) => (
              <tr key={item.id}>
                <td>{item.reference}</td>
                <td>
                  <Link to={`/articles/${item.id}`}>{item.name}</Link>
                </td>
                <td>{formatQty(item.quantity, item.unit)}</td>
                <td>{formatMoney(item.unitPrice, auth.currency)}</td>
                <td>{item.alertThreshold}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
