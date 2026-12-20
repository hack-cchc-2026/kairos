import { Fragment } from "react";
import { Blueprint } from "./blueprint";
import { Cast } from "./cast";
import { Player } from "./player";
import { Site } from "./site";
import { beats, play } from "./timeline";
import "./story.css";

function Words({
  text,
  start,
  interval,
}: {
  text: string;
  start: number;
  interval: number;
}) {
  return text.split(" ").map((word, index) => (
    <Fragment key={index}>
      {index > 0 && " "}
      <span
        style={play({
          name: "landing-word",
          at: start + interval * index,
          length: 0.42,
          timing: "ease-out",
          fill: "backwards",
        })}
      >
        {word}
      </span>
    </Fragment>
  ));
}

function Skyline() {
  return (
    <svg
      aria-hidden="true"
      className="landing-sky"
      viewBox="0 0 160 120"
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
    >
      <g fill="white" opacity=".78">
        <path d="M11 24h7v-3h4v-4h12v4h6v3h6v3H11zM111 13h7V9h10V6h12v4h5v3h6v3h-40zM61 39h7v-3h12v3h6v2H61z" />
      </g>
      <path
        fill="currentColor"
        opacity=".16"
        d="M0 96h13V78h7v-3h3v3h8v10h10V69h12v4h8v18h7v-6h10V66h14v16h14V58h15v33h7V77h9V63h14v19h9v38H0z"
      />
      <path
        fill="currentColor"
        opacity=".22"
        d="M0 99h20V92h9v8h15v-5h8v-9h16v14h28v-6h11V80h11v9h6v13h17V85h19v35H0z"
      />
    </svg>
  );
}

export function LandingStory() {
  return (
    <Player length={beats.end}>
      <div className="landing-plan" />
      <Skyline />
      <div className="landing-stage">
        <div className="landing-copy">
          <h1
            style={play({
              name: "landing-intro",
              at: 0,
              length: beats.promise / 0.4,
              timing: "ease-in",
              reveals: true,
            })}
          >
            <Words
              text="La productividad de la construcción comienza antes de poner la"
              start={0.1}
              interval={0.095}
            />{" "}
            <strong>
              <Words text="primera piedra." start={1.12} interval={0.12} />
            </strong>
          </h1>
          <p className="landing-promise">
            <Words
              text="Inteligencia artificial que trabaja para quienes construyen y que impacta a"
              start={beats.promise}
              interval={beats.floor / 4}
            />{" "}
            <strong>
              <Words
                text="todo el país."
                start={beats.promise + beats.floor * 3}
                interval={0.15}
              />
            </strong>
          </p>
        </div>
        <Blueprint />
        <Site />
        <Cast />
        <div className="landing-labels">
          <span>Mandantes</span>
          <span>Proveedores</span>
        </div>
      </div>
    </Player>
  );
}
