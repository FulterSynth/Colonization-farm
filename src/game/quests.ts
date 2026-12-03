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
 */
export const QUESTS: QuestDef[] = [
  {
    id: 'q_first_harvest',
    giver: 'captain',
    title: 'Перший врожай',
    text: 'Ласкаво просимо на острів! Колоністам потрібна їжа. Посій пшеницю на грядках і збери врожай.',
    goals: [{ counter: 'harvest:wheat', target: 3, label: 'Зібрати пшеницю' }],
    reward: { coins: 60, xp: 20 },
    hint: 'Натисни на порожню грядку → «Посіяти». Коли колоски засяють — натисни ще раз.',
  },
  {
    id: 'q_wood',
    giver: 'carpenter',
    title: 'Дрова для табору',
    text: 'Без деревини ми нічого не збудуємо. Познач дерева для лісоруба і забери складені колоди.',
    goals: [{ counter: 'collect:wood', target: 3, label: 'Забрати деревину зі станції' }],
    reward: { coins: 50, xp: 15 },
    hint: 'Натисни на дерево — лісоруб піде рубати. Потім натисни на його ділянку → «Забрати».',
  },
  {
    id: 'q_dig',
    giver: 'captain',
    title: 'Більше грядок',
    text: 'Колонія росте, і трьох грядок замало. Вскопай нові!',
    goals: [{ counter: 'dig', target: 2, label: 'Вскопати грядки' }],
    reward: { coins: 40, xp: 15, energy: 5 },
    requires: ['q_first_harvest'],
    hint: 'Лопата внизу ліворуч, потім натисни на вільну траву.',
  },
  {
    id: 'q_sell',
    giver: 'captain',
    title: 'Ярмарок',
    text: 'Купці з материка чекають на товар. Продай урожай чи матеріали на Ринку.',
    goals: [{ counter: 'sellCoins', target: 100, label: 'Заробити на продажу (монет)' }],
    reward: { rubies: 2, xp: 20 },
    requires: ['q_first_harvest'],
  },
  {
    id: 'q_kitchen',
    giver: 'cook',
    title: 'Польова кухня',
    text: 'Колоністи втомлюються! Збудуй кухню, і я нагодую всіх гарячим хлібом.',
    goals: [{ counter: 'build:kitchen', target: 1, label: 'Збудувати Польову кухню' }],
    reward: { coins: 80, xp: 30, rubies: 1 },
    requires: ['q_first_harvest'],
    minLevel: 2,
    hint: 'Ринок → «Польова кухня». Постав її й постукай молотком 3 рази.',
  },
  {
    id: 'q_potato',
    giver: 'captain',
    title: 'Картопляне поле',
    text: 'Картопля — основа харчування колоністів. Виростимо її побільше!',
    goals: [{ counter: 'harvest:potato', target: 4, label: 'Зібрати картоплю' }],
    reward: { coins: 80, xp: 30 },
    requires: ['q_dig'],
    minLevel: 2,
  },
  {
    id: 'q_bread',
    giver: 'cook',
    title: 'Свіжий хліб',
    text: 'Піч розігріта! Принеси пшеницю — спечемо хліб.',
    goals: [{ counter: 'cook:bread', target: 2, label: 'Спекти хліб' }],
    reward: { coins: 70, xp: 25 },
    requires: ['q_kitchen'],
  },
  {
    id: 'q_stone',
    giver: 'carpenter',
    title: 'Кам’яний фундамент',
    text: 'Для нових будинків потрібен камінь. Нехай каменяр попрацює!',
    goals: [{ counter: 'collect:stone', target: 6, label: 'Забрати камінь зі станції' }],
    reward: { coins: 90, xp: 30 },
    requires: ['q_wood'],
  },
  {
    id: 'q_eat',
    giver: 'cook',
    title: 'Обід колоніста',
    text: 'Голодний колоніст — сумний колоніст. З’їж страву, щоб відновити енергію!',
    goals: [{ counter: 'eat', target: 1, label: 'З’їсти страву' }],
    reward: { xp: 20, energy: 10 },
    requires: ['q_bread'],
    hint: 'Натисни на блискавку енергії вгорі або відкрий Склад.',
  },
  {
    id: 'q_soup',
    giver: 'cook',
    title: 'Юшка для бригади',
    text: 'Бригада будівельників просить чогось ситнішого. Звари картопляну юшку!',
    goals: [{ counter: 'cook:potatoSoup', target: 2, label: 'Зварити юшку' }],
    reward: { coins: 100, xp: 35 },
    requires: ['q_bread', 'q_potato'],
  },
  {
    id: 'q_corn',
    giver: 'captain',
    title: 'Золота кукурудза',
    text: 'Насіння кукурудзи прибуло з материка. Виростимо добрий урожай!',
    goals: [{ counter: 'harvest:corn', target: 5, label: 'Зібрати кукурудзу' }],
    reward: { coins: 120, xp: 40 },
    requires: ['q_potato'],
    minLevel: 3,
  },
  {
    id: 'q_more_plots',
    giver: 'carpenter',
    title: 'Велике поле',
    text: 'Розширимо поле, щоб годувати всю колонію.',
    goals: [{ counter: 'dig', target: 4, label: 'Вскопати грядки' }],
    reward: { coins: 100, xp: 35, energy: 8 },
    requires: ['q_stone'],
    minLevel: 3,
  },
  {
    id: 'q_pie',
    giver: 'cook',
    title: 'Святковий пиріг',
    text: 'У колонії свято! Спечи кукурудзяні пироги для всіх.',
    goals: [{ counter: 'cook:cornPie', target: 2, label: 'Спекти пиріг' }],
    reward: { coins: 150, xp: 50, rubies: 2 },
    requires: ['q_soup', 'q_corn'],
  },
  {
    id: 'q_pumpkin',
    giver: 'captain',
    title: 'Гарбузи-велетні',
    text: 'Кажуть, на нашому острові ростуть найбільші гарбузи в окрузі. Перевіримо!',
    goals: [{ counter: 'harvest:pumpkin', target: 3, label: 'Зібрати гарбузи' }],
    reward: { coins: 250, xp: 80, rubies: 3 },
    requires: ['q_corn'],
    minLevel: 5,
  },
  {
    id: 'q_porridge',
    giver: 'cook',
    title: 'Гарбузова каша',
    text: 'Найситніша страва колонії. Звари її — і колоністи працюватимуть до ночі!',
    goals: [{ counter: 'cook:pumpkinPorridge', target: 2, label: 'Зварити кашу' }],
    reward: { coins: 300, xp: 100, rubies: 2 },
    requires: ['q_pie', 'q_pumpkin'],
  },
];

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
