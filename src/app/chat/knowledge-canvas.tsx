"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  MinusIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  RotateCcwIcon,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  layout,
  levelOrder,
  levels,
  trail,
  type GraphIndex,
  type Level,
} from "./graph";
import { GraphEngine } from "./knowledge-engine";

type Tool = {
  Icon: LucideIcon;
  name: string;
  act: (engine: GraphEngine) => void;
};

type Props = {
  index: GraphIndex;
  selected: string;
  choose: (key: string) => void;
};

function Breadcrumb({ index, selected }: Omit<Props, "choose">) {
  const nodes = trail(index, selected).slice(1);
  if (!nodes.length) return null;
  return (
    <div className="mapBreadcrumb">
      {nodes.map(({ key, label }, i) => (
        <span key={key}>
          {i > 0 && <span className="divider"> / </span>}
          {label}
        </span>
      ))}
    </div>
  );
}

// The 3D canvas with its labels, tooltip, level switch and camera tools. The
// engine owns the animation; React owns the controls around it.
export function Diagram({ index, selected, choose }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const engine = useRef<GraphEngine | null>(null);
  const chosen = useRef(choose);
  const [level, setLevel] = useState<Level>(0);
  const [spinning, setSpinning] = useState(true);

  useLayoutEffect(() => {
    chosen.current = choose;
  });

  useEffect(() => {
    if (!canvas.current || !labels.current || !tip.current) return;
    const parts = {
      canvas: canvas.current,
      labels: labels.current,
      tip: tip.current,
    };
    const created = new GraphEngine(parts, index, layout(index), {
      choose: (key) => chosen.current(key),
      level: setLevel,
      spin: setSpinning,
    });
    engine.current = created;
    return () => {
      created.destroy();
      engine.current = null;
    };
  }, [index]);

  useEffect(() => {
    engine.current?.select(selected);
  }, [index, selected]);

  const spin = spinning
    ? { Icon: PauseIcon, name: "Pausar giro" }
    : { Icon: PlayIcon, name: "Iniciar giro" };
  const tools: Tool[] = [
    { Icon: MinusIcon, name: "Alejar", act: (e) => e.zoomBy(0.72) },
    { Icon: PlusIcon, name: "Acercar", act: (e) => e.zoomBy(1.4) },
    { ...spin, act: (e) => e.toggleSpin() },
    { Icon: RotateCcwIcon, name: "Restablecer mapa", act: (e) => e.reset() },
  ];
  const run = (act: Tool["act"]) => {
    if (engine.current) act(engine.current);
  };

  return (
    <div className="diagram" data-level={level}>
      <div className="stage">
        <canvas
          ref={canvas}
          tabIndex={0}
          aria-label="Grafo tridimensional. Arrastra o usa las flechas para girar. Acerca con la rueda o con el signo más. Usa Inicio para volver."
        />
        <div className="cloudLabels" ref={labels} aria-hidden="true" />
        <div className="tip" ref={tip} hidden />
        {level > 0 && <Breadcrumb index={index} selected={selected} />}
      </div>
      <div className="atlasBar">
        <div className="scales" role="group" aria-label="Nivel del grafo">
          {levelOrder.map((value) => (
            <Button
              key={value}
              size="sm"
              variant="ghost"
              aria-pressed={value === level}
              onClick={() => run((e) => e.setLevel(value))}
            >
              {levels[value].name}
            </Button>
          ))}
        </div>
        <div className="mapTools">
          {tools.map(({ Icon, name, act }) => (
            <Button
              key={name}
              size="icon-sm"
              variant="ghost"
              title={name}
              aria-label={name}
              onClick={() => run(act)}
            >
              <Icon />
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
