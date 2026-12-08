import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// The docs render their examples over Tailwind's Preflight, so the playground
// does too, through the package's Tailwind entry.
export default defineConfig({
  plugins: [react(), tailwindcss()],
})
