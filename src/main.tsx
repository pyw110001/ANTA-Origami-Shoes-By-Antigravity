import { createRoot } from "react-dom/client";
import { initLanguage } from "./i18n.ts";
import App from "./App.tsx";
import "./styles.css";
import "./connected.css";
import "./solid.css";
import "./studio.css";
import "./studio6.css";
import "./immersive.css";

initLanguage();
createRoot(document.getElementById("root")!).render(<App/>);
