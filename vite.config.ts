import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { fixInvalidCssCalcSpacing } from "./src/main/vite-css-fixes";

function fixHeroUiCalcSpacingPostcssPlugin() {
  return {
    postcssPlugin: "fix-heroui-calc-spacing",
    AtRule(atRule: { name: string; params: string }) {
      if (atRule.name === "apply" && atRule.params.includes("calc(100%-")) {
        atRule.params = fixInvalidCssCalcSpacing(atRule.params);
      }
    }
  };
}

export default defineConfig({
  base: "./",
  plugins: [react()],
  css: {
    postcss: {
      plugins: [fixHeroUiCalcSpacingPostcssPlugin()]
    }
  },
  build: {
    outDir: "dist/renderer",
    emptyOutDir: false,
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        dashboard: resolve(__dirname, "dashboard.html")
      }
    }
  }
});
