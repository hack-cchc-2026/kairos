import { beats, floorAt, hideUntil, play } from "./timeline";

const levels = ["±0.00", "+4.00", "+8.00", "+12.00", "+16.00", "+20.00"];
const base = 300;
const storey = 52;
const levelY = (index: number) => base - storey * index;

const slabs = levels
  .slice(1)
  .map((_, index) => {
    const y = levelY(index + 1);
    return `M14 ${y}H256M14 ${y + 5}H256`;
  })
  .join("");

const windows = [2, 3, 4, 5]
  .map((index) => {
    const top = levelY(index) + 14;
    return `M34 ${top}H236V${top + 30}H34ZM84 ${top}V${top + 30}M134 ${top}V${top + 30}M184 ${top}V${top + 30}`;
  })
  .join("");

const building = `M20 ${levelY(5)}V${base}M250 ${levelY(5)}V${base}${slabs}${windows}M34 254H112V300M158 300V254H236M112 254H158M135 254V300M30 300c0-14 8-20 16-16c4-10 18-8 20 2c8-2 12 6 8 14M196 300c0-12 8-18 16-14c6-10 18-6 18 4c8 0 10 6 6 10`;

const marks = levels
  .map((_, index) => `M300 ${levelY(index)}m-5 -9h10l-5 8z`)
  .join("");

export function Blueprint() {
  return (
    <svg aria-hidden="true" className="landing-blueprint" viewBox="0 0 420 320">
      <path className="landing-ground-line" d="M0 300.5H420" />
      <path
        className="landing-drawing"
        pathLength={1}
        d={building}
        style={play({
          name: "landing-draw",
          at: 0.2,
          length: 2.6,
          timing: "ease-out",
          fill: "backwards",
        })}
      />
      <g className="landing-levels" style={play(hideUntil(1.6))}>
        <path d={`M300 ${levelY(5)}V${base}`} />
        {levels.map((_, index) => (
          <path
            key={index}
            className="landing-leader"
            d={`M258 ${levelY(index)}H292`}
          />
        ))}
        <path d={marks} />
        {levels.map((level, index) => (
          <text key={level} x={312} y={levelY(index) - 2}>
            {level}
          </text>
        ))}
      </g>
      <g className="landing-reached">
        {levels.map((level, index) => (
          <g
            key={level}
            style={play(
              hideUntil(index === 0 ? beats.build : floorAt(index - 1)),
            )}
          >
            <path d={`M300 ${levelY(index)}m-5 -9h10l-5 8z`} />
            <text x={312} y={levelY(index) - 2}>
              {level}
            </text>
          </g>
        ))}
      </g>
    </svg>
  );
}
