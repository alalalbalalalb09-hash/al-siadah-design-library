import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  auth: true,
  functions: {
    knowledgeApi: {
      name: "Al-Siadah Knowledge API",
      source: "src/index.ts",
      env: {
        ALLOWED_ORIGINS: { value: process.env.ALLOWED_ORIGINS, required: true }
      }
    }
  }
});
