import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { csvApi } from "./server/csvApi.ts";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), csvApi()],
});
