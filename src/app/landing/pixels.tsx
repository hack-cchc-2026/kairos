import type { CSSProperties } from "react";

export type Art = readonly string[];
export type Palette = ReadonlyMap<string, string>;
export type PixelPath = { fill: string; d: string };

function rowPaths(
  row: string,
  y: number,
  palette: Palette,
  paths: Map<string, string>,
) {
  for (const run of row.matchAll(/([^.])\1*/g)) {
    const fill = palette.get(run[1]);
    if (!fill) throw new Error(`Unknown ink "${run[1]}"`);
    const width = run[0].length;
    const rectangle = `M${run.index} ${y}h${width}v1h-${width}z`;
    paths.set(fill, (paths.get(fill) ?? "") + rectangle);
  }
}

export function pixelPaths(art: Art, palette: Palette): PixelPath[] {
  const paths = new Map<string, string>();
  art.forEach((row, y) => {
    if (row.length !== art[0].length)
      throw new Error(`Inconsistent pixel width on row ${y}`);
    rowPaths(row, y, palette, paths);
  });
  return Array.from(paths, ([fill, d]) => ({ fill, d }));
}

export function Pixels({
  art,
  palette,
  x = 0,
  y = 0,
  className,
  style,
}: {
  art: Art;
  palette: Palette;
  x?: number;
  y?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <g className={className} style={style}>
      <g transform={`translate(${x} ${y})`}>
        {pixelPaths(art, palette).map((path) => (
          <path key={path.fill} fill={path.fill} d={path.d} />
        ))}
      </g>
    </g>
  );
}
