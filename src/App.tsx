import { useCallback, useEffect, useRef, useState } from "react";
import {
  easeCubicOut,
  format,
  hierarchy,
  interpolateTurbo,
  pack,
  scaleSequentialSqrt,
  select,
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

type BubblePackProps = {
  data: ObservableNode;
  width: number;
  height: number;
};

const BubblePack = ({ data, width, height }: BubblePackProps) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current) return;

    const svg = select(svgRef.current)
      .attr("viewBox", `0 0 ${width} ${height}`)
      .attr("role", "img")
      .attr("aria-label", "Circle packing chart")
      .style("font-family", "Inter, 'Segoe UI', system-ui, sans-serif");

    const layout = pack<ObservableNode>().size([width, height]).padding(2);
    const root = layout(
      hierarchy<ObservableNode>(data)
        .sum((d) => d.value ?? d.size ?? 0)
        .sort(
          (a, b) =>
            (b.value ?? b.data.value ?? 0) - (a.value ?? a.data.value ?? 0),
        ),
    );

    const nodes = root.descendants().filter((d) => d.depth > 0);
    type PackedNode = (typeof nodes)[number];

    const maxDepth = root.height || 1;
    const color = scaleSequentialSqrt([maxDepth, 0], (d) =>
      interpolateTurbo(d / maxDepth),
    );

    const formatValue = format(",d");
    const label = (d: PackedNode) =>
      `${d
        .ancestors()
        .map((node) => node.data.name)
        .reverse()
        .join("/")} (${formatValue(d.value ?? 0)})`;

    const fill = (d: PackedNode) =>
      d.data.colour ??
      (d.depth === 1
        ? color(d.depth)
        : color(Math.max(0, maxDepth - d.depth * 0.7)));

    const nodeSelection = svg
      .selectAll<SVGGElement, PackedNode>("g.node")
      .data(nodes, (d) => d.data.id ?? d.data.name);

    const exit = nodeSelection.exit();
    exit.select("circle").transition().duration(450).attr("r", 0);
    exit.transition().duration(450).style("opacity", 0).remove();

    const nodeEnter = nodeSelection
      .enter()
      .append("g")
      .attr("class", (d) => (d.children ? "node group" : "node leaf"))
      .attr("transform", `translate(${width / 2},${height / 2})`)
      .style("opacity", 0);

    nodeEnter
      .append("circle")
      .attr("r", 0)
      .attr("fill", fill)
      .attr("stroke", "#10101922")
      .attr("stroke-width", 1);

    nodeEnter
      .append("text")
      .attr("text-anchor", "middle")
      .attr("dy", "0.32em")
      .attr("fill", "#0c0c14")
      .style("pointer-events", "none")
      .text((d) => (!d.children && d.r > 18 ? d.data.name : ""));

    nodeEnter.append("title").text(label);

    const nodeMerged = nodeEnter.merge(nodeSelection);

    nodeMerged
      .transition()
      .duration(600)
      .ease(easeCubicOut)
      .attr("transform", (d) => `translate(${d.x},${d.y})`)
      .style("opacity", 1);

    nodeMerged
      .select("circle")
      .transition()
      .duration(600)
      .ease(easeCubicOut)
      .attr("r", (d) => d.r)
      .attr("fill", fill)
      .attr("stroke", "#10101922");

    nodeMerged
      .select("text")
      .transition()
      .duration(600)
      .ease(easeCubicOut)
      .style("font-size", (d) => `${Math.min(14, d.r / 3)}px`)
      .text((d) => (!d.children && d.r > 18 ? d.data.name : ""));

    nodeMerged.select("title").text(label);

    return () => {
      svg.selectAll("*").interrupt();
    };
  }, [data, height, width]);

  return (
    <svg
      ref={svgRef}
      width={width}
      height={height}
      style={{ display: "block", width: "100%", height: "auto" }}
    />
  );
};

function App() {
  const [data, setData] = useState<ObservableNode>(() => generateSample());

  const handleRegenerate = useCallback(() => {
    setData(generateSample());
  }, []);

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
        <BubblePack data={data} width={width} height={height} />
      </div>
    </div>
  );
}

export default App;
