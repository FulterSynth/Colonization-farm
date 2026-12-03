import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILDINGS, CROP_LIST, getEffectiveFootprint, RESOURCE_META, RESOURCE_ORDER } from './catalog';
import {
  adminCollectAllStations,
  adminFillStationPiles,
  adminGrantResources,
  collectStationStorage,
  createInitialState,
  getCompletedPilesCount,
  getStationPileCounts,
  getStationStoredItems,
  harvestPlot,
  isAdminPlayerName,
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
  findStrictWalkPath,
  findWalkPath,
} from './pathfinding';

test('clean slate: exact 5 resources, 3 buildings, wheat crop only, zero quests', () => {
  assert.deepEqual(RESOURCE_ORDER, ['wood', 'tropicalWood', 'tropicalLeaves', 'stone', 'wheat']);
  assert.deepEqual(Object.keys(RESOURCE_META).sort(), [
    'stone',
    'tropicalLeaves',
    'tropicalWood',
    'wheat',
    'wood',
  ]);
  assert.deepEqual(
    BUILDINGS.map((b) => b.kind),
    ['lumberjack_hut', 'stonecutter_camp', 'plot'],
  );
  assert.deepEqual(
    CROP_LIST.map((c) => c.id),
    ['wheat'],
  );

  const st = createInitialState('Тест');
  assert.equal('quests' in st, false);
  assert.deepEqual(Object.keys(st.resources).sort(), [
    'stone',
    'tropicalLeaves',
    'tropicalWood',
    'wheat',
    'wood',
  ]);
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
  const rush = speedUpWorker(st, 'starter_stonecutter', t0 + 1000);
  assert.equal(rush.changed, true);
  st = rush.state;

  const station = st.islands.home.entities.find((e) => e.id === 'starter_stonecutter')!;
  assert.deepEqual(getStationPileCounts(station), [1, 0, 0]);
  assert.equal(st.resources.stone, startStone);

  const col = collectStationStorage(st, 'starter_stonecutter', t0 + 2000);
  assert.equal(col.changed, true);
  assert.equal(col.state.resources.stone, startStone + 1);
});

test('wheat planting, harvesting, and selling exact 5 resources', () => {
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
  assert.ok(blockedQueue.toast?.includes('не може дійти'));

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

  // Central courtyard between both stations must have a strict collision-free path
  const walkBetween = findStrictWalkPath(home, -4, 3, 2, 3);
  assert.equal(walkBetween.reached, true);
  assert.ok(walkBetween.waypoints.length > 0);
});

