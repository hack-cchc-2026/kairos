import { type Art, type Palette, Pixels } from "./pixels";
import { beats, type Cue, floorAt, hideUntil, play, show } from "./timeline";

const palette: Palette = new Map([
  ["o", "#4f4a44"],
  ["c", "#eeeae2"],
  ["C", "#cbc5b9"],
  ["d", "#9d978c"],
  ["g", "#3cb7b0"],
  ["G", "#94e4da"],
  ["t", "#1f7c80"],
  ["m", "#2f6466"],
  ["l", "#fff2a8"],
  ["w", "#f6c560"],
  ["D", "#2f3a3a"],
  ["r", "#f07a2a"],
  ["y", "#f2b01e"],
  ["Y", "#c98a0c"],
  ["k", "#7fd8d2"],
  ["x", "#8a8680"],
  ["n", "#e6c27e"],
  ["N", "#c9963f"],
  ["q", "#f0742a"],
  ["Q", "#ffffff"],
  ["e", "#55b545"],
  ["E", "#2e7d2a"],
  ["T", "#8a5a2b"],
]);

const strip = (width: number, ink: string, ...spans: [number, number][]) =>
  Array.from({ length: width }, (_, x) =>
    spans.some(([from, to]) => x >= from && x <= to) ? ink : ".",
  ).join("");

const bay = (panes: string, mullion = "m") =>
  Array.from({ length: 4 }, () => panes).join(mullion);

const storey = (glass: string[]): Art => [
  "c".repeat(36),
  "C".repeat(36),
  ...glass.map((row) => `cC${row}cC${row}cC`),
];

const floor = storey([bay("Ggg"), bay("ggg"), bay("ggg"), bay("ttt")]);

const lobby: Art = [
  "c".repeat(36),
  "C".repeat(36),
  `cC${"GggmGggmGgg"}${"D".repeat(10)}${"GggmGggmGgg"}cC`,
  `cC${"gggmgggmggg"}DwwwDDwwwD${"gggmgggmggg"}cC`,
  `cC${"gggmgggmggg"}DwwwDDwwwD${"gggmgggmggg"}cC`,
  `cC${"tttmtttmttt"}DwwwDDwwwD${"tttmtttmttt"}cC`,
];

const lights: Art = [`..${bay(".l.", ".")}..${bay(".l.", ".")}..`];

const rail: Art = ["r".repeat(36), "r...".repeat(9)];

const parapet: Art = ["C".repeat(36), "c".repeat(36)];

const plinth: Art = ["d".repeat(38), "C".repeat(38)];

const ground: Art = ["nnnN".repeat(15).slice(0, 58)];

const tower: Art = Array.from({ length: 18 }, () => [
  "yyyy",
  "yY.y",
  "y.Yy",
]).flat();

const jib: Art = ["y".repeat(44), "y.Y.".repeat(11), "Y".repeat(44)];

const apex: Art = ["oo", "YY", "YY", "YY", "YY"];

const ties: Art = [
  strip(42, "o", [24, 31], [35, 36]),
  strip(42, "o", [16, 23], [37, 38]),
  strip(42, "o", [8, 15], [39, 40]),
  strip(42, "o", [0, 7], [41, 41]),
];

const cab: Art = ["oooo", "okko", "okko", "oyyo", "oooo"];

const counterweight: Art = ["xxxxx", "xoxox", "xxxxx"];

const trolley: Art = ["ooooo"];

const hook: Art = ["....ooo....."];

const load: Art = [
  "...o...o....",
  ".oo.....oo..",
  "cccccccccccc",
  "dddddddddddd",
];

const blocks: Art = ["..dddd..", "..CCCC..", "dddddddd", "CCCCCCCC"];

const cone: Art = ["..q..", "..Q..", ".qqq.", ".QQQ.", "qqqqq"];

const sand: Art = ["...nN...", "..nnnN..", ".nnnnnN.", "nnnnnnnN"];

