import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AbilityNode, ClassAbilityTree } from "@/types/Ability";
import type { CharacterData } from "@/types/Character";
import { canLearnAbility } from "@/lib/abilities";
import { useGameStore } from "@/state/GameState";
import { colors, fonts } from "@/theme";
import type { CSSProperties } from "react";

type Edge = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  learned: boolean;
};

const TIER_COLORS = [
  { glow: colors.gold, border: "rgba(212,175,55,0.5)", bg: "rgba(212,175,55,0.08)" },
  { glow: colors.goldMuted, border: "rgba(201,168,76,0.4)", bg: "rgba(201,168,76,0.06)" },
  { glow: "#B8943E", border: "rgba(184,148,62,0.3)", bg: "rgba(184,148,62,0.05)" },
  { glow: "#A07E30", border: "rgba(160,126,48,0.2)", bg: "rgba(160,126,48,0.04)" },
];

function NodeCircle({ letter, tier }: { letter: string; tier: number }) {
  const c = TIER_COLORS[Math.min(tier, 3)];
  return (
    <svg width={44} height={44} viewBox="0 0 44 44" style={{ flexShrink: 0 }}>
      <defs>
        <radialGradient id={`ability-grad-${tier}`} cx="35%" cy="30%">
          <stop offset="0%" stopColor={c.glow} stopOpacity={0.3} />
          <stop offset="100%" stopColor={c.glow} stopOpacity={0.05} />
        </radialGradient>
      </defs>
      <circle
        cx={22}
        cy={22}
        r={20}
        fill={`url(#ability-grad-${tier})`}
        stroke={c.border}
        strokeWidth={1.5}
      />
      <text
        x={22}
        y={22}
        textAnchor="middle"
        dominantBaseline="central"
        fill={colors.goldMuted}
        fontFamily={fonts.display}
        fontSize={17}
        fontWeight={700}
      >
        {letter}
      </text>
    </svg>
  );
}

function AbilityNodeCard({
  node,
  character,
  tree,
  mode,
  onLearn,
}: {
  node: AbilityNode;
  character: CharacterData;
  tree: ClassAbilityTree;
  mode: "view" | "spend";
  onLearn?: (abilityId: string) => void;
}) {
  const learnAbility = useGameStore((state) => state.learnAbility);
  const learned = (character.learnedAbilities ?? []).includes(node.id);
  const check = canLearnAbility(character, node, tree);
  const available = !learned && check.ok && mode === "spend";
  const c = TIER_COLORS[Math.min(node.tier, 3)];

  const statusLabel = learned
    ? "Learned"
    : node.kind === "unimplemented"
      ? "Coming soon"
      : check.ok
        ? mode === "spend"
          ? `Learn · ${node.cost} pt${node.cost === 1 ? "" : "s"}`
          : "Available"
        : check.reason === "level"
          ? `Requires Lv.${node.minLevel}`
          : check.reason === "prerequisite"
            ? "Requires earlier ability"
            : check.reason === "points"
              ? `Need ${node.cost} pts`
              : "Locked";

  const statusColor = learned
    ? colors.success
    : available
      ? colors.goldMuted
      : node.kind === "unimplemented"
        ? colors.textMuted
        : colors.muted;

  return (
    <button
      type="button"
      data-node-id={node.id}
      onClick={() => {
        if (!available) return;
        if (onLearn) onLearn(node.id);
        else learnAbility(character.name, node.id);
      }}
      disabled={!available}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 4,
        width: 150,
        padding: "10px 8px",
        background: learned ? "rgba(34,197,94,0.08)" : available ? c.bg : "rgba(0,0,0,0.2)",
        border: `1px solid ${
          learned
            ? "rgba(34,197,94,0.4)"
            : available
              ? colors.goldMuted
              : "rgba(255,255,255,0.05)"
        }`,
        borderRadius: 8,
        opacity: learned || available ? 1 : 0.55,
        cursor: available ? "pointer" : "default",
        font: "inherit",
        textAlign: "center",
        transition: "opacity 0.2s, border-color 0.2s, background 0.2s",
      }}
    >
      <NodeCircle letter={node.name[0]} tier={node.tier} />
      <span style={abilityNodeCardStyle}>{node.name}</span>
      <span style={abilityNodeCardStyle2}>{node.description}</span>
      <span style={{ ...abilityNodeCardStyle3, color: statusColor }}>{statusLabel}</span>
      {node.kind === "active" && (
        <span style={abilityNodeCardStyle4}>
          {node.manaCost} MP{node.cooldown > 0 ? ` · ${node.cooldown}t CD` : ""}
        </span>
      )}
      {node.kind === "passive" && <span style={abilityNodeCardStyle4}>Passive</span>}
    </button>
  );
}

