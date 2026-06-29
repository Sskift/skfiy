import { ProgressBar } from "@heroui/react";
import type { Tone } from "./model";

export function ProgressMeter({
  label,
  score,
  tone,
  valueLabel
}: {
  label: string;
  score: number;
  tone: Tone;
  valueLabel: string;
}) {
  const boundedScore = clampScore(score);

  return (
    <ProgressBar.Root
      aria-label={label}
      className="skfiy-dashboard-progress"
      maxValue={100}
      minValue={0}
      value={boundedScore}
    >
      <div className="skfiy-dashboard-progress-copy">
        <span>{label}</span>
        <ProgressBar.Output>{valueLabel}</ProgressBar.Output>
      </div>
      <ProgressBar.Track className="skfiy-dashboard-progress-track">
        <ProgressBar.Fill className="skfiy-dashboard-progress-fill" data-tone={tone} />
      </ProgressBar.Track>
    </ProgressBar.Root>
  );
}

export function SignalRadarChart({
  metrics,
  score
}: {
  metrics: Array<{ label: string; score: number; tone: Tone }>;
  score: number;
}) {
  const center = 96;
  const radius = 70;
  const polygon = metrics
    .map((metric, index) => {
      const point = readRadarPoint(index, metrics.length, center, radius * (clampScore(metric.score) / 100));
      return `${point.x},${point.y}`;
    })
    .join(" ");

  return (
    <div className="skfiy-dashboard-radar">
      <svg aria-label="Readiness radar chart" role="img" viewBox="0 0 192 192">
        <defs>
          <linearGradient id="skfiy-dashboard-radar-fill" x1="20%" x2="100%" y1="20%" y2="100%">
            <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.72" />
            <stop offset="52%" stopColor="#60a5fa" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.36" />
          </linearGradient>
        </defs>
        {[0.33, 0.66, 1].map((scale) => (
          <polygon
            className="skfiy-dashboard-radar-grid"
            key={scale}
            points={metrics
              .map((_, index) => {
                const point = readRadarPoint(index, metrics.length, center, radius * scale);
                return `${point.x},${point.y}`;
              })
              .join(" ")}
          />
        ))}
        {metrics.map((metric, index) => {
          const edge = readRadarPoint(index, metrics.length, center, radius);
          const dot = readRadarPoint(index, metrics.length, center, radius * (clampScore(metric.score) / 100));
          return (
            <g key={metric.label}>
              <line className="skfiy-dashboard-radar-axis" x1={center} x2={edge.x} y1={center} y2={edge.y} />
              <circle className="skfiy-dashboard-radar-dot" cx={dot.x} cy={dot.y} data-tone={metric.tone} r="3.8" />
              <text className="skfiy-dashboard-radar-label" x={edge.x} y={edge.y}>{metric.label}</text>
            </g>
          );
        })}
        <polygon className="skfiy-dashboard-radar-shape" points={polygon} />
      </svg>
      <div className="skfiy-dashboard-radar-score">
        <span>{score}%</span>
        <strong>confidence</strong>
      </div>
    </div>
  );
}

export function RuntimeFlowChart({
  nodes
}: {
  nodes: Array<{ label: string; detail: string; tone: Tone }>;
}) {
  return (
    <div className="skfiy-dashboard-flow-chart" role="img" aria-label="Agent runtime flow chart">
      {nodes.map((node, index) => (
        <div className="skfiy-dashboard-flow-node" data-tone={node.tone} key={`${node.label}-${index}`}>
          <span>{node.label}</span>
          <strong>{node.detail}</strong>
        </div>
      ))}
    </div>
  );
}

export function ActivityBarChart({
  items
}: {
  items: Array<{ label: string; value: number; tone: Tone }>;
}) {
  const maxValue = Math.max(1, ...items.map((item) => item.value));

  return (
    <div className="skfiy-dashboard-activity-chart" role="img" aria-label="Activity bar chart">
      {items.map((item) => (
        <div className="skfiy-dashboard-activity-bar" key={item.label}>
          <span>{item.label}</span>
          <div>
            <i data-tone={item.tone} style={{ width: `${Math.max(8, Math.round((item.value / maxValue) * 100))}%` }} />
          </div>
          <strong>{item.value}</strong>
        </div>
      ))}
    </div>
  );
}

export function readGraphTone(
  graph: { nodes: Array<{ kind: string; tone: Tone }> },
  kind: string
): Tone {
  const nodes = graph.nodes.filter((node) => node.kind === kind);
  if (nodes.some((node) => node.tone === "danger")) {
    return "danger";
  }
  if (nodes.some((node) => node.tone === "warning")) {
    return "warning";
  }
  if (nodes.some((node) => node.tone === "success")) {
    return "success";
  }

  return "neutral";
}

export function readToneScore(tone: Tone): number {
  if (tone === "success") {
    return 92;
  }
  if (tone === "warning") {
    return 58;
  }
  if (tone === "danger") {
    return 22;
  }

  return 72;
}

function readRadarPoint(
  index: number,
  total: number,
  center: number,
  radius: number
): { x: number; y: number } {
  const angle = -Math.PI / 2 + (index / Math.max(1, total)) * Math.PI * 2;
  return {
    x: Math.round((center + Math.cos(angle) * radius) * 100) / 100,
    y: Math.round((center + Math.sin(angle) * radius) * 100) / 100
  };
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

