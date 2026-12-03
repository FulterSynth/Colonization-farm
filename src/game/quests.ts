import type { ColonyState, QuestDef, QuestGiverId } from './types';

/**
 * Quest givers: three original colonists who hand out tasks on the left side of the screen.
 */
export const QUEST_GIVERS: Record<QuestGiverId, { name: string; role: string }> = {
  captain: { name: 'Капітанка Мирослава', role: 'Голова колонії' },
  cook: { name: 'Кухар Панас', role: 'Польова кухня' },
  carpenter: { name: 'Тесля Остап', role: 'Будівничий' },
};

/**
 * Quest chain. A quest becomes active once all `requires` are claimed and the player
 * reached `minLevel`. Progress is counted from the moment it became active.
 *
 * Intentionally empty for now: the owner will specify which quests to add
 * (the first draft chain lives in git history, commit 4f294b2).
 */
export const QUESTS: QuestDef[] = [];

export const QUEST_BY_ID: Record<string, QuestDef> = Object.fromEntries(
  QUESTS.map((q) => [q.id, q]),
);

export function isQuestUnlocked(state: ColonyState, quest: QuestDef): boolean {
  if (state.quests.claimed.includes(quest.id)) return false;
  if ((quest.minLevel ?? 1) > state.level) return false;
  return (quest.requires ?? []).every((id) => state.quests.claimed.includes(id));
}

/** Quests currently shown to the player (unlocked and not yet claimed), in chain order */
export function getActiveQuests(state: ColonyState): QuestDef[] {
  return QUESTS.filter((q) => isQuestUnlocked(state, q) && state.quests.baselines[q.id]);
}

/** Captures baselines for newly unlocked quests. Mutates `state`; returns true if anything changed. */
export function syncQuests(state: ColonyState): boolean {
  let changed = false;
  for (const q of QUESTS) {
    if (!isQuestUnlocked(state, q) || state.quests.baselines[q.id]) continue;
    const base: Record<string, number> = {};
    for (const g of q.goals) base[g.counter] = state.counters[g.counter] ?? 0;
    state.quests.baselines[q.id] = base;
    changed = true;
  }
  return changed;
}

export function getGoalProgress(state: ColonyState, questId: string, counter: string): number {
  const base = state.quests.baselines[questId]?.[counter] ?? 0;
  return Math.max(0, (state.counters[counter] ?? 0) - base);
}

export function isQuestComplete(state: ColonyState, quest: QuestDef): boolean {
  return quest.goals.every((g) => getGoalProgress(state, quest.id, g.counter) >= g.target);
}