export default function AbilityTreeView({
  tree,
  character,
  mode = "view",
  onLearn,
}: {
  tree: ClassAbilityTree;
  character: CharacterData;
  mode?: "view" | "spend";
  onLearn?: (abilityId: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [svgSize, setSvgSize] = useState({ width: 0, height: 0 });

  const { tiers } = useMemo(() => {
    const maxTier = Math.max(0, ...tree.nodes.map((node) => node.tier));
    const groups: AbilityNode[][] = [];
    for (let t = 0; t <= maxTier; t++) {
      groups.push(tree.nodes.filter((node) => node.tier === t));
    }
    return { tiers: groups };
  }, [tree]);

  const learnedKey = (character.learnedAbilities ?? []).join(",");

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || tree.nodes.length === 0) return;

    const containerRect = container.getBoundingClientRect();
    const calculatedEdges: Edge[] = [];
    const learned = new Set(character.learnedAbilities ?? []);

    for (const node of tree.nodes) {
      for (const prereqId of node.prerequisites) {
        const parentEl = container.querySelector(`[data-node-id="${prereqId}"]`);
        const childEl = container.querySelector(`[data-node-id="${node.id}"]`);
        if (!parentEl || !childEl) continue;

        const parentRect = parentEl.getBoundingClientRect();
        const childRect = childEl.getBoundingClientRect();

        calculatedEdges.push({
          x1: parentRect.left - containerRect.left + parentRect.width / 2,
          y1: parentRect.bottom - containerRect.top,
          x2: childRect.left - containerRect.left + childRect.width / 2,
          y2: childRect.top - containerRect.top,
          learned: learned.has(node.id),
        });
      }
    }

    setEdges(calculatedEdges);
    setSvgSize({ width: containerRect.width, height: containerRect.height });
    // `character` is recreated on each render by spend-mode callers, so depend
    // on the stable fields that actually affect the graph instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree, character.name, learnedKey]);

  return (
    <div style={{ padding: "4px 0 12px" }}>
      <div style={abilityTreeViewStyle}>
        <span style={abilityTreeViewStyle2}>{tree.className} — Abilities</span>
        <span style={abilityTreeViewStyle3}>
          {character.abilityPoints ?? 0} ability point{(character.abilityPoints ?? 0) === 1 ? "" : "s"}
        </span>
      </div>

      <div ref={containerRef} style={abilityTreeViewStyle4}>
        {svgSize.width > 0 && (
          <svg width={svgSize.width} height={svgSize.height} style={abilityTreeViewStyle5}>
            {edges.map((edge, i) => {
              const midY = edge.y1 + (edge.y2 - edge.y1) / 2;
              const d = `M ${edge.x1} ${edge.y1} L ${edge.x1} ${midY} L ${edge.x2} ${midY} L ${edge.x2} ${edge.y2}`;
              return (
                <path
                  key={i}
                  d={d}
                  stroke={edge.learned ? "rgba(34,197,94,0.35)" : "rgba(180,140,80,0.12)"}
                  strokeWidth={1.5}
                  fill="none"
                />
              );
            })}
          </svg>
        )}

        {tiers.map((tierNodes, tierIndex) => (
          <div
            key={tierIndex}
            style={{
              display: "flex",
              gap: tierIndex === 0 ? 0 : 20,
              justifyContent: "center",
              position: "relative",
              zIndex: 1,
              flexWrap: "wrap",
            }}
          >
            {tierNodes.map((node) => (
              <AbilityNodeCard
                key={node.id}
                node={node}
                character={character}
                tree={tree}
                mode={mode}
                onLearn={onLearn}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// Static style objects hoisted out of the render path.
const abilityNodeCardStyle: CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  color: colors.goldMuted,
  fontFamily: fonts.display,
  textAlign: "center",
  lineHeight: 1.2,
  marginTop: 2,
};
const abilityNodeCardStyle2: CSSProperties = {
  fontSize: 9,
  color: colors.textMuted,
  fontFamily: fonts.body,
  textAlign: "center",
  lineHeight: 1.3,
  display: "-webkit-box",
  WebkitLineClamp: 2,
  WebkitBoxOrient: "vertical",
  overflow: "hidden",
  minHeight: "2.6em",
};
const abilityNodeCardStyle3: CSSProperties = {
  fontSize: 9,
  fontFamily: fonts.display,
  fontWeight: 700,
  letterSpacing: "0.04em",
  textTransform: "uppercase",
  marginTop: 2,
};
const abilityNodeCardStyle4: CSSProperties = {
  fontSize: 8,
  color: colors.muted,
  fontFamily: fonts.body,
};
const abilityTreeViewStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 12,
  marginBottom: 16,
  padding: "0 4px",
};
const abilityTreeViewStyle2: CSSProperties = {
  fontSize: 13,
  color: colors.goldMuted,
  fontFamily: fonts.display,
  fontWeight: 700,
  letterSpacing: "0.15em",
  textTransform: "uppercase",
};
const abilityTreeViewStyle3: CSSProperties = {
  fontSize: 11,
  color: colors.textMuted,
  fontFamily: fonts.body,
};
const abilityTreeViewStyle4: CSSProperties = {
  position: "relative",
  display: "flex",
  flexDirection: "column",
  gap: 20,
  alignItems: "center",
};
const abilityTreeViewStyle5: CSSProperties = {
  position: "absolute",
  top: 0,
  left: 0,
  pointerEvents: "none",
  zIndex: 0,
  overflow: "visible",
};
