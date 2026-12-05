// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The themes the header's theme button cycles through. Each is a token file in vcf-design-studio-pro/themes/ (linked in its
// index.html) whose selector is :root[data-theme="<id>"]. Adding a theme: the file, its <link>, and one line here.
                                                                 
export const THEMES          = [
  { id: "light", name: "Light", icon: "sun" },   // the default, like the VMware consoles
  { id: "dark", name: "Dark", icon: "moon" },
];
const KEY = "vcloudone.pro.theme";
export const theme = () => document.documentElement.getAttribute("data-theme") || THEMES[0].id;
export function setTheme(id        ) {
  document.documentElement.setAttribute("data-theme", id);
  try { if (id === THEMES[0].id) localStorage.removeItem(KEY); else localStorage.setItem(KEY, id); } catch { /* not remembered */ }
}
export const nextTheme = () => THEMES[(THEMES.findIndex(t => t.id === theme()) + 1) % THEMES.length];
