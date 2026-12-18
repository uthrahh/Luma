/** SVG drawings shared by the in-app preview and the home-screen widget (which can't draw arcs itself). */

/** A progress ring; `progress` 0–1. */
export function ringSvg(progress: number, size: number, stroke: number, color: string, track: string): string {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.min(1, Math.max(0, progress));
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"/>` +
    (p > 0
      ? `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" ` +
        `stroke-linecap="round" stroke-dasharray="${(c * p).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`
      : "") +
    `</svg>`
  );
}

/** Notebook paper: ruled lines and a red margin, with a slight wobble so it looks hand-drawn. */
export function ruledPaperSvg(width: number, height: number, line: string, margin: string): string {
  const gap = 22;
  let paths = "";
  for (let y = 40; y < height; y += gap) {
    const wobble = ((y * 7) % 5) / 10 - 0.2;
    paths += `<path d="M0 ${y} Q ${width / 2} ${y + wobble} ${width} ${y - wobble}" stroke="${line}" stroke-width="1" fill="none"/>`;
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    paths +
    `<path d="M26 0 L26.6 ${height}" stroke="${margin}" stroke-width="1.2" opacity="0.55"/>` +
    `</svg>`
  );
}

/** A widget's background: a diagonal gradient, plus ruled lines for the paper theme. */
export function backgroundSvg(
  width: number,
  height: number,
  from: string,
  to: string,
  ruled: { line: string; margin: string } | null,
): string {
  const lines = ruled
    ? ruledPaperSvg(width, height, ruled.line, ruled.margin)
        .replace(/^<svg[^>]*>/, "")
        .replace(/<\/svg>$/, "")
    : "";
  // Web puts every SVG in one document, so the gradient id must be unique to its colours.
  const id = `g${(from + to).replace(/[^0-9a-z]/gi, "")}`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>` +
    `<rect width="${width}" height="${height}" fill="url(#${id})"/>` +
    lines +
    `</svg>`
  );
}
