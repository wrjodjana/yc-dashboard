import { useState } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { CompanyDrawer } from "./components/CompanyDrawer";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { IndexContext, useLoadDataset } from "./lib/data";
import { useOpenCompany } from "./lib/nav";
import { AskView } from "./views/AskView";
import { CompareView } from "./views/CompareView";
import { GroupView } from "./views/GroupView";
import { IndustryView } from "./views/IndustryView";
import { NotFound } from "./views/NotFound";
import { Overview } from "./views/Overview";
import { SavedView, SharedView } from "./views/SavedView";

export function App() {
  const load = useLoadDataset();
  if (load.status === "loading") return <div className="splash" aria-busy="true">Loading companies…</div>;
  if (load.status === "error") return <div className="splash error">{load.message}</div>;
  return (
    <IndexContext.Provider value={load.index}>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "")}>
        <Shell />
      </BrowserRouter>
    </IndexContext.Provider>
  );
}

function Shell() {
  const [railOpen, setRailOpen] = useState(false);
  const [company] = useOpenCompany();
  const location = useLocation();
  return (
    <div className={`shell${company ? " with-drawer" : ""}`}>
      <TopBar onMenu={() => setRailOpen((o) => !o)} />
      <Sidebar open={railOpen} onNavigate={() => setRailOpen(false)} />
      {railOpen && <div className="scrim" onClick={() => setRailOpen(false)} />}
      <main className="main" key={location.pathname}>
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/ask" element={<AskView />} />
          <Route path="/compare" element={<CompareView />} />
          <Route path="/saved" element={<SavedView />} />
          <Route path="/shared" element={<SharedView />} />
          <Route path="/:industry" element={<IndustryView />} />
          <Route path="/:industry/:group" element={<GroupView />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <CompanyDrawer />
    </div>
  );
}
