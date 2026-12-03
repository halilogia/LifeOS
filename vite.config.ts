import { defineConfig, build as viteBuild } from "vite";
import preact from "@preact/preset-vite";
import path from "path";
import fs from "fs";

let isBuildingScripts = false;

export default defineConfig({
  plugins: [
    preact(),
    {
      name: "build-extension-scripts",
      enforce: "post",
      async closeBundle() {
        if (isBuildingScripts) return;
        isBuildingScripts = true;

        try {
          const preactCompatAliases = {
            "@": path.resolve(__dirname, "./src"),
            react: path.resolve(__dirname, "./node_modules/preact/compat"),
            "react-dom": path.resolve(__dirname, "./node_modules/preact/compat"),
            "react/jsx-runtime": path.resolve(
              __dirname,
              "./node_modules/preact/jsx-runtime",
            ),
          };

          // Build background.js standalone
          await viteBuild({
            configFile: false,
            plugins: [preact()],
            build: {
              outDir: path.resolve(__dirname, "dist"),
              emptyOutDir: false,
              minify: true,
              rollupOptions: {
                // iife output has no import.meta; silence EMPTY_IMPORT_META
                onwarn(warning, defaultHandler) {
                  if (warning.code === "EMPTY_IMPORT_META") return;
                  defaultHandler(warning);
                },
                input: path.resolve(__dirname, "src/background/backgroundMain.ts"),
                output: {
                  entryFileNames: "background.js",
                  format: "iife",
                },
              },
            },
            resolve: {
              alias: preactCompatAliases,
            },
          });

          // Build content.js standalone
          await viteBuild({
            configFile: false,
            plugins: [preact()],
            build: {
              outDir: path.resolve(__dirname, "dist"),
              emptyOutDir: false,
              minify: true,
              rollupOptions: {
                // iife output has no import.meta; silence EMPTY_IMPORT_META
                onwarn(warning, defaultHandler) {
                  if (warning.code === "EMPTY_IMPORT_META") return;
                  defaultHandler(warning);
                },
                input: path.resolve(__dirname, "src/content/contentMain.ts"),
                output: {
                  entryFileNames: "content.js",
                  format: "iife",
                },
              },
            },
            resolve: {
              alias: preactCompatAliases,
            },
          });
          // Copy newtab.html to index.html for direct launcher & web preview
          const newtabPath = path.resolve(__dirname, "dist/newtab.html");
          const indexPath = path.resolve(__dirname, "dist/index.html");
          if (fs.existsSync(newtabPath)) {
            fs.copyFileSync(newtabPath, indexPath);
          }
        } finally {
          isBuildingScripts = false;
        }
      },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    outDir: "dist",
    modulePreload: false,
    cssCodeSplit: true,
    rollupOptions: {
      input: {
        newtab: path.resolve(__dirname, "newtab.html"),
        popup: path.resolve(__dirname, "popup.html"),
        sidepanel: path.resolve(__dirname, "sidepanel.html"),
        offscreen: path.resolve(__dirname, "offscreen.html"),
      },
      output: {
        entryFileNames: "assets/[name]-[hash].js",
      },
    },
  },
});
