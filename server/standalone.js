const path = require("path");
const { startServer } = require("./app");
const { DEFAULT_PORT } = require("./constants");

const dataDir = process.env.STOCK_DATA_DIR || path.join(__dirname, "..", "data");
const dbPath = process.env.STOCK_DB_PATH || path.join(dataDir, "stock.db");
const port = Number(process.env.STOCK_PORT || DEFAULT_PORT);

startServer({ dbPath, dataDir, port, host: "127.0.0.1" })
  .then(() => {
    console.log(`Simple-stock disponible sur http://127.0.0.1:${port}`);
  })
  .catch((error) => {
    console.error("Impossible de démarrer l'application :", error.message);
    process.exit(1);
  });
