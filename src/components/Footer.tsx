import { Link } from "react-router-dom";
import { Clock } from "lucide-react";
import "./Footer.css";

/*
  Footer link columns. Use `to` with a route path ("/platform") or a path plus
  hash ("/platform#features"). Pages that do not exist yet point to "/" until
  their route is added in App.tsx.
*/
const COLUMNS: { title: string; links: { label: string; to: string }[] }[] = [
  {
    title: "Platform",
    links: [
      { label: "QR ordering", to: "/platform#workflow" },
      { label: "Digital menu", to: "/platform#features" },
      { label: "Kitchen display", to: "/platform#flow" },
      { label: "Table management", to: "/platform#features" },
    ],
  },
  {
    title: "Product",
    links: [
      { label: "Analytics", to: "/platform#features" },
      { label: "Inventory", to: "/platform#features" },
      { label: "AI insights", to: "/platform#features" },
      { label: "Roadmap", to: "/" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "About", to: "/" },
      { label: "Careers", to: "/" },
      { label: "Press", to: "/" },
      { label: "Privacy", to: "/" },
    ],
  },
];

export default function Footer() {
  return (
    <footer className="footer">
      <div className="foot-in">
        <div className="foot-brand">
          <Link to="/" className="logo">
            <span className="logo-mark" />
            SCANZA
          </Link>
          <p>A restaurant operating system that connects guests, kitchen, staff and management in one platform.</p>
        </div>

        {COLUMNS.map((col) => (
          <div key={col.title} className="foot-col">
            <h4>{col.title}</h4>
            {col.links.map((l) => (
              <Link key={l.label} to={l.to}>{l.label}</Link>
            ))}
          </div>
        ))}

        <div className="foot-col">
          <h4>Contact</h4>
          <a href="mailto:hello@scanza.in">hello@scanza.in</a>
          <span className="mut"><Clock size={13} /> Mon to Sat, 10am to 7pm IST</span>
        </div>

        <div className="copy">© {new Date().getFullYear()} SCANZA. All rights reserved.</div>
      </div>
    </footer>
  );
}