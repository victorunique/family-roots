import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/nunito-sans";
import "./styles.css";
import { App } from "./App";
import { queries } from "./api";
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <QueryClientProvider client={queries}>
      <App />
    </QueryClientProvider>
  </BrowserRouter>,
);
