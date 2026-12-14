import { createRoot } from "react-dom/client";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/nunito-sans";
import "../web/src/styles.css";
import "../../packages/i18n";
import { Demo } from "./Demo";
createRoot(document.getElementById("root")!).render(<Demo />);
