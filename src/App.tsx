import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  forceCollide,
  forceCenter,
  forceManyBody,
  forceSimulation,
  format,
  hierarchy,
  interpolateTurbo,
  pack,
  scaleSequentialSqrt,
} from "d3";
import "./App.css";

type ObservableNode = {
  id: string;
  name: string;
  value?: number;
  size?: number;
  colour?: string;
  children?: ObservableNode[];
};

type SimNode = {
  key: string;
  depth: number;
  r: number;
  startR: number;
  targetR: number;
  value: number;
  label: string;
  hasChildren: boolean;
  targetX: number;
  targetY: number;
  startTargetX: number;
  startTargetY: number;
  data: ObservableNode;
  path: string[];
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
};

const width = 900;
const height = 900;

const appliances: ObservableNode[] = [
  { id: "router", name: "Router", colour: "#d1b3ff" },
  { id: "modem", name: "Modem", colour: "#c3a0ff" },
  { id: "nas", name: "NAS", colour: "#b58bff" },
  { id: "smart-tv", name: "Smart TV", colour: "#a678ff" },
  { id: "console", name: "Game Console", colour: "#9a68f7" },
  { id: "laptop", name: "Work Laptop", colour: "#8f58f0" },
  { id: "tablet", name: "Tablet", colour: "#8450e6" },
  { id: "phone", name: "Phone Charger", colour: "#7846dd" },
  { id: "speaker", name: "Smart Speaker", colour: "#6d3ed4" },
  { id: "camera", name: "Security Camera", colour: "#6136cb" },
];

const generateSample = (): ObservableNode => ({
  id: "network",
  name: "Network consumption",
  children: appliances.map((appliance) => ({
    ...appliance,
    value: Math.floor(Math.random() * 100) + 1,
  })),
});

