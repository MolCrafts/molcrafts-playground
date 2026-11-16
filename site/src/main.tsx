import { createRoot } from "react-dom/client";

import "@molcrafts/ui/styles.css";
import "@molcrafts/playground-notebook/styles.css";
import "./site.css";
import { App } from "./App";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");
createRoot(root).render(<App />);
