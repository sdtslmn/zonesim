// Built-in sites were renamed in 0.8 (plants have generic names now). Old ids
// keep working: in links, saved sites (extends:), lab files and the CLI.

export const SITE_ALIASES: Record<string, string> = {
  "riverside-water": "water-treatment-1",
  "riverside-segmented": "water-treatment-1-segmented",
  "gas-compressor-station": "gas-compressor-1",
  "data-centre-cooling": "data-centre-1",
  "metro-line": "metro-line-1",
};

/** The current id for a built-in site id, old or new. */
export function resolveSiteId(id: string): string {
  return SITE_ALIASES[id] ?? id;
}
