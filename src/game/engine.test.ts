import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BUILDINGS,
  CROPS,
  CROP_LIST,
  getEffectiveFootprint,
  RECIPE_LIST,
  RECIPES,
  RESOURCE_META,
  RESOURCE_ORDER,
} from './catalog';
import { getActiveQuests } from './quests';
import { parseColonyState } from './storage';
import {
  adminCollectAllStations,
  applyNeighbourHelp,
  CHEER_WORKER_MS,
  claimDailyBonus,
  HELP_REWARD_COINS,
  HELP_REWARD_XP,
  NEIGHBOUR_HELPS_PER_DAY,
  neighbourHelpKind,
  neighbourHelpsLeft,
  rewardNeighbourHelp,
  clearStationQueue,
  getResourceWorkStatus,
  LEVEL_UP_RUBIES,
  collectCooking,
  getDailyBonusDay,
  hammerConstruction,
  startCooking,
  adminFillStationPiles,
  adminGrantResources,
  collectStationStorage,
  createInitialState,
  getCompletedPilesCount,
  getStationPileCounts,
  getStationStoredItems,
  harvestPlot,
  isAdminPlayerName,
  isEntityOnLockedCliff,
  isNaturalRock,
  isNaturalTree,
  isStationFull,
  moveBuilding,
  placeBuilding,
  plantCrop,
  queueResourceForWorker,
  sellBuilding,
  sellResource,
  speedUpWorker,
  STATION_ITEMS_PER_PILE,
  STATION_MAX_CAPACITY,
  STATION_MAX_PILES,
  storeBuilding,
  tickWorkers,
  WORKER_HARVEST_DURATION_MS,
} from './engine';
import {
  buildCollisionGrid,
  canWorkerReachEntity,
  isEntitySolidObstacle,
  findStrictWalkPath,
  findWalkPath,
} from './pathfinding';

test('catalog: 4 crops, 4 dishes, kitchen in the market, no quests and no rubies yet', () => {
  assert.deepEqual(
    CROP_LIST.map((c) => c.id),
    ['wheat', 'potato', 'corn', 'pumpkin'],
  );
  assert.deepEqual(
    BUILDINGS.map((b) => b.kind),
    [
      'lumberjack_hut',
      'stonecutter_camp',
      'plot',
      'kitchen',
      'decor_path',
      'decor_hedge',
      'decor_flowers',
      'decor_fence',
      'decor_flag',
    ],
  );
  for (const key of RESOURCE_ORDER) assert.ok(RESOURCE_META[key], `meta for ${key}`);
  for (const r of RECIPE_LIST) {
    assert.equal(RESOURCE_META[r.id].kind, 'food');
    assert.ok(RESOURCE_META[r.id].sellValue > 0);
  }

  const st = createInitialState('Тест');
  assert.equal('energy' in st, false, 'there is no energy in the game');
  assert.deepEqual(Object.keys(st.resources).sort(), [...RESOURCE_ORDER].sort());
  assert.equal(getActiveQuests(st).length, 0, 'quests are switched off until the owner defines them');
  assert.equal(st.rubies, 0, 'rubies cannot be earned yet');
  assert.equal(LEVEL_UP_RUBIES, 0);
});

test('no energy: digging and harvesting are never blocked', () => {
  const t0 = Date.now();
  let st = createInitialState('Без енергії');
  st = plantCrop(st, 'plot_3', 'wheat', t0).state;
  st = plantCrop(st, 'plot_2', 'wheat', t0).state;
  const first = harvestPlot(st, 'plot_3', t0 + 31_000);
  assert.equal(first.changed, true);
  const second = harvestPlot(first.state, 'plot_2', t0 + 31_000);
  assert.equal(second.changed, true);
});

test('locked crops and buildings wait for their level', () => {
  const st = createInitialState('Новачок');
  assert.equal(plantCrop(st, 'plot_3', 'pumpkin').changed, false);
  const kitchenTry = placeBuilding({ ...st, coins: 9999 }, 'kitchen', 0, 0);
  assert.equal(kitchenTry.changed, false);
});

