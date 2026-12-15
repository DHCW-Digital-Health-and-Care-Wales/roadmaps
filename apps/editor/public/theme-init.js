// Applies the stored theme before first paint, so dark mode never flashes light. A file of
// its own, loaded by index.html, since the editor's CSP allows no unhashed inline script (STY-118).
// Mirrors src/components/theme/theme-preference.ts (key and values).
try {
  if (localStorage.getItem("roadmaps.theme") === "dark") {
    document.documentElement.classList.add("dark")
  }
} catch {
  // Storage unavailable: keep the light default.
}
