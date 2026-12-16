import { competitionProgress } from "./kaggle";
const medals = (gold, silver, bronze, solo = false) => [...Array(gold)].map((_, i) => ({ Award: "gold", Solo: solo && i === 0 })).concat([...Array(silver)].map(() => ({ Award: "silver" })), [...Array(bronze)].map(() => ({ Award: "bronze" })));
test("competition titles follow medal requirements including a solo gold", () => {
 expect(competitionProgress(medals(0,1,0)).title).toBeNull();
 expect(competitionProgress(medals(0,1,1)).title).toBe("Expert");
 expect(competitionProgress(medals(1,1,0)).title).toBe("Expert");
 expect(competitionProgress(medals(1,2,0)).title).toBe("Master");
 expect(competitionProgress(medals(5,0,0)).title).toBe("Master");
 expect(competitionProgress(medals(5,0,0,true)).title).toBe("Grandmaster");
});
