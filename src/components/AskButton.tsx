import { useNavigate } from "react-router-dom";
import { addContext } from "../lib/ask";
import { useLinkTo } from "../lib/nav";
import { ChatIcon } from "./icons";

export function AskButton({ ids }: { ids: number[] }) {
  const navigate = useNavigate();
  const linkTo = useLinkTo();
  return (
    <button
      type="button"
      className="button"
      disabled={ids.length === 0}
      onClick={() => {
        addContext(ids);
        navigate(linkTo("/ask"));
      }}
    >
      <ChatIcon size={14} /> Ask about {ids.length === 1 ? "it" : "these"}
    </button>
  );
}
