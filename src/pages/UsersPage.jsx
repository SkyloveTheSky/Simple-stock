import { useEffect, useState } from "react";
import { api, ROLE_LABELS } from "../api.js";
import Banner from "../components/Banner.jsx";

const EMPTY = {
  username: "",
  displayName: "",
  password: "",
  role: "magasinier",
};

export default function UsersPage() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    setItems(await api("/api/users"));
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
      await api("/api/users", { method: "POST", body: form });
      setForm(EMPTY);
      setSuccess("Utilisateur créé.");
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function patch(item, body) {
    setError("");
    try {
      await api(`/api/users/${item.id}`, { method: "PATCH", body });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Utilisateurs</h1>
        </div>
      </header>
      <Banner error={error} success={success} />
      <form className="panel form-grid" onSubmit={submit}>
        <label>
          Identifiant
          <input value={form.username} onChange={(e) => update("username", e.target.value)} />
        </label>
        <label>
          Nom
          <input value={form.displayName} onChange={(e) => update("displayName", e.target.value)} />
        </label>
        <label>
          Mot de passe
          <input
            type="password"
            value={form.password}
            onChange={(e) => update("password", e.target.value)}
          />
        </label>
        <label>
          Rôle
          <select value={form.role} onChange={(e) => update("role", e.target.value)}>
            <option value="admin">Administrateur</option>
            <option value="magasinier">Magasinier</option>
            <option value="consultation">Consultation</option>
          </select>
        </label>
        <button className="btn primary">Créer l’utilisateur</button>
      </form>
      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>Nom</th>
              <th>Identifiant</th>
              <th>Rôle</th>
              <th>État</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>{item.displayName}</td>
                <td>{item.username}</td>
                <td>
                  <select
                    value={item.role}
                    onChange={(e) => patch(item, { role: e.target.value })}
                  >
                    <option value="admin">Administrateur</option>
                    <option value="magasinier">Magasinier</option>
                    <option value="consultation">Consultation</option>
                  </select>
                </td>
                <td>{item.active ? "Actif" : "Désactivé"}</td>
                <td>
                  <button
                    className="btn"
                    onClick={() => patch(item, { active: !item.active })}
                  >
                    {item.active ? "Désactiver" : "Réactiver"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">Les rôles : {Object.values(ROLE_LABELS).join(", ")}.</p>
    </section>
  );
}
