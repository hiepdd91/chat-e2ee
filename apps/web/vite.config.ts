import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 4000,
    proxy: {
      "/v1": {
        target: "http://nginx:80", // đi qua nginx thay vì api trực tiếp
        changeOrigin: true,
      },
      "/chat": {
        target: "http://nginx:80",
        ws: true,
        changeOrigin: true,
      },
    },
  },
});
