export const FREQUENT_REASONS = [
  "Livraison",
  "Casse",
  "Consommation interne",
  "Retour",
];

export default function ReasonChips({ value, onChange }) {
  return (
    <div className="reason-chips">
      {FREQUENT_REASONS.map((reason) => (
        <button
          key={reason}
          type="button"
          className={`btn ${value === reason ? "primary" : ""}`}
          onClick={() => onChange(reason)}
        >
          {reason}
        </button>
      ))}
    </div>
  );
}