test('trees and rocks are worked only by helpers: an order goes to the matching station queue', () => {
  const t0 = 3_000_000;
  const st0 = createInitialState('Бригадир');
  const home = st0.islands.home.entities;
  const lj = home.find((e) => e.id === 'starter_lumberjack')!;
  const sc = home.find((e) => e.id === 'starter_stonecutter')!;
  const tree = home.find(
    (e) => isNaturalTree(e.kind) && !isEntityOnLockedCliff(e) && canWorkerReachEntity(st0.islands.home, lj, e),
  )!;
  const rock = home.find(
    (e) => isNaturalRock(e.kind) && !isEntityOnLockedCliff(e) && canWorkerReachEntity(st0.islands.home, sc, e),
  )!;

  const q1 = queueResourceForWorker(st0, tree.id, t0);
  assert.equal(q1.changed, true, q1.toast);
  const q2 = queueResourceForWorker(q1.state, rock.id, t0);
  assert.equal(q2.changed, true, q2.toast);
  const after = q2.state.islands.home.entities;
  assert.ok(after.find((e) => e.id === 'starter_lumberjack')!.workQueue!.includes(tree.id));
  assert.ok(after.find((e) => e.id === 'starter_stonecutter')!.workQueue!.includes(rock.id));
  assert.equal(q2.state.resources.wood, st0.resources.wood, 'ordering gives nothing by itself');

  // Clicking the same tree again cancels the order
  const undo = queueResourceForWorker(q2.state, tree.id, t0);
  assert.equal(
    undo.state.islands.home.entities.find((e) => e.id === 'starter_lumberjack')!.workQueue!.includes(tree.id),
    false,
  );

  // The helper fells the ordered tree hit by hit; logs pile up at his yard
  let st = q2.state;
  for (let hit = 1; hit <= tree.hp; hit += 1) {
    st = tickWorkers(st, t0 + hit * WORKER_HARVEST_DURATION_MS).state;
  }
  assert.equal(st.islands.home.entities.some((e) => e.id === tree.id), false, 'tree felled');
  assert.equal(st.stats.treesChopped, st0.stats.treesChopped + 1);
});

/* ---------------------------------------------------- worker queues -- */

type St = ReturnType<typeof createInitialState>;
const stationOf = (st: St, id: string) => st.islands.home.entities.find((e) => e.id === id)!;
const reachableTrees = (st: St, stationId: string) => {
  const station = stationOf(st, stationId);
  return st.islands.home.entities.filter(
    (e) => isNaturalTree(e.kind) && !isEntityOnLockedCliff(e) && canWorkerReachEntity(st.islands.home, station, e),
  );
};

