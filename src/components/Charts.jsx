import { formatMoney } from "../api.js";

function maxValue(items, key) {
  return Math.max(0, ...items.map((item) => Number(item[key] || 0)));
}

export function CategoryValueChart({ items, currency }) {
  const max = maxValue(items, "value");
  if (!items.length) {
    return <p className="muted">Aucune donnée de stock.</p>;
  }
  return (
    <ul className="bar-list category-bars">
      {items.map((item) => (
        <li key={item.name}>
          <div className="bar-meta">
            <span>{item.name}</span>
            <strong>{formatMoney(item.value, currency)}</strong>
          </div>
          <div className="bar-track">
            <div
              className="bar-fill"
              style={{ width: `${max ? (item.value / max) * 100 : 0}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function MovementsChart({ days }) {
  const max = Math.max(
    1,
    ...days.map((day) => day.entrees + day.sorties + day.ajustements)
  );
  return (
    <div className="day-chart">
      <div className="day-bars">
        {days.map((day) => {
          const total = day.entrees + day.sorties + day.ajustements;
          const label = new Date(`${day.date}T00:00:00Z`).toLocaleDateString("fr-FR", {
            day: "2-digit",
            month: "2-digit",
          });
          return (
            <div
              key={day.date}
              className="day-col"
              title={`${label} — entrées ${day.entrees}, sorties ${day.sorties}, ajustements ${day.ajustements}`}
            >
              <div className="day-stack" style={{ height: `${(total / max) * 100}%` }}>
                {day.ajustements > 0 && (
                  <span
                    className="seg adjust"
                    style={{ flex: day.ajustements }}
                  />
                )}
                {day.sorties > 0 && (
                  <span className="seg out" style={{ flex: day.sorties }} />
                )}
                {day.entrees > 0 && (
                  <span className="seg in" style={{ flex: day.entrees }} />
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="day-axis">
        <span>
          {days[0]
            ? new Date(`${days[0].date}T00:00:00Z`).toLocaleDateString("fr-FR")
            : ""}
        </span>
        <span>
          {days[days.length - 1]
            ? new Date(`${days[days.length - 1].date}T00:00:00Z`).toLocaleDateString("fr-FR")
            : ""}
        </span>
      </div>
      <div className="chart-legend">
        <span><i className="swatch in" /> Entrées</span>
        <span><i className="swatch out" /> Sorties</span>
        <span><i className="swatch adjust" /> Ajustements</span>
      </div>
    </div>
  );
}

export function StockStatusChart({ status, total }) {
  const rows = [
    { key: "ok", label: "OK", value: status.ok, className: "ok" },
    { key: "alert", label: "Sous le seuil", value: status.alert, className: "warn" },
    { key: "rupture", label: "Rupture", value: status.rupture, className: "bad" },
  ];
  if (!total) {
    return <p className="muted">Aucun article dans le catalogue.</p>;
  }
  return (
    <ul className="bar-list">
      {rows.map((row) => (
        <li key={row.key}>
          <div className="bar-meta">
            <span>{row.label}</span>
            <strong>
              {row.value} / {total}
            </strong>
          </div>
          <div className="bar-track">
            <div
              className={`bar-fill ${row.className}`}
              style={{ width: `${(row.value / total) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
