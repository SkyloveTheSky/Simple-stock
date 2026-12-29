import { useEffect, useState } from "react";
import { api, formatDate } from "../api.js";
import Banner from "../components/Banner.jsx";

const LABELS = {
  connexion: "Connexion",
  creation_admin: "Création de l’administrateur",
  utilisateur_creation: "Création d’utilisateur",
  utilisateur_modification: "Modification d’utilisateur",
  categorie_creation: "Création de catégorie",
  categorie_modification: "Modification de catégorie",
  categorie_suppression: "Suppression de catégorie",
  article_creation: "Création d’article",
  article_modification: "Modification d’article",
  article_suppression: "Suppression d’article",
  ajustement: "Ajustement de stock",
  inventaire_creation: "Ouverture d’inventaire",
  inventaire_comptage: "Comptage d’inventaire",
  inventaire_validation: "Validation d’inventaire",
  inventaire_annulation: "Annulation d’inventaire",
  parametres: "Modification des paramètres",
  sauvegarde: "Sauvegarde",
  restauration: "Restauration",
  demo: "Données de démonstration",
  export: "Export de données",
  import: "Import de données",
};

export default function AuditPage() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/api/audit")
      .then(setItems)
      .catch((err) => setError(err.message));
  }, []);

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Journal</h1>
        </div>
      </header>
      <Banner error={error} />
      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Action</th>
              <th>Utilisateur</th>
              <th>Détail</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>{formatDate(item.createdAt)}</td>
                <td>{LABELS[item.action] || item.action}</td>
                <td>{item.userName}</td>
                <td>{item.details ? JSON.stringify(item.details) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
