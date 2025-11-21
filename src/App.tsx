import { useCallback, useMemo, useState } from "react";
import {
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

  const handleRegenerate = useCallback(() => {
    setData(generateSample());
  }, []);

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
          {root.descendants().map((node) => {
            const isRoot = node.depth === 0;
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
            const stroke = isRoot ? "#30313f" : "#10101922";

            return (
              <g
                key={`${node.data.name}-${node.depth}-${node.x}-${node.y}`}
                transform={`translate(${node.x},${node.y})`}
                className={node.children ? "node group" : "node leaf"}
              >
                {!isRoot && (
                  <circle
                    r={node.r}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={1}
                  />
                )}
                {!isRoot && node.r > 20 && (
                  <text
                    textAnchor="middle"
                    alignmentBaseline="middle"
                    fill="#0c0c14"
                    style={{ fontSize: Math.min(14, node.r / 3) }}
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
