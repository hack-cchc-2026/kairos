import { type Art, type Palette, Pixels } from "./pixels";
import { beats, type Cue, hideUntil, play, show } from "./timeline";

const mirror = (art: Art): Art =>
  art.map((row) => row.split("").reverse().join(""));

const flip = (art: Art): Art => [...art].reverse();

const shared = [
  ["o", "#1c1611"],
  ["s", "#fdbe88"],
  ["w", "#ffffff"],
  ["m", "#c8402a"],
  ["y", "#ffd21a"],
  ["Y", "#e09d00"],
  ["g", "#f2c230"],
  ["G", "#c8951c"],
  ["v", "#d5dce4"],
  ["r", "#e3343b"],
  ["R", "#ad1f2b"],
  ["p", "#f4f6fb"],
  ["q", "#7fa6e8"],
  ["t", "#d9dee8"],
] as const;

const bob: Palette = new Map([
  ...shared,
  ["h", "#2a1d14"],
  ["c", "#f8a51d"],
  ["C", "#e4561d"],
  ["a", "#f8a51d"],
  ["A", "#e4561d"],
  ["b", "#2466e8"],
  ["B", "#1546b0"],
  ["l", "#e4c885"],
  ["L", "#a8812f"],
  ["k", "#9a4a12"],
]);

const owner: Palette = new Map([
  ...shared,
  ["h", "#6b3b1f"],
  ["H", "#93582f"],
  ["c", "#138a80"],
  ["C", "#0b6a63"],
  ["a", "#138a80"],
  ["A", "#0f7a71"],
  ["i", "#fbf1d6"],
  ["b", "#1f2d5c"],
  ["B", "#141f45"],
  ["k", "#7a3e12"],
]);

const bobBody: Art = [
  "......oooooo......",
  "....oohhhhhhoo....",
  "...ohhhhhhhhhhho..",
  "..ohhhhhhhhhhhhho.",
  "..ohhhhhhhhhhhhho.",
  "..ohhsssshhssshho.",
  "..ohswwsssswwssho.",
  "..ohsowssssowssho.",
  "..ohsowssssowssho.",
  "..ossssssssssssso.",
  "..osssosssossssso.",
  "...osssooosssso...",
  "....ooosssssooo...",
  "...ocCbccccbCco...",
  "...oCcybbbbycCo...",
  "...ocCbbBBbbCco...",
  "...oCcbbbbbbcCo...",
  "...ollLlyylLllo...",
  "...obbbbbbbbbbo...",
  "...obbbbbbbbbbo...",
];

const ownerBody: Art = [
  "......oooooo......",
  "....oohhhhhhoo....",
  "...ohhhhhhhhhHho..",
  "..ohhhhhhhhhhhHho.",
  "..ohhhhhhhhhhhhho.",
  "..ohhhhhhhsssshho.",
  "..ohhswwssswwshho.",
  "..ohhswossswoshho.",
  "..ohhswossswoshho.",
  "..ohhssssssssshho.",
  "..ohhsssosssosgho.",
  "..ohhssssooosshho.",
  "..ooooosssssooooo.",
  "...occiiiiiicco...",
  "...occcCiiCccco...",
  "...occccCCcccco...",
  "...occccgccccco...",
  "...occcccccccco...",
  "...oCCCCCCCCCCo...",
  "...obbbbbbbbbbo...",
];

const standing: Art = [
  "...obbbboobbbbo...",
  "...obbbboobbbbo...",
  "...obBbboobbBbo...",
  "...obbbboobbbbo...",
  "..okkkkkookkkkko..",
  "..oooooooooooooo..",
];

const striding: Art = [
  "...obbbboobbbbo...",
  "...obbbboobbbbo...",
  "...obBbboobbBbo...",
  "..okkkkkoobbbbo...",
  "..ooooooookkkkko..",
  ".........ooooooo..",
];

const armDown: Art = [".oo", "oaA", "oAa", "oaA", "oss", "oss", ".oo"];

const reach: Art = [".ooooooo", "ossaAaAa", "ossAaAaA", ".ooooooo"];

