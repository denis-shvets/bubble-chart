import {
  type ChangeEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  forceCenter,
  forceCollide,
  forceManyBody,
  forceSimulation,
  format,
  hierarchy,
  interpolateTurbo,
  pack,
  scaleSequentialSqrt,
} from "d3";
import type { HierarchyCircularNode, Simulation } from "d3";
import "./App.css";

type ObservableNode = {
  id: string;
  name: string;
  value?: number;
  size?: number;
  colour?: string;
  children?: ObservableNode[];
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

// d3 node with current/target radius for animation. We keep the d3 prototype
// methods (ancestors(), etc.) by extending the original node type.
type SimulatedNode = HierarchyCircularNode<ObservableNode> & {
  rCurrent?: number;
  rTarget?: number;
  vx?: number; // velocity x (force sim adds/uses this)
  vy?: number; // velocity y
};

// Build a sample root with random values per appliance.
const generateSample = (): ObservableNode => ({
  id: "network",
  name: "Network consumption",
  children: appliances.map((appliance) => ({
    ...appliance,
    value: Math.floor(Math.random() * 100) + 1,
  })),
});

// Clamp helpers are reused by the auto-update controls.
const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

// Nudge a handful of children up/down by a capped delta for auto updates.
const nudgeValues = (
  prev: ObservableNode,
  maxDelta: number,
): ObservableNode => {
  const children = prev.children ?? [];
  if (!children.length) return prev;

  const picks = children
    .map((_, idx) => idx)
    .sort(() => Math.random() - 0.5)
    .slice(0, Math.min(3, children.length));

  const updatedChildren = children.map((child, idx) => {
    if (!picks.includes(idx)) return child;
    const delta = Math.max(1, Math.round(Math.random() * maxDelta));
    const direction = Math.random() < 0.5 ? -1 : 1;
    const nextValue = clamp((child.value ?? 0) + delta * direction, 1, 100);
    return { ...child, value: nextValue };
  });

  return { ...prev, children: updatedChildren };
};

function App() {
  // Keep app data in state so regenerate only changes values, not structure.
  const [data, setData] = useState<ObservableNode>(() => generateSample());
  // Control the optional auto-update loop (interval + max delta).
  const [autoUpdating, setAutoUpdating] = useState(false);
  const [intervalMs, setIntervalMs] = useState(1200);
  const [maxDelta, setMaxDelta] = useState(12);

  // Compute packed layout from current data; only recalculates when data changes.
  const root = useMemo(() => {
    // pack() computes x/y/r from hierarchical values (not a force sim).
    const layout = pack<ObservableNode>().size([width, height]).padding(2);

    return layout(
      hierarchy<ObservableNode>(data)
        // sum() tells pack how to size leaves (uses value/size).
        .sum((d) => d.value ?? d.size ?? 0)
        // sort() makes larger nodes appear first so bigger bubbles nest first.
        .sort(
          (a, b) =>
            (b.value ?? b.data.value ?? 0) - (a.value ?? a.data.value ?? 0),
        ),
    );
  }, [data]);

  // Seed leaves as simulation nodes with animated radius fields.
  const [simulatedNodes, setSimulatedNodes] = useState<SimulatedNode[]>(() => {
    const leaves = root.leaves() as SimulatedNode[];
    leaves.forEach((node) => {
      node.rCurrent = node.r;
      node.rTarget = node.r;
    });
    return leaves;
  });
  const simulationRef = useRef<Simulation<SimulatedNode, undefined> | null>(
    null,
  );
  const radiusTweenRef = useRef<number | null>(null);

  // Ease radii from previous to next sizes and keep the force simmering.
  const startRadiusTween = useCallback(
    (initialMap: Map<string, number>, targetMap: Map<string, number>) => {
      if (radiusTweenRef.current) {
        cancelAnimationFrame(radiusTweenRef.current);
      }

      const duration = 1000;
      const start = performance.now();
      const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = easeOutCubic(t);

        setSimulatedNodes((nodes) =>
          nodes.map((node) => {
            const id = node.data.id ?? node.data.name;
            // r0 = old radius, r1 = new radius from pack layout.
            const r0 = initialMap.get(id) ?? node.r;
            const r1 = targetMap.get(id) ?? node.r;
            const rCurrent = r0 + (r1 - r0) * eased;
            node.rCurrent = rCurrent;
            node.rTarget = r1;
            return node;
          }),
        );

        if (simulationRef.current) {
          // Kick the sim so forces respond to new radii while tweening.
          simulationRef.current.alpha(0.3);
        }

        if (t < 1) {
          radiusTweenRef.current = requestAnimationFrame(tick);
        } else {
          radiusTweenRef.current = null;
        }
      };

      radiusTweenRef.current = requestAnimationFrame(tick);
    },
    [],
  );

  // Cleanup any pending tween on unmount.
  useEffect(
    () => () => {
      if (radiusTweenRef.current) {
        cancelAnimationFrame(radiusTweenRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (simulationRef.current) {
      return;
    }

    // Create the force simulation with charge, center, and collision.
    const simulation = forceSimulation(simulatedNodes)
      // charge: mild repulsion so nodes spread out.
      .force("charge", forceManyBody().strength(100).theta(0))
      // center: pull everything to the middle of the canvas.
      .force("center", forceCenter(width / 2, height / 2))
      // collision: prevent overlap based on current radius + padding.
      .force(
        "collision",
        forceCollide<SimulatedNode>().radius((d) => (d.rCurrent ?? d.r) + 5),
      )
      .on("tick", () => {
        // Trigger React to render new positions each tick.
        setSimulatedNodes((current) => [...current]);
      });

    simulationRef.current = simulation;

    return () => {
      simulation.stop();
      simulationRef.current = null;
    };
  }, [simulatedNodes]);

  useEffect(() => {
    // Re-seed leaves from the latest packed layout, keeping prior motion.
    setSimulatedNodes((current) => {
      const previousById = new Map(
        current.map((node) => [node.data.id ?? node.data.name, node]),
      );

      const next = root.leaves() as SimulatedNode[];
      next.forEach((node) => {
        const id = node.data.id ?? node.data.name;
        const prev = previousById.get(id);
        if (prev) {
          // Carry over positions/velocity so the sim continues smoothly.
          node.x = prev.x;
          node.y = prev.y;
          node.vx = prev.vx;
          node.vy = prev.vy;
          node.rCurrent = prev.rCurrent ?? prev.r ?? node.r;
        } else {
          node.rCurrent = node.r;
        }
        node.rTarget = node.r;
      });

      const initialMap = new Map(
        next.map((node) => {
          const id = node.data.id ?? node.data.name;
          const prev = previousById.get(id);
          const startRadius = prev?.rCurrent ?? prev?.r ?? node.r;
          return [id, startRadius];
        }),
      );
      const targetMap = new Map(
        next.map((node) => [
          node.data.id ?? node.data.name,
          node.rTarget ?? node.r,
        ]),
      );
      startRadiusTween(initialMap, targetMap);

      if (simulationRef.current) {
        // Point simulation at the new nodes and wake it up.
        simulationRef.current.nodes(next);
        simulationRef.current.alpha(0.9).restart();
      }

      return next;
    });
  }, [root, startRadiusTween]);

  const handleRegenerate = useCallback(() => {
    // Only randomize values; keep identities stable for smooth animation.
    setData((current) => ({
      ...current,
      children:
        current.children?.map((child) => ({
          ...child,
          value: Math.floor(Math.random() * 100) + 1,
        })) ?? [],
    }));
  }, []);

  // Flip the auto-updating interval on/off.
  const toggleAuto = useCallback(() => {
    setAutoUpdating((prev) => !prev);
  }, []);

  // Keep the timer interval in bounds.
  const handleIntervalChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const next = Number(event.target.value);
      setIntervalMs(clamp(Number.isFinite(next) ? next : 1200, 200, 10000));
    },
    [],
  );

  // Keep the max delta (per tick) in bounds.
  const handleDeltaChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const next = Number(event.target.value);
      setMaxDelta(clamp(Number.isFinite(next) ? next : 8, 1, 50));
    },
    [],
  );

  // Auto-update loop: nudge a few random leaves every interval.
  useEffect(() => {
    if (!autoUpdating) return undefined;

    const id = window.setInterval(() => {
      setData((prev) => nudgeValues(prev, maxDelta));
    }, intervalMs);

    return () => clearInterval(id);
  }, [autoUpdating, intervalMs, maxDelta]);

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
        <div className="controls">
          <div className="button-row">
            <button
              type="button"
              className="ghost-button"
              onClick={handleRegenerate}
            >
              Regenerate sample
            </button>
            <button
              type="button"
              className={`ghost-button ${autoUpdating ? "active" : ""}`}
              onClick={toggleAuto}
            >
              {autoUpdating ? "Stop auto updates" : "Start auto updates"}
            </button>
          </div>
          <div className="input-row">
            <label className="control">
              <span>Update every (ms)</span>
              <input
                type="number"
                min={200}
                max={10000}
                step={100}
                value={intervalMs}
                onChange={handleIntervalChange}
              />
            </label>
            <label className="control">
              <span>Max delta per tick</span>
              <input
                type="number"
                min={1}
                max={50}
                step={1}
                value={maxDelta}
                onChange={handleDeltaChange}
              />
            </label>
          </div>
        </div>
      </header>

      <div className="chart-shell">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Circle packing chart"
        >
          {simulatedNodes.map((node) => {
            const fill =
              node.data.colour ??
              (node.depth === 1
                ? color(node.depth)
                : color(maxDepth - node.depth * 0.7));
            const label =
              node.children === undefined
                ? `${node
                    .ancestors()
                    .map((d) => d.data.name)
                    .reverse()
                    .join("/")} (${format(",d")(node.value ?? 0)})`
                : node.data.name;
            const stroke = "#10101922";

            return (
              <g
                key={node.data.id ?? node.data.name}
                transform={`translate(${node.x},${node.y})`}
                className={node.children ? "node group" : "node leaf"}
              >
                <circle
                  r={node.rCurrent ?? node.r}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={1}
                />
                {(node.rCurrent ?? node.r) > 20 && (
                  <text
                    textAnchor="middle"
                    alignmentBaseline="middle"
                    fill="#0c0c14"
                    style={{
                      fontSize: Math.min(14, (node.rCurrent ?? node.r) / 3),
                    }}
                  >
                    {node.data.name}
                  </text>
                )}
                <title>{label}</title>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export default App;
