// Competition tiers count higher medals towards lower medal requirements.
export function competitionProgress(entries = []) {
  const counts = { gold: 0, silver: 0, bronze: 0 };
  let soloGold = 0;
  for (const item of entries) {
    const award = typeof item.Award === "string" ? item.Award.trim().toLowerCase() : "";
    if (!Object.prototype.hasOwnProperty.call(counts, award)) continue;
    counts[award]++;
    if (award === "gold" && item.Solo === true) soloGold++;
  }
  const { gold, silver, bronze } = counts;
  const title = gold >= 5 && soloGold >= 1 ? "Grandmaster"
    : gold >= 1 && gold + silver >= 3 ? "Master"
    : gold + silver + bronze >= 2 ? "Expert" : null;
  return { counts, title };
}