const raised: Art = [
  "....ooo.",
  "...ossso",
  "...ossso",
  "...oaAo.",
  "..oaAo..",
  "..oAao..",
  ".oaAo...",
  ".oAao...",
  "aAo.....",
  "oo......",
];

const plan: Art = [
  "oooooooooooooooooo",
  "otppppppppppppppto",
  "ospqqqqqpqqqqqqpso",
  "ospqpppqpqppppqpso",
  "otpqqqqqqqqqqqqpto",
  "otppppppppppppppto",
  "oooooooooooooooooo",
];

const helmet: Art = [
  "......oooooo......",
  "....ooyyyyyyoo....",
  "...oyyyyooyyyyo...",
  "..oyyyyyoyoyyyyo..",
  "..oyyyyyooyyyyyo..",
  "..oyyyyyoyoyyyyo..",
  "..oyyyyyooyyyyyo..",
  "oYYYYYYYYYYYYYYYYo",
  "oooooooooooooooooo",
];

const smallHelmet: Art = [
  "...oooo...",
  ".ooyyyyoo.",
  "oyyyyyyyyo",
  "oyyyyyyyyo",
  "oYYYYYYYYo",
  "oooooooooo",
];

const scissorsOpen: Art = [
  ".....vv",
  "ogo.v..",
  "...o...",
  "ogo.v..",
  ".....vv",
];

const scissorsShut: Art = [
  ".......",
  "ogo....",
  "...ovvv",
  "ogo....",
  ".......",
];

const post: Art = [
  ".ooo.",
  "oggGo",
  "oGGGo",
  ".ooo.",
  ".ogo.",
  ".ogo.",
  ".ogo.",
  ".ogo.",
  ".ogo.",
  "oggGo",
  "ooooo",
];

const ribbon: Art = ["r".repeat(46), "R".repeat(46)];

const ribbonLeft: Art = [
  `${"r".repeat(25)}..`,
  `${"R".repeat(25)}r.`,
  `${".".repeat(25)}Rr`,
];

const ribbonRight: Art = [
  `..${"r".repeat(15)}`,
  `.r${"R".repeat(15)}`,
  `rR${".".repeat(15)}`,
];

const star: Art = ["..y..", "..y..", "yywyy", "..y..", "..y.."];

const ding: Art = ["y...", "..y.", "....", ".y.y"];

export type Pose = { art: Art; x: number; y: number };

const nearDown: Pose = { art: armDown, x: 0, y: 13 };
export const farDown: Pose = { art: mirror(armDown), x: 15, y: 13 };
const ownerReach: Pose = { art: mirror(reach), x: 15, y: 14 };
const bobReach: Pose = { art: reach, x: -5, y: 14 };
export const ownerCut: Pose = { art: flip(raised), x: 15, y: 13 };
const bobRaised: Pose = { art: raised, x: 15, y: 5 };
const bobBothRaised: Pose = { art: mirror(raised), x: -5, y: 5 };

function Layer({
  poses,
  palette,
  cues,
  className,
}: {
  poses: Pose[];
  palette: Palette;
  cues: Cue[];
  className?: string;
}) {
  return (
    <g className={className} style={play(...cues)}>
      {poses.map((pose, index) => (
        <Pixels
          key={index}
          art={pose.art}
          palette={palette}
          x={pose.x}
          y={pose.y}
        />
      ))}
    </g>
  );
}

const stride = 0.5;
const strides = beats.meet / stride;

const walking: Cue = {
  name: "landing-blink-in",
  at: 0,
  length: stride,
  timing: "step-end",
  count: strides,
};

const planted: Cue = {
  name: "landing-blink",
  at: 0,
  length: stride,
  timing: "step-end",
  count: strides,
};

const handshake: Cue = {
  name: "landing-shake",
  at: beats.meet + 0.3,
  length: 0.24,
  timing: "step-end",
  count: 5,
};

const cheer = (at: number): Cue => ({
  name: "landing-jump",
  at,
  length: 0.5,
  timing: "step-end",
  count: 4,
});

const settle = (at: number): Cue => ({
  name: "landing-settle",
  at,
  length: 0.3,
  timing: "steps(3)",
});