test('queue A: the first order is #1 and worked right away, even when the helper had picked a tree himself', () => {
  const t0 = 5_000_000;
  let st = tickWorkers(createInitialState('Черга'), t0).state;
  const lj = stationOf(st, 'starter_lumberjack');
  assert.ok(lj.activeTargetId && lj.activeIsAuto, 'helper picked a tree on his own');
  assert.deepEqual(lj.workQueue, [], 'his own pick is not an order');
  const startedAt = lj.harvestStartedAt;

  const order = reachableTrees(st, 'starter_lumberjack').find((e) => e.id !== lj.activeTargetId)!;
  const res = queueResourceForWorker(st, order.id, t0 + 60_000);
  assert.match(res.toast ?? '', /#1 у черзі/);
  st = res.state;
  const after = stationOf(st, 'starter_lumberjack');
  assert.equal(after.activeTargetId, order.id, 'switched to the order');
  assert.equal(after.activeIsAuto, false);
  assert.equal(after.harvestStartedAt, startedAt, 'the minute already worked is not lost');
  assert.deepEqual(getResourceWorkStatus(st.islands.home, order.id), {
    stationId: 'starter_lumberjack',
    order: 1,
    active: true,
    auto: false,
  });
});

test('queue B: clicking the tree the helper works on makes it order #1; clicking again cancels and he leaves it', () => {
  const t0 = 6_000_000;
  let st = tickWorkers(createInitialState('Черга'), t0).state;
  const autoId = stationOf(st, 'starter_lumberjack').activeTargetId!;
  const startedAt = stationOf(st, 'starter_lumberjack').harvestStartedAt;

  const first = queueResourceForWorker(st, autoId, t0 + 1000);
  assert.match(first.toast ?? '', /#1 у черзі/);
  st = first.state;
  assert.deepEqual(stationOf(st, 'starter_lumberjack').workQueue, [autoId]);
  assert.equal(stationOf(st, 'starter_lumberjack').harvestStartedAt, startedAt);

  const second = queueResourceForWorker(st, autoId, t0 + 2000);
  assert.match(second.toast ?? '', /скасовано/);
  st = second.state;
  const lj = stationOf(st, 'starter_lumberjack');
  assert.notEqual(lj.activeTargetId, autoId, 'he does not pick the cancelled tree again');
  assert.ok(lj.autoSkip?.includes(autoId));
  assert.equal(lj.harvestStartedAt, startedAt, 'timer keeps running');
});

test('queue C: clearing orders does not restart the hit timer', () => {
  const t0 = 7_000_000;
  let st = tickWorkers(createInitialState('Черга'), t0).state;
  const startedAt = stationOf(st, 'starter_lumberjack').harvestStartedAt;
  const [a, b] = reachableTrees(st, 'starter_lumberjack');
  st = queueResourceForWorker(st, a.id, t0).state;
  st = queueResourceForWorker(st, b.id, t0).state;
  const cleared = clearStationQueue(st, 'starter_lumberjack', t0 + 5000);
  assert.equal(cleared.changed, true);
  const lj = stationOf(cleared.state, 'starter_lumberjack');
  assert.deepEqual(lj.workQueue, []);
  assert.ok(lj.activeTargetId, 'goes back to work on his own');
  assert.equal(lj.harvestStartedAt, startedAt);
});

test('queue D: an order that cannot be reached is skipped, the helper works the next one', () => {
  const t0 = 8_000_000;
  let st = createInitialState('Черга');
  const trees = reachableTrees(st, 'starter_lumberjack');
  const a = trees[0];
  const b = trees.find((e) => Math.hypot(e.gx - a.gx, e.gz - a.gz) > 6)!;
  st = queueResourceForWorker(st, a.id, t0).state;
  st = queueResourceForWorker(st, b.id, t0).state;
  // Wall the first order in with fences on every free side
  const island = st.islands.home;
  const fp = getEffectiveFootprint(a.kind, a.rotation ?? 0, a.size);
  for (let x = a.gx - 1; x <= a.gx + fp.w; x += 1) {
    for (let z = a.gz - 1; z <= a.gz + fp.d; z += 1) {
      const inside = x >= a.gx && x < a.gx + fp.w && z >= a.gz && z < a.gz + fp.d;
      if (!inside) {
        island.entities.push({ id: `wall_${x}_${z}`, kind: 'rock_boulder', size: 'small', gx: x, gz: z, hp: 1, maxHp: 1 });
      }
    }
  }
  st = tickWorkers(st, t0 + 1000).state;
  const lj = stationOf(st, 'starter_lumberjack');
  assert.deepEqual(lj.workQueue, [a.id, b.id], 'the blocked order stays in the queue');
  assert.equal(lj.activeTargetId, b.id);
});

test('queue E: two lumberjacks never work the same tree, orders go to the one that is not resting', () => {
  const t0 = 9_000_000;
  let st = createInitialState('Дві станції');
  const lj1 = stationOf(st, 'starter_lumberjack');
  st.islands.home.entities.push({ ...lj1, id: 'lj_two', gx: lj1.gx, gz: lj1.gz + 4, workQueue: [], storedItems: [] });
  st = tickWorkers(st, t0).state;
  const a = stationOf(st, 'starter_lumberjack');
  const b = stationOf(st, 'lj_two');
  assert.ok(a.activeTargetId && b.activeTargetId);
  assert.notEqual(a.activeTargetId, b.activeTargetId);

  // First yard full → a new order goes to the second one
  stationOf(st, 'starter_lumberjack').storedItems = Array.from({ length: STATION_MAX_CAPACITY }, () => ({ res: 'wood' as const }));
  const free = reachableTrees(st, 'lj_two').find(
    (e) => e.id !== a.activeTargetId && e.id !== b.activeTargetId && canWorkerReachEntity(st.islands.home, stationOf(st, 'starter_lumberjack'), e),
  )!;
  const res = queueResourceForWorker(st, free.id, t0 + 1000);
  assert.equal(res.changed, true);
  assert.ok(stationOf(res.state, 'lj_two').workQueue!.includes(free.id));
});

test('queue F: a full yard keeps orders and goes back to work after collecting', () => {
  const t0 = 10_000_000;
  let st = createInitialState('Повна');
  stationOf(st, 'starter_lumberjack').storedItems = Array.from({ length: STATION_MAX_CAPACITY }, () => ({ res: 'wood' as const }));
  const [a] = reachableTrees(st, 'starter_lumberjack');
  const ordered = queueResourceForWorker(st, a.id, t0);
  assert.equal(ordered.changed, true);
  assert.match(ordered.toast ?? '', /повні/);
  st = ordered.state;
  assert.equal(stationOf(st, 'starter_lumberjack').activeTargetId, null, 'resting');
  st = collectStationStorage(st, 'starter_lumberjack', t0 + 1000).state;
  const lj = stationOf(st, 'starter_lumberjack');
  assert.equal(lj.activeTargetId, a.id);
  assert.equal(lj.harvestStartedAt, t0 + 1000);
});

test('queue: offline catch-up fells an ordered tree and moves on to the next without idling', () => {
  const t0 = 11_000_000;
  let st = createInitialState('Офлайн');
  const small = reachableTrees(st, 'starter_lumberjack').filter((e) => e.size === 'small');
  assert.ok(small.length >= 2);
  st = queueResourceForWorker(st, small[0].id, t0).state;
  st = queueResourceForWorker(st, small[1].id, t0).state;
  st = tickWorkers(st, t0 + WORKER_HARVEST_DURATION_MS * 2 + 10).state;
  const lj = stationOf(st, 'starter_lumberjack');
  assert.equal(getStationStoredItems(lj).length, 2, 'two hits done while away');
  assert.equal(st.islands.home.entities.some((e) => e.id === small[0].id || e.id === small[1].id), false);
  assert.equal(lj.harvestStartedAt, t0 + WORKER_HARVEST_DURATION_MS * 2, 'third hit started when the second ended');
});

test('every wild tree and rock below the cliff can be reached by its helper', () => {
  const st = createInitialState('Шлях');
  const island = st.islands.home;
  const lj = island.entities.find((e) => e.id === 'starter_lumberjack')!;
  const sc = island.entities.find((e) => e.id === 'starter_stonecutter')!;
  const stuck: string[] = [];
  for (const e of island.entities) {
    if (isEntityOnLockedCliff(e)) continue;
    if (isNaturalTree(e.kind) && !canWorkerReachEntity(island, lj, e)) stuck.push(e.id);
    if (isNaturalRock(e.kind) && !canWorkerReachEntity(island, sc, e)) stuck.push(e.id);
  }
  assert.deepEqual(stuck, []);
});

test('helpers work on their own: an idle lumberjack picks the nearest tree and brings a log every 15 minutes', () => {
  assert.equal(WORKER_HARVEST_DURATION_MS, 15 * 60 * 1000);
  const t0 = 2_000_000;
  let st = createInitialState('Помічник');
  const first = tickWorkers(st, t0);
  assert.equal(first.changed, true, 'idle helper gets a target');
  st = first.state;
  const lj = st.islands.home.entities.find((e) => e.id === 'starter_lumberjack')!;
  assert.ok(lj.activeTargetId, 'lumberjack picked a tree');
  const target = st.islands.home.entities.find((e) => e.id === lj.activeTargetId)!;
  assert.ok(target.kind.startsWith('tree_'));

  assert.equal(tickWorkers(st, t0 + 60_000).changed, false, 'nothing before 15 minutes');
  st = tickWorkers(st, t0 + WORKER_HARVEST_DURATION_MS).state;
  const after = st.islands.home.entities.find((e) => e.id === 'starter_lumberjack')!;
  assert.equal(getStationStoredItems(after).length, 1);
});

test('kitchen: build, cook bread from wheat, collect it after the timer', () => {
  const t0 = Date.now();
  let st = createInitialState('Кухар');
  st = { ...st, level: 2, coins: 1000, resources: { ...st.resources, wheat: 6, wood: 20, stone: 20 } };
  const placed = placeBuilding(st, 'kitchen', 0, 0);
  assert.equal(placed.changed, true, placed.toast);
  st = placed.state;
  const kitchenId = st.islands.home.entities.find((e) => e.kind === 'kitchen')!.id;

  assert.equal(startCooking(st, kitchenId, 'bread', t0).changed, false, 'not built yet');
  for (let i = 0; i < 3; i += 1) st = hammerConstruction(st, kitchenId).state;
  assert.equal(st.counters['build:kitchen'], 1);

  const cooking = startCooking(st, kitchenId, 'bread', t0);
  assert.equal(cooking.changed, true);
  assert.equal(cooking.state.resources.wheat, 3);
  assert.equal(startCooking(cooking.state, kitchenId, 'bread', t0).changed, false, 'oven busy');

  assert.equal(collectCooking(cooking.state, kitchenId, t0 + 10_000).changed, false);
  const done = collectCooking(cooking.state, kitchenId, t0 + RECIPES.bread.cookSec * 1000 + 1);
  assert.equal(done.changed, true);
  assert.equal(done.state.resources.bread, st.resources.bread + 1);
  assert.equal(done.state.counters['cook:bread'], 1);
});

test('daily gift: once per day, streak grows on consecutive days and resets after a gap', () => {
  const day1 = new Date(2026, 11, 3, 12).getTime();
  const DAY = 24 * 60 * 60 * 1000;
  let st = createInitialState('Щодня');
  assert.equal(getDailyBonusDay(st, day1), 1);
  st = claimDailyBonus(st, day1).state;
  assert.equal(getDailyBonusDay(st, day1 + 1000), null);
  assert.equal(claimDailyBonus(st, day1 + 1000).changed, false);
  assert.equal(getDailyBonusDay(st, day1 + DAY), 2);
  st = claimDailyBonus(st, day1 + DAY).state;
  assert.equal(getDailyBonusDay(st, day1 + 3 * DAY), 1, 'missed a day');
});

test('saves from before accounts (version 8 and 9) still load and get the new fields', () => {
  const old = createInitialState('Старий') as unknown as Record<string, unknown>;
  for (const version of [8, 9]) {
    const legacy: Record<string, unknown> = {
      ...old,
      version,
      coins: 777,
      rubies: 42,
      energy: 3,
      energyUpdatedAt: 1,
    };
    delete legacy.counters;
    delete legacy.quests;
    delete legacy.daily;
    const parsed = parseColonyState(JSON.stringify(legacy));
    assert.ok(parsed, `version ${version} parses`);
    assert.equal(parsed!.coins, 777);
    assert.equal('energy' in parsed!, false, 'leftover energy is dropped');
    assert.equal('energyUpdatedAt' in parsed!, false);
    assert.equal(parsed!.rubies, 0, 'older saves get their rubies reset');
  }
});

test('older saves get their home trees and rocks regrown naturally around their buildings', () => {
  const old = createInitialState('Старий ліс');
  const gridTree = { id: 'old_grid_tree', kind: 'tree_oak' as const, gx: 12, gz: 12, size: 'medium' as const, hp: 3, maxHp: 3 };
  old.islands.home.entities = [
    ...old.islands.home.entities.filter((e) => !e.kind.startsWith('tree_') && !e.kind.startsWith('rock_')),
    gridTree,
  ];
  const lj = old.islands.home.entities.find((e) => e.id === 'starter_lumberjack')!;
  lj.workQueue = ['old_grid_tree'];
  lj.activeTargetId = 'old_grid_tree';
  const parsed = parseColonyState(JSON.stringify({ ...old, version: 11 }))!;
  const home = parsed.islands.home;
  assert.equal(home.entities.some((e) => e.id === 'old_grid_tree'), false);
  assert.ok(home.entities.filter((e) => e.kind.startsWith('tree_')).length > 50);
  assert.ok(home.entities.some((e) => e.id === 'starter_stonecutter'));
  const parsedLj = home.entities.find((e) => e.id === 'starter_lumberjack')!;
  assert.deepEqual(parsedLj.workQueue, []);
  assert.equal(parsedLj.activeTargetId, null);
});

test('starter islands have zero overlapping footprints with 3x3 worker dirt yards', () => {
  const st = createInitialState('Тест');
  for (const island of Object.values(st.islands)) {
    const occupied = new Map<string, string>();
    for (const ent of island.entities) {
      const fp = getEffectiveFootprint(ent.kind, ent.rotation ?? 0, ent.size);
      for (let dx = 0; dx < fp.w; dx += 1) {
        for (let dz = 0; dz < fp.d; dz += 1) {
          const key = `${ent.gx + dx},${ent.gz + dz}`;
          const prev = occupied.get(key);
          assert.equal(
            prev,
            undefined,
            `Overlap on ${island.id} at ${key}: ${ent.id} (${ent.kind}) overlaps ${prev}`,
          );
          occupied.set(key, `${ent.id} (${ent.kind})`);
        }
      }
    }
  }
});

test('lumberjack stacks regular wood & tropical wood+leaves into 3x3 piles and rests on lounger at 3/3', () => {
  let st = createInitialState('Лісник');
  const startWood = st.resources.wood;
  const startTropWood = st.resources.tropicalWood;
  const startLeaves = st.resources.tropicalLeaves;

  // Queue a reachable large palm (5 hits -> tropicalWood + tropicalLeaves) and reachable large oak (5 hits -> wood)
  const ljStation = st.islands.home.entities.find((e) => e.id === 'starter_lumberjack')!;
  const palm = st.islands.home.entities.find(
    (e) =>
      e.kind === 'tree_palm' &&
      e.size === 'large' &&
      e.gz > 0 &&
      canWorkerReachEntity(st.islands.home, ljStation, e),
  )!;
  const oak = st.islands.home.entities.find(
    (e) =>
      e.kind === 'tree_oak' &&
      e.size === 'large' &&
      e.gz > 0 &&
      canWorkerReachEntity(st.islands.home, ljStation, e),
  )!;
  assert.ok(palm, 'Expected reachable large palm');
  assert.ok(oak, 'Expected reachable large oak');

  const t0 = 1_000_000;
  st = queueResourceForWorker(st, palm.id, t0, 'starter_lumberjack').state;
  st = queueResourceForWorker(st, oak.id, t0, 'starter_lumberjack').state;

  // Complete 4 cycles (4 * 15 min) -> 4 items -> piles [3, 1, 0], NOT yet in warehouse inventory!
  const tick4 = tickWorkers(st, t0 + WORKER_HARVEST_DURATION_MS * 4);
  assert.equal(tick4.changed, true);
  st = tick4.state;

  let station = st.islands.home.entities.find((e) => e.id === 'starter_lumberjack')!;
  assert.equal(getStationStoredItems(station).length, 4);
  assert.deepEqual(getStationPileCounts(station), [3, 1, 0]);
  assert.equal(getCompletedPilesCount(station), 1);
  assert.equal(isStationFull(station), false);
  assert.equal(st.resources.tropicalWood, startTropWood); // still sitting on yard piles!

  // Advance 10 more cycles -> should STOP strictly at 9/9 (3/3 piles full) and enter lounger rest!
  const tickFull = tickWorkers(st, t0 + WORKER_HARVEST_DURATION_MS * 15);
  assert.equal(tickFull.changed, true);
  st = tickFull.state;

  station = st.islands.home.entities.find((e) => e.id === 'starter_lumberjack')!;
  assert.equal(getStationStoredItems(station).length, STATION_MAX_CAPACITY);
  assert.deepEqual(getStationPileCounts(station), [
    STATION_ITEMS_PER_PILE,
    STATION_ITEMS_PER_PILE,
    STATION_ITEMS_PER_PILE,
  ]);
  assert.equal(getCompletedPilesCount(station), STATION_MAX_PILES);
  assert.equal(isStationFull(station), true);
  assert.equal(station.harvestStartedAt, null, 'Worker must pause harvesting while lounging at 3/3');
  assert.equal(station.activeTargetId, null);

  // Trying to speed up while 3/3 full is rejected until collected
  const blockedSpeed = speedUpWorker(st, 'starter_lumberjack', t0 + WORKER_HARVEST_DURATION_MS * 16);
  assert.equal(blockedSpeed.changed, false);

  // Collect all 9 stacked items (5 tropicalWood + 5 tropicalLeaves from large palm, 4 wood from oak)
  const collected = collectStationStorage(st, 'starter_lumberjack', t0 + WORKER_HARVEST_DURATION_MS * 16);
  assert.equal(collected.changed, true);
  st = collected.state;

  assert.equal(st.resources.tropicalWood, startTropWood + 5);
  assert.equal(st.resources.tropicalLeaves, startLeaves + 5);
  assert.equal(st.resources.wood, startWood + 4);

  station = st.islands.home.entities.find((e) => e.id === 'starter_lumberjack')!;
  assert.equal(getStationStoredItems(station).length, 0);
  assert.equal(isStationFull(station), false);
  // Worker wakes up off lounger and immediately resumes remaining oak hit!
  assert.equal(station.activeTargetId, oak.id);
  assert.ok(station.harvestStartedAt !== null);
});

test('stonecutter stacks stone into 3x3 piles and collects cleanly', () => {
  let st = createInitialState('Каменяр');
  const startStone = st.resources.stone;
  const scStation = st.islands.home.entities.find((e) => e.id === 'starter_stonecutter')!;
  const rock = st.islands.home.entities.find(
    (e) =>
      e.kind === 'rock_boulder' &&
      e.size === 'medium' &&
      e.gz > 0 &&
      canWorkerReachEntity(st.islands.home, scStation, e),
  )!;
  assert.ok(rock, 'Expected reachable medium rock');

  const t0 = 5_000_000;
  st = queueResourceForWorker(st, rock.id, t0, 'starter_stonecutter').state;
  const rush = speedUpWorker({ ...st, rubies: 1 }, 'starter_stonecutter', t0 + 1000);
  assert.equal(rush.changed, true);
  st = rush.state;

  const station = st.islands.home.entities.find((e) => e.id === 'starter_stonecutter')!;
  assert.deepEqual(getStationPileCounts(station), [1, 0, 0]);
  assert.equal(st.resources.stone, startStone);

  const col = collectStationStorage(st, 'starter_stonecutter', t0 + 2000);
  assert.equal(col.changed, true);
  assert.equal(col.state.resources.stone, startStone + 1);
});

test('wheat planting, harvesting, and selling resources', () => {
  let st = createInitialState('Фермер');
  const t0 = 2_000_000;
  const planted = plantCrop(st, 'plot_3', 'wheat', t0);
  assert.equal(planted.changed, true);
  st = planted.state;

  const tooEarly = harvestPlot(st, 'plot_3', t0 + 5_000);
  assert.equal(tooEarly.changed, false);

  const harvested = harvestPlot(st, 'plot_3', t0 + 35_000);
  assert.equal(harvested.changed, true);
  assert.equal(harvested.state.resources.wheat, st.resources.wheat + 2);

  const sold = sellResource(harvested.state, 'tropicalLeaves', 2);
  assert.equal(sold.changed, true);
  assert.equal(sold.state.resources.tropicalLeaves, harvested.state.resources.tropicalLeaves - 2);
  assert.equal(sold.state.coins, harvested.state.coins + 14);
});

test('building collision routes around 3x3 stations while walking across farm plots', () => {
  const st = createInitialState('Шлях');
  const island = st.islands.home;
  const grid = buildCollisionGrid(island);
  assert.ok(grid.length > 0);

  // Path from west of starter_lumberjack (-8, 3) to east clearing (0, 3) must exist and route around it
  const path = findWalkPath(island, -8 * 1.3, 3 * 1.3, 0, 3 * 1.3);
  assert.ok(path.length > 0);

  // Moving, storing, and selling starter stations works cleanly
  const moved = moveBuilding(st, 'starter_lumberjack', -2, 2, 1);
  assert.equal(moved.changed, true);
  const stored = storeBuilding(moved.state, 'starter_lumberjack');
  assert.equal(stored.changed, true);
  assert.equal(stored.state.storedBuildings.lumberjack_hut, 1);
  const sold = sellBuilding(st, 'plot_3');
  assert.equal(sold.changed, true);
  const placed = placeBuilding(st, 'plot', -2, 4, 0);
  assert.equal(placed.changed, true);
});

test('decorations: 1x1, placed at once for their price; a sand path can be walked on, a hedge cannot', () => {
  const st = { ...createInitialState('Садівник'), coins: 500, level: 3 };
  const decor = BUILDINGS.filter((b) => b.category === 'decor');
  assert.equal(decor.length, 5);
  for (const def of decor) {
    assert.deepEqual(getEffectiveFootprint(def.kind), { w: 1, d: 1 });
    assert.equal(def.buildStages, 0, `${def.kind} needs no building site`);
  }
  const pathDef = decor.find((b) => b.kind === 'decor_path')!;
  const laid = placeBuilding(st, 'decor_path', -2, 4, 0);
  assert.equal(laid.changed, true);
  assert.equal(laid.state.coins, 500 - pathDef.costCoins);
  const path = laid.state.islands.home.entities.find((e) => e.kind === 'decor_path')!;
  assert.ok(path);
  assert.equal(isEntitySolidObstacle(path), false);
  // the next tile of a row goes right beside it, and the same cell cannot be used twice
  assert.equal(placeBuilding(laid.state, 'decor_path', -2, 4, 0).changed, false);
  const row = placeBuilding(laid.state, 'decor_path', -1, 4, 0);
  assert.equal(row.changed, true);
  const hedge = placeBuilding(row.state, 'decor_hedge', -2, 5, 0);
  assert.equal(hedge.changed, true);
  assert.equal(isEntitySolidObstacle(hedge.state.islands.home.entities.find((e) => e.kind === 'decor_hedge')!), true);
  // the colony flag waits for level 2
  assert.equal(placeBuilding({ ...st, level: 1 }, 'decor_flag', 0, 4, 0).changed, false);
  // a stored decoration survives a save round trip
  const saved = parseColonyState(JSON.stringify(hedge.state));
  assert.ok(saved?.islands.home.entities.some((e) => e.kind === 'decor_hedge'));
});

test('exclusive Fulter admin permissions & 3/3 pile lounger admin controls', () => {
  assert.equal(isAdminPlayerName('Fulter'), true);
  assert.equal(isAdminPlayerName('fulter'), true);
  assert.equal(isAdminPlayerName('Колоніст'), false);

  const regular = createInitialState('Колоніст');
  assert.equal(adminGrantResources(regular).changed, false);
  assert.equal(adminFillStationPiles(regular).changed, false);

  let fulter = createInitialState('Fulter');
  const filled = adminFillStationPiles(fulter);
  assert.equal(filled.changed, true);
  fulter = filled.state;

  const lj = fulter.islands.home.entities.find((e) => e.id === 'starter_lumberjack')!;
  const sc = fulter.islands.home.entities.find((e) => e.id === 'starter_stonecutter')!;
  assert.equal(isStationFull(lj), true);
  assert.equal(isStationFull(sc), true);
  assert.deepEqual(getStationPileCounts(lj), [3, 3, 3]);
  assert.deepEqual(getStationPileCounts(sc), [3, 3, 3]);

  const collectedAll = adminCollectAllStations(fulter);
  assert.equal(collectedAll.changed, true);
  assert.equal(
    isStationFull(collectedAll.state.islands.home.entities.find((e) => e.id === 'starter_lumberjack')!),
    false,
  );
  assert.ok(collectedAll.state.resources.wood > fulter.resources.wood);
  assert.ok(collectedAll.state.resources.tropicalWood > fulter.resources.tropicalWood);
  assert.ok(collectedAll.state.resources.tropicalLeaves > fulter.resources.tropicalLeaves);
  assert.ok(collectedAll.state.resources.stone > fulter.resources.stone);
});

test('workers cannot queue or harvest trees/rocks they cannot physically reach until path is cleared', () => {
  const st = createInitialState('Шляховик');
  const island = st.islands.home;

  // Create a 1x1 target tree at (0, 2) completely boxed in by 1x1 rocks on all 8 surrounding cells
  island.entities.push({
    id: 'boxed_tree',
    kind: 'tree_oak',
    gx: 0,
    gz: 2,
    size: 'small',
    hp: 1,
    maxHp: 1,
  });
  const wallCoords: Array<[number, number]> = [
    [-1, 1],
    [0, 1],
    [1, 1],
    [-1, 2],
    [1, 2],
    [-1, 3],
    [0, 3],
    [1, 3],
  ];
  wallCoords.forEach(([wx, wz], idx) => {
    island.entities.push({
      id: `wall_rock_${idx}`,
      kind: 'rock_boulder',
      gx: wx,
      gz: wz,
      size: 'small',
      hp: 1,
      maxHp: 1,
    });
  });

  const lj = island.entities.find((e) => e.id === 'starter_lumberjack')!;
  const boxedTree = island.entities.find((e) => e.id === 'boxed_tree')!;
  assert.equal(canWorkerReachEntity(island, lj, boxedTree), false);

  // Attempting to queue boxed_tree MUST be rejected!
  const blockedQueue = queueResourceForWorker(st, 'boxed_tree', 1_000_000, 'starter_lumberjack');
  assert.equal(blockedQueue.changed, false);
  assert.ok(blockedQueue.toast?.includes('не дійде'));

  // Strict walk path to enclosed tile (0, 2) must also fail rather than clipping through rocks!
  const strictWalk = findStrictWalkPath(island, -8, 3, 0, 2);
  assert.equal(strictWalk.reached, false);
  assert.equal(strictWalk.waypoints.length, 0);

  // Clear one cardinal wall rock at (0, 3) -> path opens and worker CAN now reach & queue it!
  island.entities = island.entities.filter((e) => e.id !== 'wall_rock_6');
  assert.equal(canWorkerReachEntity(island, lj, boxedTree), true);
  const openedQueue = queueResourceForWorker(st, 'boxed_tree', 1_000_000, 'starter_lumberjack');
  assert.equal(openedQueue.changed, true);
});

test('expanded starter island is denser while keeping central meadow clear and walkable', () => {
  const st = createInitialState('Острів');
  const home = st.islands.home;
  const naturalCount = home.entities.filter(
    (e) =>
      e.kind === 'tree_palm' ||
      e.kind === 'tree_oak' ||
      e.kind === 'tree_pine' ||
      e.kind === 'rock_boulder' ||
      e.kind === 'rock_gold',
  ).length;
  assert.ok(naturalCount >= 80, `Expected dense enlarged island (>=80 resources), got ${naturalCount}`);

  // Grown, not planted: groves sit on odd and even cells alike, gold stays rare, the meadow stays open
  const wild = home.entities.filter((e) => e.kind.startsWith('tree_') || e.kind.startsWith('rock_'));
  assert.ok(wild.some((e) => e.gx % 2 !== 0) && wild.some((e) => e.gx % 2 === 0));
  assert.ok(wild.filter((e) => e.kind === 'rock_gold').length <= 6, 'gold rocks are rare');
  const rocks = wild.filter((e) => e.kind.startsWith('rock_')).length;
  assert.ok(rocks < wild.length * 0.4, 'trees outnumber rocks');

  // Central courtyard between both stations must have a strict collision-free path
  const walkBetween = findStrictWalkPath(home, -4, 3, 2, 3);
  assert.equal(walkBetween.reached, true);
  assert.ok(walkBetween.waypoints.length > 0);
});


/* -------------------------------------------------------- neighbours -- */

test('neighbour help: the visitor is paid per help, at most 5 times a day per neighbour', () => {
  const day1 = new Date(2026, 5, 10, 12).getTime();
  let st = createInitialState('Гість');
  const coins0 = st.coins;
  for (let i = 0; i < NEIGHBOUR_HELPS_PER_DAY; i += 1) {
    const res = rewardNeighbourHelp(st, 'uid-a', 'cheer', 0, 0, day1 + i);
    assert.equal(res.changed, true);
    st = res.state;
  }
  assert.equal(st.coins, coins0 + NEIGHBOUR_HELPS_PER_DAY * HELP_REWARD_COINS);
  assert.equal(st.xp, NEIGHBOUR_HELPS_PER_DAY * HELP_REWARD_XP);
  assert.equal(neighbourHelpsLeft(st, 'uid-a', day1), 0);
  const sixth = rewardNeighbourHelp(st, 'uid-a', 'water', 0, 0, day1);
  assert.equal(sixth.changed, false);
  assert.match(sixth.toast ?? '', /завтра/);
  // Another neighbour has their own limit, and tomorrow starts afresh
  assert.equal(neighbourHelpsLeft(st, 'uid-b', day1), NEIGHBOUR_HELPS_PER_DAY);
  assert.equal(neighbourHelpsLeft(st, 'uid-a', day1 + 24 * 3600_000), NEIGHBOUR_HELPS_PER_DAY);
  // The counter survives a save and load
  const loaded = parseColonyState(JSON.stringify({ ...st, version: 14 }))!;
  assert.equal(neighbourHelpsLeft(loaded, 'uid-a', day1), 0);
});

test('neighbour help: cheering shortens the hit by 5 min (never past its end), watering cuts a fifth of the wait', () => {
  const t0 = 7_000_000;
  let st = tickWorkers(createInitialState('Господар'), t0).state;
  const lj = stationOf(st, 'starter_lumberjack');
  assert.equal(neighbourHelpKind(lj, t0 + 60_000), 'cheer');
  const now = t0 + 60_000;
  // Planted a moment ago, so it is still growing
  st = plantCrop(st, 'plot_3', 'wheat', now - 5_000).state;
  const plot = stationOf(st, 'plot_3');
  assert.equal(neighbourHelpKind(plot, now), 'water');

  const res = applyNeighbourHelp(
    st,
    [
      { kind: 'cheer', entityId: 'starter_lumberjack', at: now, nick: 'Мавка' },
      { kind: 'water', entityId: 'plot_3', at: now, nick: 'Мавка' },
      { kind: 'cheer', entityId: 'gone_station', at: now, nick: 'Мавка' },
    ],
    now,
  );
  assert.equal(res.changed, true);
  assert.match(res.toast ?? '', /Мавка/);
  assert.equal(stationOf(res.state, 'starter_lumberjack').harvestStartedAt, lj.harvestStartedAt! - CHEER_WORKER_MS);
  const growMs = CROPS.wheat.growDurationSec * 1000;
  const remainingBefore = plot.plantedAt! + growMs - now;
  const remainingAfter = stationOf(res.state, 'plot_3').plantedAt! + growMs - now;
  assert.ok(Math.abs(remainingAfter - remainingBefore * 0.8) < 2, `${remainingAfter} vs ${remainingBefore}`);

  // Lots of cheering finishes the current hit, but does not skip whole hits
  let many = st;
  const items = Array.from({ length: 6 }, () => ({ kind: 'cheer' as const, entityId: 'starter_lumberjack', at: now, nick: 'Дід' }));
  many = applyNeighbourHelp(many, items, now).state;
  assert.equal(stationOf(many, 'starter_lumberjack').harvestStartedAt, now - WORKER_HARVEST_DURATION_MS);
  const ticked = tickWorkers(many, now);
  assert.equal(getStationStoredItems(stationOf(ticked.state, 'starter_lumberjack')).length, 1, 'exactly one hit done');

  // Nothing to help with: the visit is still mentioned, the island is untouched
  const idle = applyNeighbourHelp(st, [{ kind: 'water', entityId: 'nope', at: now, nick: 'Кум' }], now);
  assert.equal(idle.changed, false);
  assert.match(idle.toast ?? '', /Кум заходили/);
});
