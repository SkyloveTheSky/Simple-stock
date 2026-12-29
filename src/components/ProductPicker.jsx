import { useEffect, useRef, useState } from "react";
import { api, formatQty } from "../api.js";

export default function ProductPicker({
  value,
  onChange,
  autoFocus = false,
  placeholder = "Référence, nom ou code-barres",
}) {
  const inputRef = useRef(null);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setItems([]);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      api(`/api/products?q=${encodeURIComponent(q)}`)
        .then((data) => {
          if (!cancelled) {
            setItems(data.slice(0, 12));
            setActive(0);
            setOpen(true);
            setError("");
          }
        })
        .catch((err) => {
          if (!cancelled) setError(err.message);
        });
    }, 80);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  function choose(product) {
    onChange(product);
    setQuery("");
    setItems([]);
    setOpen(false);
    setError("");
  }

  async function submitCode() {
    const code = query.trim();
    if (!code) return;
    try {
      const product = await api(`/api/products/lookup?code=${encodeURIComponent(code)}`);
      choose(product);
    } catch {
      if (items[active]) {
        choose(items[active]);
        return;
      }
      setError("Aucun article ne correspond à cette saisie.");
    }
  }

  function onKeyDown(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((current) => Math.min(current + 1, Math.max(items.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((current) => Math.max(current - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      submitCode();
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className="picker">
      {value ? (
        <div className="picker-selected">
          <div>
            <strong>
              {value.reference} — {value.name}
            </strong>
            <small>
              Stock {formatQty(value.quantity, value.unit)}
              {value.location ? ` · ${value.location}` : ""}
              {value.barcode ? ` · ${value.barcode}` : ""}
            </small>
          </div>
          <button
            type="button"
            className="btn"
            onClick={() => {
              onChange(null);
              setTimeout(() => inputRef.current?.focus(), 0);
            }}
          >
            Changer
          </button>
        </div>
      ) : (
        <>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            onFocus={() => query.trim() && setOpen(true)}
            placeholder={placeholder}
            autoComplete="off"
          />
          {open && items.length > 0 && (
            <ul className="picker-list">
              {items.map((item, index) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={index === active ? "active" : ""}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      choose(item);
                    }}
                  >
                    <span>
                      {item.reference} — {item.name}
                    </span>
                    <small>
                      {formatQty(item.quantity, item.unit)}
                      {item.location ? ` · ${item.location}` : ""}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && <small className="picker-error">{error}</small>}
    </div>
  );
}
