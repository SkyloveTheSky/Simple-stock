const TOKEN_KEY = "stock.token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export async function resolveApiBase() {
  if (window.stockApp?.isElectron) {
    const runtime = await window.stockApp.getRuntime();
    if (runtime?.serverError) {
      const error = new Error(runtime.serverError);
      error.code = "SERVER";
      throw error;
    }
    if (!runtime?.apiBase) {
      throw new Error("L'application n'a pas pu démarrer.");
    }
    return runtime.apiBase.replace(/\/$/, "");
  }
  return "";
}

export async function api(path, options = {}) {
  const base = await resolveApiBase();
  const headers = { ...(options.headers || {}) };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let body = options.body;
  if (body && !(body instanceof ArrayBuffer) && !(body instanceof Blob) && typeof body !== "string") {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${base}${path}`, {
      ...options,
      headers,
      body,
    });
  } catch {
    throw new Error(
      "Impossible de joindre l'application. Relancez Simple-stock."
    );
  }

  if (options.raw) {
    if (!response.ok) {
      throw new Error("La requête a échoué.");
    }
    return response;
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "Une erreur est survenue.");
    error.status = response.status;
    throw error;
  }
  return data;
}

export function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("fr-FR");
}

export function formatQty(value, unit) {
  const number = Number(value);
  const text = Number.isInteger(number) ? String(number) : number.toLocaleString("fr-FR");
  return unit ? `${text} ${unit}` : text;
}

export const CURRENCIES = [
  { code: "MGA", label: "Ariary (Ar)" },
  { code: "EUR", label: "Euro (€)" },
  { code: "USD", label: "Dollar américain ($)" },
  { code: "GBP", label: "Livre sterling (£)" },
  { code: "CHF", label: "Franc suisse (CHF)" },
  { code: "CAD", label: "Dollar canadien (CAD)" },
  { code: "XOF", label: "Franc CFA (XOF)" },
  { code: "MUR", label: "Roupie mauricienne (MUR)" },
  { code: "ZAR", label: "Rand (ZAR)" },
  { code: "CNY", label: "Yuan (CNY)" },
];

export function formatMoney(value, currency = "MGA") {
  const number = Number(value || 0);
  if (currency === "MGA") {
    return `${number.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} Ar`;
  }
  try {
    return new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency,
    }).format(number);
  } catch {
    return `${number.toLocaleString("fr-FR")} ${currency}`;
  }
}

export const ROLE_LABELS = {
  admin: "Administrateur",
  magasinier: "Magasinier",
  consultation: "Consultation",
};

export const MOVEMENT_LABELS = {
  entree: "Entrée",
  sortie: "Sortie",
  ajustement: "Ajustement",
};
