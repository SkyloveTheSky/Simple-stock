export default function Banner({ error, success }) {
  if (!error && !success) return null;
  return <div className={`banner ${error ? "error" : "success"}`}>{error || success}</div>;
}
