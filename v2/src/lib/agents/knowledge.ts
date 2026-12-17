import fs from "node:fs";
import path from "node:path";

let cachedAboutLuke: string | null = null;

/**
 * Loads `src/data/about-luke.md` from disk and caches it in memory.
 */
export function getAboutLukeContent(): string {
  if (cachedAboutLuke !== null) {
    return cachedAboutLuke;
  }

  try {
    const filePath = path.join(process.cwd(), "src", "data", "about-luke.md");
    cachedAboutLuke = fs.readFileSync(filePath, "utf8");
    return cachedAboutLuke;
  } catch {
    return "Luke Willis is a software engineer, builder, and technical advisor focused on applied AI systems and product engineering.";
  }
}