function Legs({ palette }: { palette: Palette }) {
  return (
    <>
      <Layer
        poses={[{ art: standing, x: 0, y: 20 }]}
        palette={palette}
        cues={[planted]}
      />
      <Layer
        poses={[{ art: striding, x: 0, y: 20 }]}
        palette={palette}
        cues={[{ ...walking, reveals: true }]}
      />
    </>
  );
}

function Owner() {
  return (
    <g
      style={play({
        name: "landing-arrive-left",
        at: 0,
        length: beats.meet,
        timing: "steps(12)",
      })}
    >
      <g
        style={play(
          {
            name: "landing-hop",
            at: 0,
            length: stride,
            timing: "step-end",
            count: strides,
          },
          cheer(beats.cut + 0.3),
        )}
      >
        <Pixels art={ownerBody} palette={owner} />
        <Legs palette={owner} />
        <Layer
          poses={[nearDown, farDown]}
          palette={owner}
          cues={[show(0, beats.meet)]}
        />
        <Layer
          poses={[nearDown, ownerReach]}
          palette={owner}
          cues={[show(beats.meet, beats.shaken), handshake]}
        />
        <Layer
          poses={[nearDown, farDown, { art: plan, x: 0, y: 15 }]}
          palette={owner}
          cues={[show(beats.shaken, beats.snip), settle(beats.shaken)]}
        />
        <Layer
          poses={[nearDown, ownerCut, { art: scissorsOpen, x: 22, y: 19 }]}
          palette={owner}
          cues={[show(beats.snip, beats.cut)]}
        />
        <Layer
          poses={[nearDown, ownerCut, { art: scissorsShut, x: 22, y: 19 }]}
          palette={owner}
          cues={[hideUntil(beats.cut)]}
        />
      </g>
    </g>
  );
}

function Bob() {
  return (
    <g
      style={play({
        name: "landing-arrive-right",
        at: 0,
        length: beats.meet,
        timing: "steps(12)",
      })}
    >
      <g
        style={play(
          {
            name: "landing-hop",
            at: stride / 2,
            length: stride,
            timing: "step-end",
            count: strides - 1,
          },
          cheer(beats.cut + 0.2),
        )}
      >
        <Pixels art={bobBody} palette={bob} />
        <Legs palette={bob} />
        <Layer
          poses={[nearDown, farDown]}
          palette={bob}
          cues={[show(0, beats.meet)]}
        />
        <Layer
          poses={[bobReach, farDown]}
          palette={bob}
          cues={[show(beats.meet, beats.shaken), handshake]}
        />
        <Layer
          poses={[nearDown, bobRaised]}
          palette={bob}
          cues={[show(beats.shaken, beats.cut)]}
        />
        <Layer
          poses={[bobBothRaised, bobRaised]}
          palette={bob}
          cues={[hideUntil(beats.cut)]}
        />
        <Layer
          poses={[{ art: smallHelmet, x: 13, y: 16 }]}
          palette={bob}
          cues={[show(0, beats.shaken)]}
        />
        <Layer
          poses={[{ art: smallHelmet, x: 15, y: -2 }]}
          palette={bob}
          cues={[
            show(beats.shaken, beats.helmeted),
            {
              name: "landing-lift",
              at: beats.shaken,
              length: beats.helmeted - beats.shaken,
              timing: "steps(6)",
            },
          ]}
        />
        <Layer
          poses={[{ art: helmet, x: 0, y: -3 }]}
          palette={bob}
          cues={[hideUntil(beats.helmeted), settle(beats.helmeted)]}
        />
        <Layer
          poses={[{ art: ding, x: 17, y: -5 }]}
          palette={bob}
          cues={[show(beats.helmeted, beats.helmeted + 0.6)]}
        />
      </g>
    </g>
  );
}

const sparks = [
  { x: 21, y: 8, w: 2, h: 1, fill: "#f2c230" },
  { x: 24, y: 5, w: 1, h: 2, fill: "#f07a2a" },
  { x: 33, y: 6, w: 1, h: 2, fill: "#2bb3a6" },
  { x: 35, y: 10, w: 2, h: 1, fill: "#f2c230" },
  { x: 20, y: 12, w: 1, h: 2, fill: "#f07a2a" },
  { x: 36, y: 14, w: 1, h: 2, fill: "#2bb3a6" },
];

