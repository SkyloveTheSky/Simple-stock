const DEFAULT_PORT = 3847;
const SESSION_DAYS = 7;

const ROLES = {
  ADMIN: "admin",
  MAGASINIER: "magasinier",
  CONSULTATION: "consultation",
};

const ROLE_LABELS = {
  admin: "Administrateur",
  magasinier: "Magasinier",
  consultation: "Consultation",
};

const WRITE_CATALOG = [ROLES.ADMIN];
const WRITE_MOVEMENTS = [ROLES.ADMIN, ROLES.MAGASINIER];
const READ_ALL = [ROLES.ADMIN, ROLES.MAGASINIER, ROLES.CONSULTATION];

const DEFAULT_CURRENCY = "MGA";
const CURRENCIES = [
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

module.exports = {
  DEFAULT_PORT,
  SESSION_DAYS,
  ROLES,
  ROLE_LABELS,
  WRITE_CATALOG,
  WRITE_MOVEMENTS,
  READ_ALL,
  DEFAULT_CURRENCY,
  CURRENCIES,
};
