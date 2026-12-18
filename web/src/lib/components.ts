// The rating's parts, which ones each position is rated on, and how they're labelled: shared
// by the player page's radar (a client component) and Compare (a server one).

export type Axis = { key: string; label: string; about: string };
export const AXIS: Record<string, Axis> = {
  output: { key: "output", label: "Output", about: "Goals and assists per 90, blended with xG and xA, for match difficulty and league" },
  creation: { key: "creation", label: "Creation", about: "Key passes, big chances created and progressive carries per 90" },
  impact: { key: "impact", label: "Impact", about: "Team results with him on, against what Elo expected" },
  defence: { key: "defence", label: "Defence", about: "Goals conceded with him on, against what Elo expected" },
  duels: { key: "duels", label: "Duels", about: "Tackles against times dribbled past, aerial and defensive duels won" },
  defending: { key: "defending", label: "Defending", about: "Interceptions, recoveries and tackles per 90, adjusted for how much of the ball the opponent had" },
  prevention: { key: "prevention", label: "Prevention", about: "The xG opponents usually create, minus what they created with him on" },
  errors: { key: "errors", label: "Errors", about: "Few errors leading to a shot or goal (higher is fewer)" },
  on_ball: { key: "on_ball", label: "On ball", about: "Centre-backs: passing, long balls and carries. Full-backs: crosses, key passes and carries" },
  goalkeeping: { key: "goalkeeping", label: "Shot stopping", about: "Goals prevented per 90: shots faced against what an average keeper concedes" },
  minutes: { key: "minutes", label: "Minutes", about: "Share of his team's minutes this season" },
  opposition: { key: "opposition", label: "Opposition", about: "How strong the teams he played against were" },
  team_level: { key: "team_level", label: "Team level", about: "How strong his own team is" },
  expert: { key: "expert", label: "Expert", about: "Bzzoiro's own player rating (the expert ratings view only)" },
};
// the parts each position is rated on, in the order they go round the radar
const LINE_AXES: Record<string, string[]> = {
  ATT: ["output", "creation", "impact", "minutes", "opposition", "team_level"],
  MID: ["output", "creation", "duels", "defending", "on_ball", "minutes", "opposition", "team_level"],
  DEF: ["duels", "prevention", "on_ball", "defending", "errors", "defence", "minutes", "team_level"],
  GK: ["goalkeeping", "defence", "impact", "minutes", "opposition", "team_level"],
};
const V3_PARTS = ["creation", "duels", "defending", "prevention", "errors", "on_ball", "goalkeeping"];
const CLASSIC = ["output", "impact", "defence", "minutes", "opposition", "team_level"];
const GROUP_LINE: Record<string, string> = { ST: "ATT", W: "ATT", AM: "MID", CM: "MID", DM: "MID",
                                             CB: "DEF", FB: "DEF", GK: "GK" };

/** The spokes for this player: the parts his position is rated on that he has data for
 * (a part with no data isn't in his rating either), plus the expert rating when shown.
 * Valuations from before v3 only have the classic six. */
export function axesFor(values: Record<string, unknown>, group: string | null): Axis[] {
  const has = (k: string) => Number.isFinite(Number(values[k])) && values[k] != null;
  // a valuation from before v3 has none of the newer parts: the classic six, not a triangle
  const v3 = V3_PARTS.some(has);
  const wanted = (v3 && LINE_AXES[GROUP_LINE[group ?? ""] ?? ""]) || CLASSIC;
  let keys = wanted.filter(has);
  if (keys.length < 3) keys = CLASSIC;
  if (has("expert")) keys = [...keys, "expert"];
  return keys.map((k) => AXIS[k]);
}

/** Compare: every part either player is rated on, in his order, the first player's first. */
export function sharedAxes(a: Record<string, unknown>, ga: string | null,
                           b: Record<string, unknown>, gb: string | null): Axis[] {
  const seen = new Set<string>();
  return [...axesFor(a, ga), ...axesFor(b, gb)].filter((x) => !seen.has(x.key) && seen.add(x.key));
}
