import { useState } from "react";

export function Logo({ src, name, size = 24 }: { src: string | null; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size, fontSize: Math.round(size * 0.45) };
  if (!src || failed) {
    return (
      <span className="logo logo-fallback" style={style} aria-hidden>
        {name.trim().charAt(0).toUpperCase()}
      </span>
    );
  }
  return <img className="logo" src={src} alt="" style={style} loading="lazy" onError={() => setFailed(true)} />;
}
