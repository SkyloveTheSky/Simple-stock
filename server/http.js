function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw httpError(400, "Identifiant invalide.");
  }
  return id;
}

function requireString(value, label, { min = 1, max = 120 } = {}) {
  const text = String(value ?? "").trim();
  if (text.length < min) {
    throw httpError(400, `${label} est obligatoire.`);
  }
  if (text.length > max) {
    throw httpError(400, `${label} est trop long.`);
  }
  return text;
}

function optionalString(value, max = 250) {
  if (value == null) return "";
  const text = String(value).trim();
  if (text.length > max) {
    throw httpError(400, "Texte trop long.");
  }
  return text;
}

function requireNumber(value, label, { min = null, allowZero = true } = {}) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    throw httpError(400, `${label} doit être un nombre.`);
  }
  if (!allowZero && number === 0) {
    throw httpError(400, `${label} doit être différent de zéro.`);
  }
  if (min != null && number < min) {
    throw httpError(400, `${label} est invalide.`);
  }
  return number;
}

module.exports = {
  httpError,
  asyncHandler,
  parseId,
  requireString,
  optionalString,
  requireNumber,
};