const confetti = [
  { x: 6, y: -4, w: 2, h: 1, fill: "#e3343b" },
  { x: 11, y: 2, w: 1, h: 2, fill: "#2466e8" },
  { x: 14, y: -8, w: 2, h: 1, fill: "#f2c230" },
  { x: 18, y: 0, w: 1, h: 2, fill: "#2bb3a6" },
  { x: 21, y: -5, w: 2, h: 1, fill: "#f07a2a" },
  { x: 25, y: 4, w: 1, h: 2, fill: "#e3343b" },
  { x: 27, y: -9, w: 1, h: 2, fill: "#2466e8" },
  { x: 30, y: -2, w: 2, h: 1, fill: "#46b04a" },
  { x: 33, y: 6, w: 1, h: 2, fill: "#f2c230" },
  { x: 35, y: -7, w: 2, h: 1, fill: "#e3343b" },
  { x: 38, y: 1, w: 1, h: 2, fill: "#f07a2a" },
  { x: 41, y: -4, w: 2, h: 1, fill: "#2466e8" },
  { x: 44, y: 4, w: 1, h: 2, fill: "#46b04a" },
  { x: 47, y: -6, w: 2, h: 1, fill: "#f2c230" },
  { x: 50, y: 1, w: 1, h: 2, fill: "#e3343b" },
  { x: 9, y: 8, w: 1, h: 2, fill: "#f2c230" },
  { x: 46, y: 10, w: 2, h: 1, fill: "#2bb3a6" },
  { x: 3, y: 3, w: 1, h: 2, fill: "#46b04a" },
];

export function Cast() {
  return (
    <svg
      aria-hidden="true"
      className="landing-cast"
      viewBox="0 0 56 32"
      shapeRendering="crispEdges"
    >
      <Layer
        poses={[
          { art: post, x: 1, y: 21 },
          { art: post, x: 50, y: 21 },
        ]}
        palette={bob}
        cues={[hideUntil(beats.ribbon), settle(beats.ribbon)]}
      />
      <g transform="translate(7 3)">
        <Owner />
      </g>
      <g transform="translate(32 3)">
        <Bob />
      </g>
      <Layer
        poses={[{ art: ribbon, x: 5, y: 25 }]}
        palette={bob}
        cues={[show(beats.ribbon, beats.cut), settle(beats.ribbon)]}
      />
      <Layer
        poses={[
          { art: ribbonLeft, x: 5, y: 25 },
          { art: ribbonRight, x: 34, y: 25 },
        ]}
        palette={bob}
        cues={[hideUntil(beats.cut)]}
      />
      <Layer
        poses={[{ art: star, x: 26, y: 8 }]}
        palette={bob}
        cues={[
          show(beats.meet + 0.2, beats.shaken),
          {
            name: "landing-blink",
            at: beats.meet + 0.2,
            length: 0.4,
            timing: "step-end",
            count: 4,
          },
        ]}
      />
      <g className="landing-burst-handshake">
        {sparks.map((spark, index) => (
          <rect
            key={index}
            x={spark.x}
            y={spark.y}
            width={spark.w}
            height={spark.h}
            fill={spark.fill}
            style={play(show(beats.meet + 0.2, beats.shaken), {
              name: "landing-burst",
              at: beats.meet + 0.2 + (index % 3) * 0.08,
              length: 0.6,
              timing: "steps(4)",
              fill: "backwards",
            })}
          />
        ))}
      </g>
      <g className="landing-burst-party">
        {confetti.map((piece, index) => (
          <rect
            key={index}
            x={piece.x}
            y={piece.y}
            width={piece.w}
            height={piece.h}
            fill={piece.fill}
            style={play(hideUntil(beats.cut), {
              name: "landing-burst",
              at: beats.cut + (index % 4) * 0.1,
              length: 0.9,
              timing: "steps(6)",
              fill: "backwards",
            })}
          />
        ))}
      </g>
    </svg>
  );
}
