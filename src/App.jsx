import React, { useEffect, useState } from "react";
import { MonitorCog, Smartphone, ArrowRight } from "lucide-react";
import { Shell } from "./shared.jsx";
import AdminPage from "./pages/AdminPage.jsx";
import UserPage from "./pages/UserPage.jsx";

const useHashRoute = () => {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return hash;
};

const Landing = () => (
  <Shell footer="Admin runs on the office computer · counters open the same address on their phones">
    <div className="landing">
      <a className="landing-card" href="#/admin">
        <div className="landing-icon"><MonitorCog size={26} strokeWidth={1.8} /></div>
        <h2 className="landing-title">Admin panel</h2>
        <p className="landing-sub">
          Upload today's stock file, assign people to categories, watch live progress, and see the
          full reconciliation with who counted what.
        </p>
        <span className="landing-go">Open admin <ArrowRight size={15} /></span>
      </a>
      <a className="landing-card" href="#/user">
        <div className="landing-icon"><Smartphone size={26} strokeWidth={1.8} /></div>
        <h2 className="landing-title">Counter panel</h2>
        <p className="landing-sub">
          For the person going to the floor: pick your name, take a category, count the stock, add
          remarks, and submit. One category at a time.
        </p>
        <span className="landing-go">Open counter <ArrowRight size={15} /></span>
      </a>
    </div>
  </Shell>
);

export default function App() {
  const hash = useHashRoute();
  if (hash.startsWith("#/admin")) return <AdminPage />;
  if (hash.startsWith("#/user")) return <UserPage />;
  return <Landing />;
}
