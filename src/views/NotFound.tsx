import { Link } from "react-router-dom";
import { useLinkTo } from "../lib/nav";

export function NotFound() {
  const linkTo = useLinkTo();
  return (
    <div className="view centered">
      <h1>Nothing here</h1>
      <p className="muted">This industry or group does not exist. Groups only change through a reviewed taxonomy update.</p>
      <Link to={linkTo("/")}>Back to the overview</Link>
    </div>
  );
}
