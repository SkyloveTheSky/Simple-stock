import { useState } from "react";
import Banner from "../components/Banner.jsx";

export default function FirstAdminPage({ onCreated, organizationName }) {
  const [form, setForm] = useState({
    organizationName: organizationName || "Mon organisation",
    displayName: "",
    username: "",
    password: "",
    confirm: "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    if (form.password !== form.confirm) {
      setError("Les mots de passe ne correspondent pas.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onCreated(form);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="auth-screen">
      <form className="auth-card" onSubmit={submit}>
        <h1>Créer l’administrateur principal</h1>
        <p className="muted">Première installation : créez le compte administrateur. Il pourra ensuite créer les autres utilisateurs.</p>
        <Banner error={error} />
        <label>
          Nom de l’organisation
          <input
            value={form.organizationName}
            onChange={(e) => update("organizationName", e.target.value)}
          />
        </label>
        <label>
          Nom affiché
          <input value={form.displayName} onChange={(e) => update("displayName", e.target.value)} />
        </label>
        <label>
          Identifiant
          <input value={form.username} onChange={(e) => update("username", e.target.value)} />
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
          Confirmation
          <input
            type="password"
            value={form.confirm}
            onChange={(e) => update("confirm", e.target.value)}
          />
        </label>
        <button className="btn primary" disabled={saving}>
          {saving ? "Création…" : "Créer le compte"}
        </button>
      </form>
    </div>
  );
}
