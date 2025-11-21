import { useMemo } from "react";
import {
  format,
  hierarchy,
  interpolateTurbo,
  pack,
  scaleSequentialSqrt,
} from "d3";
import data from "./data/st.json";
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

function App() {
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
  }, []);

  const maxDepth = root.height || 1;
  const color = useMemo(
    () =>
      scaleSequentialSqrt([maxDepth, 0], (d) => interpolateTurbo(d / maxDepth)),
    [maxDepth],
  );

  return (
    <div className="page">
      <header>
        <div>
          <p className="eyebrow">Circle packing</p>
          <h1>Hierarchy overview</h1>
          <p className="lede">
            Each bubble is sized by its value. Hover to see the full path.
          </p>
        </div>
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
                <circle
                  r={node.r}
                  fill={isRoot ? "none" : fill}
                  stroke={stroke}
                  strokeWidth={isRoot ? 2 : 1}
                />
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
