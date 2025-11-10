import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/rps-react/",
  plugins: [react()],
  test: {
    environment: "node",
  },
});
