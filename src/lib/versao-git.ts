import { execSync } from "node:child_process";

let versaoCache: string | null = null;

/**
 * Monta a versao exibida no rodape do menu a partir dos commits do git
 * (ex.: "v4.0.66 · 191c25b"), com cache em memoria e fallback seguro.
 */
export function obterVersaoGit(): string {
  if (versaoCache) return versaoCache;
  try {
    const count = execSync("git rev-list --count HEAD", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const hash = execSync("git rev-parse --short HEAD", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (count && hash) {
      versaoCache = `v4.0.${count} · ${hash}`;
      return versaoCache;
    }
    if (count) {
      versaoCache = `v4.0.${count}`;
      return versaoCache;
    }
  } catch {
    /* repositorio sem .git ou git indisponivel */
  }
  versaoCache = "v4.0";
  return versaoCache;
}