const tree: Art = [
  "...eee...",
  "..eeeEe..",
  ".eeeeeEe.",
  "eeEeeeeeE",
  "eeeeeEeeE",
  ".eEeeeeE.",
  "..eeEee..",
  "....T....",
  "....T....",
  "....T....",
  ".ddddddd.",
  ".CCCCCCC.",
];

const settle = (at: number): Cue => ({
  name: "landing-settle",
  at,
  length: 0.3,
  timing: "steps(3)",
});

const top = (index: number) => 54 - 6 * index;

const until = (index: number) =>
  index + 1 < beats.floors ? floorAt(index + 1) : beats.built;

export function Site() {
  const storeys = Array.from({ length: beats.floors }, (_, index) => index);

  return (
    <svg
      aria-hidden="true"
      className="landing-site"
      viewBox="0 0 58 63"
      shapeRendering="crispEdges"
    >
      <Pixels art={ground} palette={palette} x={0} y={62} />
      <Pixels art={plinth} palette={palette} x={9} y={60} />
      {storeys.map((index) => (
        <Pixels
          key={index}
          art={index === 0 ? lobby : floor}
          palette={palette}
          x={10}
          y={top(index)}
          style={play(hideUntil(floorAt(index)), settle(floorAt(index)))}
        />
      ))}
      {storeys.map((index) => (
        <Pixels
          key={index}
          art={rail}
          palette={palette}
          x={10}
          y={top(index) - 2}
          style={play(show(floorAt(index), until(index)))}
        />
      ))}
      {storeys.slice(1).map((index) => (
        <Pixels
          key={index}
          art={lights}
          palette={palette}
          x={10}
          y={top(index) + 2}
          style={play(hideUntil(beats.built + 0.2 + 0.15 * index))}
        />
      ))}
      <Pixels
        art={parapet}
        palette={palette}
        x={10}
        y={top(beats.floors - 1) - 2}
        style={play(hideUntil(beats.built), settle(beats.built))}
      />
      <g
        style={play(show(0, beats.cleared), {
          name: "landing-depart",
          at: beats.built + 0.1,
          length: 0.8,
          timing: "steps(8)",
          fill: "forwards",
        })}
      >
        <Pixels art={ties} palette={palette} x={16} y={4} />
        <Pixels art={apex} palette={palette} x={49} y={3} />
        <Pixels art={jib} palette={palette} x={14} y={8} />
        <Pixels art={tower} palette={palette} x={48} y={8} />
        <Pixels art={cab} palette={palette} x={44} y={11} />
        <Pixels art={counterweight} palette={palette} x={53} y={11} />
        <Pixels art={trolley} palette={palette} x={25} y={11} />
        <g clipPath="url(#landing-cable)">
          <clipPath id="landing-cable">
            <rect x={0} y={12} width={58} height={51} />
          </clipPath>
          <g
            style={play({
              name: "landing-hook",
              at: beats.build,
              length: beats.floor * beats.floors,
              timing: "steps(6)",
            })}
          >
            <rect x={27} y={-48} width={1} height={62} fill="#4f4a44" />
            <Pixels art={hook} palette={palette} x={22} y={14} />
            <Pixels
              art={load}
              palette={palette}
              x={22}
              y={15}
              style={play({
                name: "landing-load",
                at: beats.build,
                length: beats.floor * beats.floors,
                timing: "step-end",
                fill: "forwards",
              })}
            />
          </g>
        </g>
        <Pixels art={blocks} palette={palette} x={0} y={58} />
        <Pixels art={cone} palette={palette} x={18} y={57} />
        <Pixels art={cone} palette={palette} x={36} y={57} />
        <Pixels art={sand} palette={palette} x={50} y={58} />
      </g>
      <Pixels
        art={tree}
        palette={palette}
        x={0}
        y={50}
        style={play(hideUntil(beats.cleared), settle(beats.cleared))}
      />
      <Pixels
        art={tree}
        palette={palette}
        x={47}
        y={50}
        style={play(
          hideUntil(beats.cleared + 0.15),
          settle(beats.cleared + 0.15),
        )}
      />
    </svg>
  );
}