function App() {
  const [data, setData] = useState<ObservableNode>(() => generateSample());
  const [nodes, setNodes] = useState<SimNode[]>([]);
  const previousPositions = useRef<
    Map<
      string,
      {
        x: number;
        y: number;
        r: number;
        targetX: number;
        targetY: number;
        targetR: number;
      }
    >
  >(new Map());

  const regenerateValues = useCallback(
    (current: ObservableNode): ObservableNode => ({
      ...current,
      children: appliances.map((appliance) => {
        const previous = current.children?.find(
          (child) => child.id === appliance.id,
        );

        return {
          ...appliance,
          ...previous,
          value: Math.floor(Math.random() * 100) + 1,
        };
      }),
    }),
    [],
  );

  const makeTargetForce = useCallback(
    (getProgress: () => number, strength = 0.25) => {
      let stored: SimNode[] = [];
      const force = (alpha: number) => {
        const t = getProgress();
        const k = strength * alpha;
        for (const node of stored) {
          const tx = node.startTargetX + (node.targetX - node.startTargetX) * t;
          const ty = node.startTargetY + (node.targetY - node.startTargetY) * t;
          const nx = node.x ?? tx;
          const ny = node.y ?? ty;
          node.vx = (node.vx ?? 0) + (tx - nx) * k;
          node.vy = (node.vy ?? 0) + (ty - ny) * k;
        }
      };
      (force as { initialize?: (nodes: SimNode[]) => void }).initialize = (
        newNodes: SimNode[],
      ) => {
        stored = newNodes;
      };
      return force;
    },
    [],
  );

  const root = useMemo(() => {
    const layout = pack<ObservableNode>().size([width, height]).padding(2);

    return layout(
      hierarchy<ObservableNode>(data)
        .sum((d) => d.value ?? d.size ?? 0)
        .sort(
          (a, b) =>
            (b.value ?? b.data.value ?? 0) - (a.value ?? a.data.value ?? 0),
        ),
    );
  }, [data]);

  const targets = useMemo<SimNode[]>(() => {
    const formatter = format(",d");
    return root.descendants().map((node) => {
      const path = node
        .ancestors()
        .map((d) => d.data.id ?? d.data.name ?? "root")
        .reverse();
      const key = path.join("__") || "root";
      const label =
        node.children === undefined
          ? `${path.join("/")} (${formatter(node.value ?? 0)})`
          : node.data.name;

      return {
        key,
        depth: node.depth,
        r: node.r,
        startR: node.r,
        targetR: node.r,
        value: node.value ?? 0,
        label,
        hasChildren: !!node.children,
        targetX: node.x,
        targetY: node.y,
        startTargetX: node.x,
        startTargetY: node.y,
        data: node.data,
        path,
      };
    });
  }, [root]);

  const handleRegenerate = useCallback(() => {
    setData((prev) => regenerateValues(prev));
  }, [regenerateValues]);

  useEffect(() => {
    const simTargets = targets.filter((node) => node.depth > 0);

    const prev = previousPositions.current;
    const simNodes = simTargets.map((target) => {
      const prior = prev.get(target.key);
      const startR = prior?.r ?? target.r;
      return {
        ...target,
        r: startR,
        startR,
        startTargetX: prior?.targetX ?? target.targetX,
        startTargetY: prior?.targetY ?? target.targetY,
        x: prior?.x ?? target.targetX,
        y: prior?.y ?? target.targetY,
      };
    });

    const start = performance.now();
    const totalDuration = 1000;

    const getProgress = () =>
      Math.min(1, (performance.now() - start) / totalDuration);

    const simulation = forceSimulation(simNodes)
      .alpha(0.45)
      .alphaDecay(0.02)
      .velocityDecay(0.2)
      .alphaTarget(0)
      .force(
        "center",
        forceCenter<SimNode>(width / 2, height / 2).strength(1.4),
      )
      .force("target", makeTargetForce(getProgress, 0.4))
      .force(
        "charge",
        forceManyBody<SimNode>().strength(
          (d) => -Math.max(2, d.targetR * 0.12),
        ),
      )
      .force(
        "collide",
        forceCollide<SimNode>((d) => Math.max(d.r, d.targetR) + 2).iterations(
          4,
        ),
      );

    setNodes(simNodes.map((node) => ({ ...node })));

    const tick = () => {
      const elapsed = performance.now() - start;
      const t = Math.min(1, elapsed / totalDuration);
      const eased = 1 - (1 - t) * (1 - t);
      simNodes.forEach((node) => {
        node.r = node.startR + (node.targetR - node.startR) * eased;
      });
      if (t < 1) {
        simulation.alpha(Math.max(simulation.alpha(), 0.12));
      } else {
        simulation.alphaTarget(0);
      }
      setNodes(simNodes.map((node) => ({ ...node })));
    };
    simulation.on("tick", tick);

    return () => {
      simulation.stop();
    };
  }, [makeTargetForce, targets]);

  useEffect(() => {
    const map = new Map<
      string,
      {
        x: number;
        y: number;
        r: number;
        targetX: number;
        targetY: number;
        targetR: number;
      }
    >();
    nodes.forEach((node) => {
      if (node.x !== undefined && node.y !== undefined) {
        map.set(node.key, {
          x: node.x,
          y: node.y,
          r: node.r,
          targetX: node.targetX,
          targetY: node.targetY,
          targetR: node.targetR,
        });
      }
    });
    previousPositions.current = map;
  }, [nodes]);

  const maxDepth = root.height || 1;
  const color = scaleSequentialSqrt([maxDepth, 0], (d) =>
    interpolateTurbo(d / (maxDepth || 1)),
  );

  return (
    <div className="page">
      <header>
        <div>
          <p className="eyebrow">Circle packing</p>
          <h1>Hierarchy overview</h1>
          <p className="lede">
            Each bubble scales to its value. Hover to see the device path and
            magnitude.
          </p>
        </div>
        <button
          type="button"
          className="ghost-button"
          onClick={handleRegenerate}
        >
          Regenerate sample
        </button>
      </header>

      <div className="chart-shell">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Circle packing chart"
        >
          {nodes
            .filter((node) => node.depth > 0)
            .map((node) => {
              const fill =
                node.data.colour ??
                (node.depth === 1
                  ? color(node.depth)
                  : color(maxDepth - node.depth * 0.7));
              const stroke = node.depth === 0 ? "#30313f" : "#10101922";

              return (
                <g
                  key={node.key}
                  transform={`translate(${node.x ?? node.targetX},${node.y ?? node.targetY})`}
                  className={node.hasChildren ? "node group" : "node leaf"}
                >
                  <circle
                    r={node.r}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={1}
                  />
                  {node.r > 20 && (
                    <text
                      textAnchor="middle"
                      alignmentBaseline="middle"
                      fill="#0c0c14"
                      style={{ fontSize: Math.min(14, node.r / 3) }}
                    >
                      {node.data.name}
                    </text>
                  )}
                  <title>{node.label}</title>
                </g>
              );
            })}
        </svg>
      </div>
    </div>
  );
}

export default App;
