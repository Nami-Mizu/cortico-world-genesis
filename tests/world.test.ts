import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ToolCallContext } from 'cortico/core/types.ts';
import { dryMountWorld, fakeWorldContext } from 'cortico/extensions/dry-mount.ts';
import { GENESIS_DEFAULTS } from '../src/config.ts';
import { GENESIS } from '../src/definition.ts';
import { cellIndexFor, climateAt, type Site } from '../src/site.ts';
import {
  BUILD_SPECS,
  KILN_STORE_RESOURCES,
  PIPE_POD_TARGET,
  POD_CAPACITY,
  SEALER_STORE_RESOURCES,
  SHIP_POD_ID,
  advanceCharter,
  advanceFlora,
  advanceIndustry,
  advanceLife,
  assertPipeWiring,
  beginBatteryUpgrade,
  buyMerchandise,
  CHARCOAL_PRICE_CREDITS,
  DRY_FOOD_PRICE_CREDITS,
  cryoDebtLayers,
  depositTo,
  foundSite,
  habitatStatus,
  habitatInteriorC,
  structureInteriorC,
  withdrawFrom,
  migratePipes,
  migrateYardFluids,
  WAREHOUSE_FLUID_CAP,
  TRANSFER_PUMP_KG_PER_HOUR,
  shipSupplyStatus,
  nowPlanetHours,
  POD_WARN_HOME_HOURS,
  isTimePaused,
  pauseTime,
  resumeTime,
  reviveDemand,
  deserializeGame,
  serializeGame,
  energyAvailable,
  GRID_CAP_PER_LOAD,
  GRID_CAP_MIN_KJ,
  GRID_LEAK_PER_HOME_HOUR,
  gridCapacityFor,
  gridKeyFor,
  payEnergy,
  WONDER_SPECS,
  sealerAt,
  setStructurePipe,
  settlePower,
  startGame,
  tick,
  storeCapacityKg,
  clampTimeAnchors,
  setSpeed,
  waitFor,
  WIND_MAX_PER_PLANET,
  windRateKjPerHour,
  advanceChemicalRooms,
  CHEMICAL_BAY_KG,
  CHEMICAL_RECIPES,
  chemicalBayKey,
  parseChemicalBayKey,
  EXTRACT_GAS_SPECS,
  FIRE_FUEL_KJ,
  CANNED_AMMONIA_PER_CAN_KG,
  plantingClimateC,
  sowAt,
  applyAlgae,
  renameSite,
  noteSite,
  clearSiteNotes,
  SITE_NOTE_LIMIT,
  addNotebookEntry,
  clearNotebook,
  notebookText,
  NOTEBOOK_LIMIT,
  NOTEBOOK_TEXT_LIMIT,
  wakeHumans,
  type GameState,
  type StructureRecord,
} from '../src/game.ts';
import { SAIL_COST_KJ, SAIL_KJ_PER_HOME_HOUR, SAIL_UPKEEP_KJ_PER_HOUR } from '../src/power.ts';
import { createSystem } from '../src/system.ts';
import { ANIMAL_MIN_PER_PLANET, respawnAnimals } from '../src/animal.ts';
import { oxygenLiters } from '../src/units.ts';
import {
  CRYO_DEBT_MAX_LAYERS,
  CRYO_SHORT_CAP_HOME_HOURS,
  PER_PERSON_HOUR,
  lifeDemand,
} from '../src/life.ts';
import { infoText } from '../src/info.ts';
import { inspectPlantText } from '../src/inspect.ts';
import { protocolStatus, protocolText } from '../src/protocol.ts';
import { advancePlant, COLONY_HARVEST_FRACTION, SPECIES, SPECIES_IDS, growthFactor, harvestPlant, newPlant, NUTRIENT_GROWTH_FLOOR, N_FIXATION_SPECIES, nFixationRate, resourceLabel, waterFactorOf, type PlantRecord, type SpeciesId } from '../src/flora.ts';
import { PIPE_BUFFER_KG, SEALER_CAPACITY_KG, KILN_CAPACITY_KG } from '../src/life.ts';
import { BATTERY_LEVELS, batteryCapacityKj, cloudRentRate, hoursUntilShopOpen } from '../src/trade.ts';
import type { GenesisPanelState } from '../src/panel-types.ts';
import { GameStore } from '../src/game-store.ts';
import { parseJsonTolerant } from '../src/save-io.ts';
import { GenesisStore } from '../src/store.ts';
import { FakeHost } from './helpers/fake-host.ts';

let scratchDir: string;
beforeEach(() => {
  scratchDir = mkdtempSync(join(tmpdir(), 'genesis-world-'));
});
afterEach(() => {
  rmSync(scratchDir, { recursive: true, force: true });
});

const CTX = {} as ToolCallContext;

function makeWorld() {
  return GENESIS.create(fakeWorldContext(GENESIS, { scratchDir }));
}

async function callTool(world: ReturnType<typeof makeWorld>, name: string, args: Record<string, unknown> = {}) {
  const tool = world.tools().find((t) => t.name === name);
  if (!tool) throw new Error(`no tool ${name}`);
  return tool.handler(args, CTX);
}

async function panel(world: ReturnType<typeof makeWorld>, method: string, args: unknown[] = []) {
  const decl = world.webUi?.();
  if (!decl?.invoke) throw new Error('no invoke');
  return (await decl.invoke('save', method, args)) as GenesisPanelState;
}

const text = (out: unknown): string => (typeof out === 'string' ? out : String((out as { text?: string }).text ?? ''));

const SPEC = { seed: 424242, starMass: 1, planetCount: 4, maxMoons: 2, starName: '长庚', homeName: '栖原' };

const DRAFT = { seed: 424242, starMass: 1, starName: '长庚', homeName: '栖原' };

describe('Genesis World', () => {
  it('干装载不给 failures', async () => {
    const report = await dryMountWorld(GENESIS, { scratchDir });
    expect(report.failures).toEqual([]);
  });

  it('默认配置能构造，enabled 为 false', () => {
    const world = makeWorld();
    expect(world.id).toBe('genesis');
    expect(GENESIS.defaults().enabled).toBe(false);
    expect(GENESIS_DEFAULTS.enabled).toBe(false);
  });

  it('创世一次：写存档、推 genesis.created、星卡带恒星', async () => {
    const world = makeWorld();
    const host = new FakeHost();
    await world.start(host);
    const out = text(await callTool(world, 'genesis_create', SPEC));
    expect(out).not.toContain('starName 是恒星名');
    expect((await panel(world, 'state')).locked).toBe(false);
    expect(host.events.map((e) => e.type)).toEqual(['genesis.created']);
    await world.stop();
  });

  it('第二次换 spec 不覆盖，也不回星卡', async () => {
    const world = makeWorld();
    await world.start(new FakeHost());
    await callTool(world, 'genesis_create', SPEC);
    const second = text(await callTool(world, 'genesis_create', { ...SPEC, seed: 999, planetCount: 7 }));
    expect(second).toContain('已经创世过了');
    expect(second).not.toContain('AU');
    await world.stop();
  });

  it('reset 必须带 DELETE，删档后可以重新创世', async () => {
    const world = makeWorld();
    await world.start(new FakeHost());
    await callTool(world, 'genesis_create', SPEC);
    const refused = text(await callTool(world, 'genesis_reset', { confirm: 'yes' }));
    expect(refused).toContain('DELETE');
    const removed = text(await callTool(world, 'genesis_reset', { confirm: 'DELETE' }));
    expect(removed.length).toBeGreaterThan(0);
    const again = await panel(world, 'state');
    expect(again.locked).toBe(true);
    await world.stop();
  });

  it('面板：未创世 locked 为真，创世后 locked 为假且有行星', async () => {
    const world = makeWorld();
    await world.start(new FakeHost());
    const before = await panel(world, 'state');
    expect(before.locked).toBe(true);
    expect(before.card).toBeNull();
    const after = await panel(world, 'create', [DRAFT]);
    expect(after.locked).toBe(false);
    expect(Array.isArray(after.planets)).toBe(true);
    // 没装【环境监测器】时星卡是空的——这是设计：看不见的东西不给数据。
    expect(after.card === null || typeof after.card === 'string').toBe(true);
    await world.stop();
  });

  it('面板 reset 也要 DELETE', async () => {
    const world = makeWorld();
    await world.start(new FakeHost());
    await panel(world, 'create', [DRAFT]);
    await expect(panel(world, 'reset', ['nope'])).rejects.toThrow(/DELETE/);
    const after = await panel(world, 'reset', ['DELETE']);
    expect(after.locked).toBe(true);
    await world.stop();
  });

  it('环境提示词带上局面变量', async () => {
    const world = makeWorld();
    await world.start(new FakeHost());
    const empty = (await world.envPromptVars()) as Record<string, string> | null;
    expect(empty).not.toBeNull();
    expect(Object.keys(empty ?? {})).toContain('genesis.summary');
    expect(Object.keys(empty ?? {})).toContain('genesis.planets');
    expect(empty?.['genesis.summary']).toContain('还没有创世');
    await callTool(world, 'genesis_create', SPEC);
    const filled = (await world.envPromptVars()) as Record<string, string> | null;
    expect(filled?.['genesis.summary']).toContain('已创世');
    await world.stop();
  });

  it('越界恒星质量被拒，且不写存档', async () => {
    const world = makeWorld();
    await world.start(new FakeHost());
    const bad = text(await callTool(world, 'genesis_create', { ...SPEC, starMass: 99 }));
    expect(bad.length).toBeGreaterThan(0);
    const state = await panel(world, 'state');
    expect(state.locked).toBe(true);
    await world.stop();
  });

  it('同 spec 两次创世得到同一张星卡（确定性）', async () => {
    const one = makeWorld();
    await one.start(new FakeHost());
    expect(text(await callTool(one, 'genesis_card'))).toContain('还没有创世');
    await callTool(one, 'genesis_create', SPEC);
    const cardOne = text(await callTool(one, 'genesis_card'));
    await one.stop();

    const two = makeWorld();
    await two.start(new FakeHost());
    await callTool(two, 'genesis_create', SPEC);
    const cardTwo = text(await callTool(two, 'genesis_card'));
    expect(cardTwo).toBe(cardOne);
    await two.stop();
  });

  it('工具表是 41 个，含创世/建造/奇观/倍速/管路/施肥/暂停/工作笔记，且并掉了七个重复入口', () => {
    const world = makeWorld();
    const names = world.tools().map((tool) => tool.name);
    expect(names.length).toBe(41);
    expect(names).toContain('genesis_create');
    expect(names).toContain('genesis_install');
    expect(names).toContain('genesis_wonder');
    expect(names).toContain('genesis_speed');
    expect(names).toContain('genesis_pipe');
    expect(names).toContain('genesis_fertilize');
    expect(names).toContain('genesis_pause');
    expect(names).toContain('genesis_notebook');
    expect(names).not.toContain('genesis_algae');
    // 4.14.0 并掉的七个入口：menu 并入 create、terrain 并入 look、sun 并入 time、
    // transit 并入 card、recipes 并入 upgrade、crops 并入 flora、burn 早已停用。
    for (const gone of ['genesis_menu', 'genesis_terrain', 'genesis_sun', 'genesis_transit', 'genesis_recipes', 'genesis_crops', 'genesis_burn']) {
      expect(names).not.toContain(gone);
    }
  });

  it('施肥是一个入口、五种料（4.0.0）', () => {
    const world = makeWorld();
    const tool = world.tools().find((t) => t.name === 'genesis_fertilize');
    expect(tool).toBeTruthy();
    const params = tool!.parameters as { properties: { material: { enum: string[] } }; required?: string[] };
    expect(params.properties.material.enum).toEqual(['compost', 'ash', 'fertilizer', 'ammonia', 'algae']);
    expect(params.required ?? []).toEqual([]);
  });

  it('封装器是容器：只收自己的料与成品（3.7.0）', () => {
    const sealer = { id: 'sealer-1', kind: 'sealer', siteKey: 'p0@0,0', planetIndex: 0 } as unknown as StructureRecord;
    expect(storeCapacityKg(sealer)).toBe(SEALER_CAPACITY_KG);
    for (const resource of SEALER_STORE_RESOURCES) {
      expect(storeCapacityKg(sealer, resource)).toBe(SEALER_CAPACITY_KG);
    }
    expect(storeCapacityKg(sealer, 'iron')).toBe(0);
    expect(storeCapacityKg(sealer, 'tungsten')).toBe(0);
  });

  it('sealerAt 只认同一个站点上的封装器（3.7.0）', () => {
    const state = {
      structures: [
        { id: 'sealer-1', kind: 'sealer', siteKey: 'p0@0,0', planetIndex: 0 },
        { id: 'sealer-2', kind: 'sealer', siteKey: 'p0@5,5', planetIndex: 0 },
        { id: 'kiln-1', kind: 'kiln', siteKey: 'p0@0,0', planetIndex: 0 },
      ],
    } as unknown as GameState;
    expect(sealerAt(state, 'p0@5,5')?.id).toBe('sealer-2');
    expect(sealerAt(state, 'p0@0,0')?.id).toBe('sealer-1');
    expect(sealerAt(state, 'p0@9,9')).toBeUndefined();
  });

  it('云超算的租金：望远镜 lv2 起才租得出去，费率随等级涨（3.8.0）', () => {
    expect(cloudRentRate(0)).toBe(0);
    expect(cloudRentRate(1)).toBe(0);
    expect(cloudRentRate(2)).toBe(8);
    expect(cloudRentRate(3)).toBe(10);
    // 越界的等级不能凭空给费率（存档被手改成 9 时也不能白送信用点）。
    expect(cloudRentRate(9)).toBe(0);
  });

  it('云超算是科技线建筑：造价/钨/施工/维护与公开的数值一致（3.8.0）', () => {
    const spec = BUILD_SPECS.cloud_cluster;
    expect(spec.charter).toBe('tech');
    expect(spec.costKj).toBe(600_000);
    expect(spec.tungsten).toBe(40);
    expect(spec.buildHours).toBe(4);
    expect(spec.upkeepKjPerHour).toBe(1_500);
  });

  it('云超算每小时每座租 4 点、按望远镜等级计价，且排在 S2 机关前面（3.8.0）', () => {
    const system = createSystem(SPEC);
    const NOW = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, NOW);
    const home = base.homePlanetIndex;
    const day = Math.floor(nowPlanetHours(base, NOW) / 24);
    const cloud = (id: string): StructureRecord =>
      ({ id, kind: 'cloud_cluster', siteKey: `p${home}@0,0`, planetIndex: home }) as unknown as StructureRecord;
    // delta 恰好 3 小时：特许结算是按 lastCharterHomeHours 到 nowMs 的差算的。
    const game = (extra: Partial<GameState>): GameState => ({
      ...base,
      charter: 'tech',
      staff: 8,
      compute: 500,
      energyKj: 900_000,
      upgrades: { ...base.upgrades, telescope: 2 },
      structures: [...base.structures, cloud('cloud-1'), cloud('cloud-2')],
      lastCharterHomeHours: nowPlanetHours(base, NOW) - 3,
      lastPayrollDay: day,
      lastAttritionDay: day,
      rentDay: day,
      ...extra,
    });

    const lv2 = advanceCharter(system, game({}), NOW).state;
    expect(lv2.rentedCompute).toBe(24);
    expect(lv2.rentCreditsToday).toBe(192);
    expect(lv2.compute).toBe(476);

    const lv3 = advanceCharter(system, game({ upgrades: { ...base.upgrades, telescope: 3 } }), NOW).state;
    expect(lv3.rentedCompute).toBe(24);
    expect(lv3.rentCreditsToday).toBe(240);

    // 只有 2 点算力时，云超算先拿走；S2 机关一分钱电都换不到。
    const ordered = advanceCharter(system, game({ compute: 2, wonders: ['s2_engine'] }), NOW).state;
    expect(ordered.rentedCompute).toBe(2);
    expect(ordered.rentCreditsToday).toBe(16);
    expect(ordered.compute).toBe(0);
    expect(ordered.energyKj).toBe(900_000);

    // 算力不够时只租存量，不透支。
    const small = advanceCharter(system, game({ compute: 3 }), NOW).state;
    expect(small.rentedCompute).toBe(3);
    expect(small.rentCreditsToday).toBe(24);
    expect(small.compute).toBe(0);
  });

  it('云超算的租约按日结算：换日推一条 genesis.rent 并清零今日计数（3.8.0）', () => {
    const system = createSystem(SPEC);
    const NOW = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, NOW);
    const home = base.homePlanetIndex;
    const day = Math.floor(nowPlanetHours(base, NOW) / 24);
    const state: GameState = {
      ...base,
      charter: 'tech',
      staff: 8,
      compute: 10,
      energyKj: 900_000,
      upgrades: { ...base.upgrades, telescope: 2 },
      structures: [...base.structures, { id: 'cloud-1', kind: 'cloud_cluster', siteKey: `p${home}@0,0`, planetIndex: home } as unknown as StructureRecord],
      lastCharterHomeHours: nowPlanetHours(base, NOW) - 3,
      lastPayrollDay: day,
      lastAttritionDay: day,
      rentDay: day - 1,
      rentedCompute: 10,
      rentCreditsToday: 80,
      rentCreditsTotal: 80,
    };
    const out = advanceCharter(system, state, NOW);
    const digest = out.events.find((event) => event.type === 'genesis.rent');
    expect(digest?.text).toContain('昨天租出去 10 点');
    expect(digest?.text).toContain('80 信用点');
    // 昨天那 80 点已经记在累计里；今天 10 点算力只够租 10 点（一座 × 4 点/时 × 3 小时 = 12 点的额度）。
    expect(out.state.rentCreditsTotal).toBe(80 + 10 * 8);
    expect(out.state.rentCreditsToday).toBe(10 * 8);
  });

  it('一株的收成就是主产物：纤维按整株给，生物质是等量副产物（3.8.1）', () => {
    const genes = { tempOptC: 8, waterNeed: 0.3, growthRate: 1, yield: 1, climateTolerance: 0 };
    const ripe = { ...newPlant('moss-1', 'moss', genes, 0), stage: 'ripe' as const, progress: 0.95, health: 100 };
    const moss = harvestPlant(ripe, 0.5, 1);
    const expected = 3 * 1 * (0.7 + 0.3 * 0.5) * 1;
    expect(moss.resource).toBe('fiber');
    expect(moss.resourceKg).toBeCloseTo(expected, 2);
    expect(moss.biomassKg).toBeCloseTo(expected, 2);

    const colonyPlant = { ...newPlant('algae-1', 'cyanobacteria', genes, 0), biomassKg: 1.05, health: 100 };
    const colony = harvestPlant(colonyPlant, 0.5, 1);
    // 收走 (1.05 − 0.05 接种量) 的一半 = 0.5 kg（4.8.3 起从六成改成五成），主产物与生物质各一份。
    expect(colony.resource).toBe('phycocyanin');
    expect(colony.resourceKg).toBe(0.5);
    expect(colony.biomassKg).toBe(0.5);
  });

  it('养分见底只减速：不进应激、不掉血、也不会停死（3.8.2）', () => {
    const genes = { tempOptC: 8, waterNeed: 0.3, growthRate: 1, yield: 1, climateTolerance: 0 };
    const plant = { ...newPlant('moss-starved', 'moss', genes, 0), stage: 'seed' as const, progress: 0.2, health: 100 };
    const barren = { tempC: 8, wetness: 0.8, fertility: 1, nutrients: { n: 0, p: 0, k: 0, trace: 0 } };
    const rich = { tempC: 8, wetness: 0.8, fertility: 1, nutrients: { n: 5, p: 5, k: 5, trace: 5 } };
    const out = advancePlant(plant, barren, 24);
    expect(out.plant.stress).toBe(false);
    expect(out.plant.starved).toBe(true);
    expect(out.plant.health).toBe(100);
    expect(out.plant.progress).toBeGreaterThan(0.2);
    const lowFactor = growthFactor(plant, barren);
    expect(lowFactor).toBeGreaterThan(0);
    // 养分这一项被压到下限，正好是满肥时的 NUTRIENT_GROWTH_FLOOR 倍。
    expect(lowFactor).toBeCloseTo(growthFactor(plant, rich) * NUTRIENT_GROWTH_FLOOR, 5);

    // 藻类落在海洋格（养分天生是 0）也照样长，只是慢。蓝藻的温区是 10–45℃，所以换成 30℃。
    const algaeGenes = { ...genes, tempOptC: 30, waterNeed: 0.5 };
    const algae = { ...newPlant('algae-starved', 'cyanobacteria', algaeGenes, 0), biomassKg: 0.5, health: 100 };
    const ocean = { tempC: 30, wetness: 0.8, fertility: 1, nutrients: { n: 0, p: 0, k: 0, trace: 0 } };
    const grown = advancePlant(algae, ocean, 24);
    expect(grown.plant.biomassKg).toBeGreaterThan(0.5);
    expect(grown.plant.stress).toBe(false);
  });

  it('藻群长到九成就算成熟，不会卡在 98% 收不了（4.8.2）', () => {
    const genes = { tempOptC: 30, waterNeed: 0.5, growthRate: 1, yield: 1, climateTolerance: 0 };
    const climate = { tempC: 30, wetness: 0.8, fertility: 0.8, nutrients: { n: 5, p: 5, k: 5, trace: 5 } };
    // 1.5 kg 是蓝藻的理论上限，1.4 kg 已经是 93%——旧逻辑里 stage 永远是生长。
    const colony: PlantRecord = { ...newPlant('algae-ripe', 'cyanobacteria', genes, 0), biomassKg: 1.4, progress: 1.4 / 1.5, health: 100 };
    const grown = advancePlant(colony, climate, 1);
    expect(grown.plant.stage).toBe('ripe');
    expect(grown.events.some((e) => e.type === 'ripe')).toBe(true);

    const card = inspectPlantText(grown.plant, climate, 'p1@0,0');
    expect(card).toContain('可以收了');

    const cut = harvestPlant(grown.plant, 0.8, 1);
    // 4.8.3：收一半（(1.4 − 0.05) × 0.5 = 0.675，两位小数记 0.68），留一半继续长。
    expect(cut.biomassKg).toBe(0.68);
    expect(COLONY_HARVEST_FRACTION).toBe(0.5);
    expect(cut.plant?.stage).toBe('vegetative');
    // 收完还会继续长。
    const again = advancePlant(cut.plant!, climate, 5);
    expect(again.plant.biomassKg).toBeGreaterThan(cut.plant!.biomassKg);
  });

  it('蓝藻固氮按湿重算：长得越壮、种得越多，补氮越快（4.9.0）', () => {
    const NOW = 1_700_000_000_000;
    const system = createSystem({ seed: 778899, starMass: 1, planetCount: 4, maxMoons: 2 });
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, NOW);
    const genes = { tempOptC: 30, waterNeed: 0.5, growthRate: 1, yield: 1, climateTolerance: 0 };
    const landSite = {
      key: 'p1@0.0,0.0',
      planetIndex: base.homePlanetIndex,
      latDeg: 0,
      lonDeg: 0,
      cellI: 10,
      cellJ: 10,
      kind: 'land' as const,
      foundedHomeHours: 0,
      nutrients: { n: 0.01, p: 0.01, k: 0.01, trace: 0.01 },
    };
    const waterSite = { ...landSite, key: 'p1@0.0,0.1', latDeg: 0, lonDeg: 0.1, cellI: 10, cellJ: 11, kind: 'water' as const };
    const startHours = nowPlanetHours(base, NOW);
    const gain = (kg: number): { fixed: number; state: GameState } => {
      const state: GameState = {
        ...base,
        sites: [landSite, waterSite],
        plants: { [waterSite.key]: [{ ...newPlant('c1', 'cyanobacteria', genes, 0), biomassKg: kg, health: 100 }] },
        lastFloraHomeHours: startHours,
      };
      const out = advanceFlora(system, state, NOW + 10 * base.msPerPlanetHour);
      const land = out.state.sites.find((s) => s.key === landSite.key)!;
      return { fixed: land.nutrients.n - 0.01, state: out.state };
    };
    // 10 小时、一丛 0.4 kg：0.4 × 0.0002 × 10 = 0.0008 氮。
    const small = gain(0.4);
    expect(small.fixed).toBeCloseTo(0.0008, 6);
    // 同一段时间、一丛 1.6 kg 是四倍（按重量，不是按「群数」）。
    expect(gain(1.6).fixed / small.fixed).toBeCloseTo(4, 3);
  });

  it('三种藻都固氮，速率按物种排（4.11.0）', () => {
    const NOW = 1_700_000_000_000;
    const system = createSystem({ seed: 778899, starMass: 1, planetCount: 4, maxMoons: 2 });
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, NOW);
    const genes = { tempOptC: 30, waterNeed: 0.5, growthRate: 1, yield: 1, climateTolerance: 0 };
    const landSite = {
      key: 'p1@0.0,0.0',
      planetIndex: base.homePlanetIndex,
      latDeg: 0,
      lonDeg: 0,
      cellI: 10,
      cellJ: 10,
      kind: 'land' as const,
      foundedHomeHours: 0,
      nutrients: { n: 0.01, p: 0.01, k: 0.01, trace: 0.01 },
    };
    const waterSite = { ...landSite, key: 'p1@0.0,0.1', latDeg: 0, lonDeg: 0.1, cellI: 10, cellJ: 11, kind: 'water' as const };
    const startHours = nowPlanetHours(base, NOW);
    const fixedBy = (species: SpeciesId): number => {
      const state: GameState = {
        ...base,
        sites: [landSite, waterSite],
        plants: { [waterSite.key]: [{ ...newPlant('c1', species, genes, 0), biomassKg: 1, health: 100 }] },
        lastFloraHomeHours: startHours,
      };
      const out = advanceFlora(system, state, NOW + 10 * base.msPerPlanetHour);
      return out.state.sites.find((s) => s.key === landSite.key)!.nutrients.n - 0.01;
    };
    // 1 kg · 10 小时：蓝藻 0.002、硅藻 0.001、冰藻 0.0006。
    expect(fixedBy('cyanobacteria')).toBeCloseTo(0.002, 6);
    expect(fixedBy('diatom')).toBeCloseTo(0.001, 6);
    expect(fixedBy('ice_alga')).toBeCloseTo(0.0006, 6);
    expect(nFixationRate('moss')).toBe(0);
    expect(N_FIXATION_SPECIES).toEqual(['cyanobacteria', 'diatom', 'ice_alga']);
  });

  it('藻肥三种固氮藻都能取，效力按速率折算（4.11.0）', () => {
    const NOW = 1_700_000_000_000;
    const system = createSystem({ seed: 778899, starMass: 1, planetCount: 4, maxMoons: 2 });
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, NOW);
    const genes = { tempOptC: 30, waterNeed: 0.5, growthRate: 1, yield: 1, climateTolerance: 0 };
    const landSite = {
      key: 'p1@0.0,0.0',
      planetIndex: base.homePlanetIndex,
      latDeg: 0,
      lonDeg: 0,
      cellI: 10,
      cellJ: 10,
      kind: 'land' as const,
      foundedHomeHours: 0,
      nutrients: { n: 0.01, p: 0.01, k: 0.01, trace: 0.01 },
    };
    const waterSite = { ...landSite, key: 'p1@0.0,0.1', latDeg: 0, lonDeg: 0.1, cellI: 10, cellJ: 11, kind: 'water' as const };
    const before = (species: SpeciesId) => {
      const state: GameState = {
        ...base,
        sites: [landSite, waterSite],
        plants: { [waterSite.key]: [{ ...newPlant('c1', species, genes, 0), biomassKg: 3.4, health: 100 }] },
        energyKj: 5000,
      };
      const out = applyAlgae(system, state, landSite.key, waterSite.key, 'c1');
      return {
        n: out.state.sites.find((s) => s.key === landSite.key)!.nutrients.n - 0.01,
        text: out.text,
      };
    };
    expect(before('cyanobacteria').n).toBeCloseTo(0.02, 4);
    expect(before('diatom').n).toBeCloseTo(0.01, 4);
    expect(before('ice_alga').n).toBeCloseTo(0.006, 4);
    expect(before('diatom').text).toContain('硅藻');
  });

  it('种之前先量温度：不在该物种适应温区就直接拒绝，温室算过之后才作数（4.11.0）', () => {
    const NOW = 1_700_000_000_000;
    const system = createSystem({ seed: 424242, starMass: 1, planetCount: 4, maxMoons: 2 });
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, NOW);
    // 找一个真实站点坐标建站，量出它现在的温度。
    let founded: { state: GameState; siteKey: string } | undefined;
    for (const lat of [60, -60, 20, -20, 0]) {
      for (const lon of [0, 40, -40, 90]) {
        try {
          const out = foundSite(system, base, lat, lon, NOW);
          founded = { state: out.state, siteKey: out.state.sites[out.state.sites.length - 1]!.key };
          break;
        } catch {
          // 这一格建不了站（海面/冰盖/太挤），换一个。
        }
      }
      if (founded) break;
    }
    expect(founded).toBeDefined();
    const { state, siteKey } = founded!;
    const temp = plantingClimateC(system, state, siteKey, NOW);
    expect(temp).not.toBeNull();
    const t = temp!;
    // 喜热的蕨类（40–80℃）在非热站点一定越界。
    const hotBag = { id: 'bag-hot', species: 'hot_fern' as SpeciesId, genes: { tempOptC: 60, waterNeed: 0.4, growthRate: 1, yield: 1, climateTolerance: 0 }, count: 5, packagingKg: 0.02, premium: false };
    const withBag: GameState = { ...state, seedBags: [...state.seedBags, hotBag] };
    expect(() => sowAt(system, withBag, siteKey, hotBag.id, 1, NOW)).toThrow(/适应温区/);
    // 换一种温区覆盖当前温度的作物就能种下去。
    const fitSpecies: SpeciesId = t <= 0 ? 'polar_moss' : t <= 40 ? 'lichen' : 'hot_fern';
    const fitBag = { ...hotBag, id: 'bag-fit', species: fitSpecies, genes: { ...hotBag.genes, tempOptC: t } };
    const planted = sowAt(system, { ...withBag, seedBags: [...withBag.seedBags, fitBag] }, siteKey, fitBag.id, 1, NOW);
    expect(planted.text).toContain('种下');
    // 温室把温度压到 22℃ 之后，原来被拒的物种就能种了（同一条检查，面板也走它）。
    const greenhouse: StructureRecord = {
      id: 'gh-1',
      kind: 'greenhouse',
      siteKey,
      planetIndex: state.sites.find((s) => s.key === siteKey)!.planetIndex,
      builtHomeHours: 0,
      targetTempC: 22,
      cores: ['heater'],
    };
    const warmed: GameState = { ...withBag, structures: [...withBag.structures, greenhouse], energyKj: 100_000 };
    if (t !== 22) {
      const mossBag = { ...hotBag, id: 'bag-moss', species: 'moss' as SpeciesId };
      const ok = sowAt(system, { ...warmed, seedBags: [...warmed.seedBags, mossBag] }, siteKey, mossBag.id, 1, NOW);
      expect(ok.text).toContain('种下');
    }
  });

  it('亚适应激只掉到 25%，出耐受区间才会枯死（3.8.3）', () => {
    const genes = { tempOptC: 20, waterNeed: 0.4, growthRate: 1, yield: 1, climateTolerance: 0 };
    const plant: PlantRecord = { ...newPlant('moss-stressed', 'moss', genes, 0), stage: 'seed', progress: 0.3, health: 100 };
    // 在耐受区间内，但温度离最适 8℃、湿度只比需水高 0.02：env < 0.35，属于亚适应激。
    const hungry = { tempC: 12, wetness: 0.42, fertility: 1, nutrients: { n: 5, p: 5, k: 5, trace: 5 } };
    let p: PlantRecord = plant;
    for (let i = 0; i < 200; i += 1) p = advancePlant(p, hungry, 1).plant;
    expect(p.stress).toBe(true);
    expect(p.health).toBe(25);

    // 出耐受区间（太冷）才是真危险：会一路掉到 0 并枯萎。
    let q: PlantRecord = plant;
    for (let i = 0; i < 60; i += 1) q = advancePlant(q, { ...hungry, tempC: -60 }, 1).plant;
    expect(q.health).toBe(0);
    expect(q.stage).toBe('withering');
  });

  it('管路：泵只能接净化器，净化器只能接仓库/居所/着陆舱，抽氧提取器只能接居所/着陆舱（3.9.0）', () => {
    expect(PIPE_POD_TARGET).toBe(SHIP_POD_ID);
    const system = createSystem(SPEC);
    const NOW = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, NOW);
    const home = base.homePlanetIndex;
    const site = `p${home}@0,0`;
    const at = (id: string, kind: StructureRecord['kind'], extra: Partial<StructureRecord> = {}): StructureRecord =>
      ({ id, kind, siteKey: site, planetIndex: home, ...extra }) as unknown as StructureRecord;
    const pump = at('pump-1', 'pump');
    const purifier = at('purifier-1', 'purifier');
    const warehouse = at('warehouse-1', 'warehouse');
    const habitat = at('habitat-1', 'habitat');
    const extractor = at('extractor-1', 'atmo_extractor');
    const ammonia = at('extractor-2', 'atmo_extractor', { extractGas: 'ammonia' });
    const state: GameState = {
      ...base,
      structures: [pump, purifier, warehouse, habitat, extractor, ammonia],
    };

    // 泵：只能接净化器。
    expect(() => assertPipeWiring(system, state, pump, 'warehouse-1')).toThrow(/只能接净化器/);
    expect(() => assertPipeWiring(system, state, pump, 'purifier-1')).not.toThrow();
    // 净化器：仓库/居所/着陆舱都可以，净化器接另一个净化器不行。
    expect(() => assertPipeWiring(system, state, purifier, 'warehouse-1')).not.toThrow();
    expect(() => assertPipeWiring(system, state, purifier, 'habitat-1')).not.toThrow();
    expect(() => assertPipeWiring(system, state, purifier, PIPE_POD_TARGET)).not.toThrow();
    expect(() => assertPipeWiring(system, state, purifier, 'purifier-1')).toThrow(/出口不能接自己/);
    const otherPurifier = at('purifier-2', 'purifier');
    const twoPurifiers: GameState = { ...state, structures: [...state.structures, otherPurifier] };
    expect(() => assertPipeWiring(system, twoPurifiers, purifier, 'purifier-2')).toThrow(/只能接仓库/);
    // 抽氧提取器：只能接居所/着陆舱；抽氨的走货舱，不用管。
    expect(() => assertPipeWiring(system, state, extractor, 'warehouse-1')).toThrow(/只能接居所或着陆舱/);
    expect(() => assertPipeWiring(system, state, extractor, 'habitat-1')).not.toThrow();
    expect(() => assertPipeWiring(system, state, extractor, PIPE_POD_TARGET)).not.toThrow();
    expect(() => assertPipeWiring(system, state, ammonia, 'habitat-1')).toThrow(/不用接管路/);

    // 拆管与接管的文案。
    const wired = setStructurePipe(system, state, 'pump-1', 'purifier-1');
    expect(wired.state.structures.find((s) => s.id === 'pump-1')?.pipesOut).toBe('purifier-1');
    expect(wired.text).toContain('接好了');
    const unwired = setStructurePipe(system, wired.state, 'pump-1', undefined);
    expect(unwired.state.structures.find((s) => s.id === 'pump-1')?.pipesOut).toBeUndefined();

    // 旧档迁移：没接管的泵自动接同站点的净化器；所有没接的源都会补上，且幂等。
    const migrated = migratePipes(system, state);
    expect(migrated.wired).toBeGreaterThanOrEqual(1);
    expect(migrated.state.structures.find((s) => s.id === 'pump-1')?.pipesOut).toBe('purifier-1');
    expect(migrated.state.structures.find((s) => s.id === 'purifier-1')?.pipesOut).toBe('warehouse-1');
    expect(migrated.state.structures.find((s) => s.id === 'extractor-1')?.pipesOut).toBe('habitat-1');
    expect(migratePipes(system, migrated.state).wired).toBe(0);

    // 净化器有个 200 kg 的原水缓冲，别的资源还是倒不进去。
    expect(storeCapacityKg(purifier)).toBe(PIPE_BUFFER_KG);
    expect(storeCapacityKg(purifier, 'water')).toBe(PIPE_BUFFER_KG);
    expect(storeCapacityKg(purifier, 'iron')).toBe(0);
  });

  it('活性炭与水链在手册里查得到（3.9.1）', () => {
    const charcoal = infoText('活性炭');
    expect(charcoal).toContain('活性炭');
    expect(charcoal).toContain('炭化炉');
    expect(infoText('charcoal')).toContain('活性炭');

    const drink = infoText('饮用水');
    expect(drink).toContain('净化器');
    expect(infoText('氧气瓶')).toContain('封装器');
  });

  it('炭化炉是容器：只收生物质与自己的产物（3.9.2）', () => {
    const kiln = { id: 'kiln-1', kind: 'kiln', siteKey: 'p1@0,0', planetIndex: 1 } as StructureRecord;
    expect(KILN_STORE_RESOURCES).toEqual(['biomass', 'charcoal', 'ash']);
    expect(storeCapacityKg(kiln)).toBe(KILN_CAPACITY_KG);
    for (const resource of KILN_STORE_RESOURCES) {
      expect(storeCapacityKg(kiln, resource)).toBe(KILN_CAPACITY_KG);
    }
    expect(storeCapacityKg(kiln, 'iron')).toBe(0);
  });

  it('水分倍率：刚过需水线就接近满速（4.2.0）', () => {
    const genes = { tempOptC: 18, waterNeed: 0.3, growthRate: 1, yield: 1, climateTolerance: 0 };
    const plant = newPlant('water-1', 'moss', genes, 0);
    const climate = (wetness: number) => ({
      tempC: 18,
      wetness,
      fertility: 1,
      nutrients: { n: 1, p: 1, k: 1, trace: 1 },
    });
    // 没过需水线：一点不长，也不进应激。
    expect(waterFactorOf(plant, climate(0.3))).toBe(0);
    expect(waterFactorOf(plant, climate(0.29))).toBe(0);
    // 刚过线一点点：已经得到接近满速的倍率（以前这里只有 0.02）。
    expect(waterFactorOf(plant, climate(0.31))).toBeCloseTo(0.18, 2);
    expect(waterFactorOf(plant, climate(0.34))).toBeCloseTo(0.72, 2);
    // 过线 0.05 就 0.9，过线 0.15 满格。
    expect(waterFactorOf(plant, climate(0.35))).toBeCloseTo(0.9, 2);
    expect(waterFactorOf(plant, climate(0.4))).toBeCloseTo(0.95, 2);
    expect(waterFactorOf(plant, climate(0.45))).toBe(1);
    expect(waterFactorOf(plant, climate(0.9))).toBe(1);
    // 生长因子跟着水分走：够水时不再被水分拖成零点几。
    const wet = growthFactor(plant, climate(0.36));
    const dry = growthFactor(plant, climate(0.32));
    expect(wet).toBeGreaterThan(dry);
    expect(wet).toBeGreaterThan(0.8);
  });

  it('休眠损耗：宽限 72 母星时，之后每 24 小时一层，最多 3 层（4.3.0 / 4.16.9）', () => {
    const at = (hours: number): GameState => ({ cryoShortHours: hours }) as unknown as GameState;
    expect(CRYO_DEBT_MAX_LAYERS).toBe(3);
    expect(cryoDebtLayers(at(0))).toBe(0);
    expect(cryoDebtLayers(at(72))).toBe(0);
    // 刚过宽限线只过了 1 小时，还没满一层。
    expect(cryoDebtLayers(at(73))).toBe(0);
    expect(cryoDebtLayers(at(96))).toBe(1);
    expect(cryoDebtLayers(at(120))).toBe(2);
    // 攒到 3 层就封顶，不会无限涨。
    expect(cryoDebtLayers(at(200))).toBe(3);
    expect(cryoDebtLayers(at(400))).toBe(3);

    // 每人每母星时吃 0.025 kg 粮、0.1 L 水、0.035 kg 氧（醒着），休眠按 20% 算。
    expect(PER_PERSON_HOUR.food).toBeCloseTo(0.025, 6);
    expect(PER_PERSON_HOUR.water).toBeCloseTo(0.1, 6);
    expect(PER_PERSON_HOUR.oxygen).toBeCloseTo(0.035, 6);
    const awakeDay = lifeDemand(1, 0, 24);
    expect(awakeDay.food).toBeCloseTo(0.6, 6);
    expect(awakeDay.water).toBeCloseTo(2.4, 6);
    expect(awakeDay.oxygen).toBeCloseTo(0.84, 6);
    const asleepDay = lifeDemand(0, 1, 24);
    expect(asleepDay.food).toBeCloseTo(0.12, 6);
    expect(asleepDay.water).toBeCloseTo(0.48, 6);
    expect(asleepDay.oxygen).toBeCloseTo(0.168, 6);

    // 没有断供：只收 24 小时的垫底补给（20 人休眠 24 小时 ≈ 粮 2.4 / 水 9.6 / 氧 3.36）。
    const clean = reviveDemand(at(0), 20);
    expect(clean.layers).toBe(0);
    expect(clean.food).toBeCloseTo(2.4, 2);
    expect(clean.water).toBeCloseTo(9.6, 2);
    expect(clean.oxygen).toBeCloseTo(3.36, 2);

    // 断供攒到 2 层：每人每层再补 0.4 kg 粮、0.5 L 水、0.1 kg 氧。
    const debt = reviveDemand(at(120), 20);
    expect(debt.layers).toBe(2);
    expect(debt.food).toBeCloseTo(2.4 + 20 * 2 * 0.4, 2);
    expect(debt.water).toBeCloseTo(9.6 + 20 * 2 * 0.5, 2);
    expect(debt.oxygen).toBeCloseTo(3.36 + 20 * 2 * 0.1, 2);
  });

  it('旧档的休眠损耗读档就夹到 3 层（4.16.9）', () => {
    const system = createSystem({ seed: 123457, starMass: 1, planetCount: 4, maxMoons: 2 });
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, 1_700_000_000_000);
    const raw = serializeGame({ ...base, cryoShortHours: 400 }) as unknown as { game: Record<string, unknown> };
    raw.game.cryoShortHours = 400;
    const loaded = deserializeGame(system, raw);
    expect(CRYO_SHORT_CAP_HOME_HOURS).toBe(72 + 3 * 24);
    expect(loaded.cryoShortHours).toBe(CRYO_SHORT_CAP_HOME_HOURS);
    expect(cryoDebtLayers(loaded)).toBe(3);
  });

  it('断供要持续超过 1 母星时才预警：一小时的取整短缺不算（4.16.2）', () => {
    const system = createSystem({ seed: 909091, starMass: 1, planetCount: 4, maxMoons: 2 });
    const T0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, T0);
    // 舱里刚好差一点点水（20 人休眠 1 小时要 0.4 L）：这是取整抖动，不是真断供。
    const transient: GameState = {
      ...base,
      energyKj: 50_000,
      stores: { [SHIP_POD_ID]: { biomass: 40, water_drink: 0.3996, oxygen: 24 } },
      lastLifeHomeHours: nowPlanetHours(base, T0),
    };
    const once = advanceLife(system, transient, T0 + base.msPerPlanetHour);
    expect(once.events.filter((e) => e.type === 'genesis.lowstock')).toHaveLength(0);
    expect(once.state.cryoShortHours ?? 0).toBe(0);
    // 下一小时补上水，断供状态应当被清掉。
    const refilled: GameState = {
      ...once.state,
      stores: { [SHIP_POD_ID]: { biomass: 40, water_drink: 20, oxygen: 24 } },
      lastLifeHomeHours: nowPlanetHours(once.state, T0 + base.msPerPlanetHour),
    };
    const after = advanceLife(system, refilled, T0 + 2 * base.msPerPlanetHour);
    expect(after.state.cryoShortSince).toBeUndefined();
    expect(after.events.filter((e) => e.type === 'genesis.lowstock')).toHaveLength(0);

    // 真断供：连着一小时给不齐，第二小时才记账、才预警。
    const empty: GameState = {
      ...base,
      energyKj: 50_000,
      stores: { [SHIP_POD_ID]: {} },
      lastLifeHomeHours: nowPlanetHours(base, T0),
    };
    const first = advanceLife(system, empty, T0 + base.msPerPlanetHour);
    expect(first.state.cryoShortHours ?? 0).toBe(0);
    expect(first.events.filter((e) => e.type === 'genesis.lowstock')).toHaveLength(0);
    const second = advanceLife(system, { ...first.state, lastLifeHomeHours: nowPlanetHours(first.state, T0 + base.msPerPlanetHour) }, T0 + 2 * base.msPerPlanetHour);
    expect(second.state.cryoShortHours).toBe(1);
    expect(second.events.some((e) => e.type === 'genesis.lowstock' && e.text.includes('断供'))).toBe(true);
  });

  it('暂停：时钟停住，继续时不跳时间，在途时刻一起后移（4.4.0）', () => {
    const system = createSystem({ seed: 246810, starMass: 1, planetCount: 4, maxMoons: 2 });
    const T0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, T0);
    const before = nowPlanetHours(base, T0 + 10 * base.msPerPlanetHour);

    // 暂停在 T0 之后的某一刻：之后无论现实过多久，母星时都不动。
    const pausedAt = T0 + 10 * base.msPerPlanetHour;
    const paused = pauseTime(base, pausedAt);
    expect(isTimePaused(paused)).toBe(true);
    expect(nowPlanetHours(paused, pausedAt + 500 * base.msPerPlanetHour)).toBeCloseTo(before, 6);
    // 重复暂停不动锚点。
    expect(pauseTime(paused, pausedAt + 9999)).toBe(paused);

    // 继续：epoch 整体后移「暂停了多久」，于是恢复后第一刻正好接上暂停那一刻。
    const resumed = resumeTime(paused, pausedAt + 500 * base.msPerPlanetHour);
    expect(isTimePaused(resumed)).toBe(false);
    expect(nowPlanetHours(resumed, pausedAt + 500 * base.msPerPlanetHour)).toBeCloseTo(before, 6);
    // 之后每过一个星球时，时钟就往前走一格。
    expect(nowPlanetHours(resumed, pausedAt + 501 * base.msPerPlanetHour)).toBeCloseTo(before + 1, 6);
    // 没暂停时 resume 是空操作。
    expect(resumeTime(resumed, pausedAt)).toBe(resumed);
  });

  it('蓄电池每一级都买得起：造价不超过上一级的上限（4.5.1）', () => {
    // 造价 > 上一级上限 = 「买不起因为装不下」：攒到顶也开不了工，存档卡死。
    for (const spec of BATTERY_LEVELS) {
      expect(spec.costKj).toBeLessThanOrEqual(batteryCapacityKj(spec.level - 1));
    }

    const system = createSystem({ seed: 20241125, starMass: 1, planetCount: 4, maxMoons: 2 });
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, 1_700_000_000_000);
    // lv0 满电正好 100,000：升 lv1 要 80,000，必须能开工。
    const ready: GameState = {
      ...base,
      energyKj: batteryCapacityKj(0),
      inventory: { ...base.inventory, silica: 10, fiber: 10 },
    };
    const job = beginBatteryUpgrade(ready, 1_700_000_000_000);
    expect(job.state.energyKj).toBe(batteryCapacityKj(0) - 80_000);
    expect(job.text).toMatch(/蓄电池/);

    // 电量低于造价时仍然要明确拒绝，而不是静默。
    expect(() => beginBatteryUpgrade({ ...ready, energyKj: 10_000 }, 1_700_000_000_000)).toThrow(/能量不够/);
  });

  it('电网见底时缺口只按小时补扣，不会被乘两次（4.6.2）', () => {
    const system = createSystem({ seed: 999331, starMass: 1, planetCount: 4, maxMoons: 2 });
    const t0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, t0);
    const home = base.homePlanetIndex;
    const upkeep = BUILD_SPECS.rectifier.upkeepKjPerHour + BUILD_SPECS.purifier.upkeepKjPerHour;
    const anchored: GameState = {
      ...base,
      energyKj: 100_000,
      grids: { [gridKeyFor(home)]: 0 },
      lastSettledHomeHours: nowPlanetHours(base, t0),
      structures: [
        { id: 'rect-1', kind: 'rectifier', siteKey: `p${home}@0.0,0.0`, planetIndex: home },
        { id: 'pur-1', kind: 'purifier', siteKey: `p${home}@0.0,0.0`, planetIndex: home },
      ] as StructureRecord[],
    };
    const hours = 10;
    const settled = settlePower(system, anchored, t0 + hours * base.msPerPlanetHour);
    // 电网是空的，缺口应恰好是「每小时维护费 × 小时数」；乘两次会变成 100 倍。
    expect(settled.energyKj).toBeCloseTo(100_000 - upkeep * hours, 0);
  });

  it('活性炭在背包里要显示中文名，不是 undefined（4.6.2）', () => {
    expect(resourceLabel('charcoal')).toBe('活性炭');
    expect(resourceLabel('dry_food')).toBe('干粮');
    expect(resourceLabel('biomass')).toBe('生物质');
    expect(resourceLabel('nope')).toBe('nope');
  });

  it('站点堆场可以存取：只列有东西的，取的时候要站在站点上（4.6.1）', () => {
    const system = createSystem({ seed: 271828, starMass: 1, planetCount: 4, maxMoons: 2 });
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, 1_700_000_000_000);
    const withStuff: GameState = { ...base, inventory: { ...base.inventory, biomass: 20 } };

    // 找一块陆地建站（着陆点可能正好在水面上）。
    let found: { state: GameState; text: string } | null = null;
    let atLat = 0;
    let atLon = 0;
    for (let lat = -60; lat <= 60 && !found; lat += 10) {
      for (let lon = -180; lon < 180 && !found; lon += 10) {
        try {
          found = foundSite(system, withStuff, lat, lon, 1_700_000_000_000);
          atLat = lat;
          atLon = lon;
        } catch {
          /* 水面或太陡，换一格 */
        }
      }
    }
    if (!found) throw new Error('这张地表找不到能建站的陆地');
    const key = found.state.sites[found.state.sites.length - 1]!.key;
    const standing: GameState = {
      ...found.state,
      location: found.state.location ? { ...found.state.location, latDeg: atLat, lonDeg: atLon } : null,
    };

    const put = depositTo(standing, `site:${key}`, 'biomass', 8);
    expect(put.state.siteStores[key]!.biomass).toBeCloseTo(8, 3);
    expect(put.state.inventory.biomass).toBeCloseTo(12, 3);

    const back = withdrawFrom(put.state, `site:${key}`, 'biomass', 3);
    expect(back.state.siteStores[key]!.biomass).toBeCloseTo(5, 3);
    expect(back.state.inventory.biomass).toBeCloseTo(15, 3);

    expect(() => withdrawFrom(put.state, `site:${key}`, 'biomass', 999)).toThrow(/堆场上没有那么多/);

    // 取空之后连键一起删掉，列表里就不会再出现这个空堆场。
    const empty = withdrawFrom(back.state, `site:${key}`, 'biomass', 5);
    expect(empty.state.siteStores[key]).toBeUndefined();

    // 站远了取不了（存也一样）。
    const away = {
      ...put.state,
      location: put.state.location ? { ...put.state.location, lonDeg: put.state.location.lonDeg + 120 } : null,
    };
    expect(() => withdrawFrom(away, `site:${key}`, 'biomass', 1)).toThrow(/走到站点上/);
  });

  it('买大件先扣背包，再扣本地电网；两边都不够才报错（4.6.0）', () => {
    const system = createSystem({ seed: 314159, starMass: 1, planetCount: 4, maxMoons: 2 });
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, 1_700_000_000_000);
    const home = base.homePlanetIndex;
    const key = gridKeyFor(home);
    const withGrid: GameState = { ...base, energyKj: 3_000, grids: { [key]: 100_000 } };

    // 背包先出手，剩下的才找电网。
    const paid = payEnergy(withGrid, home, 50_000, '测试');
    expect(paid.energyKj).toBe(0);
    expect(paid.grids[key]).toBeCloseTo(53_000, 3);

    // 背包够的时候电网一分不动。
    const batteryOnly = payEnergy({ ...withGrid, energyKj: 60_000 }, home, 50_000, '测试');
    expect(batteryOnly.energyKj).toBe(10_000);
    expect(batteryOnly.grids[key]).toBe(100_000);
    expect(energyAvailable(withGrid, home)).toBeCloseTo(103_000, 3);

    // 两边都不够：报错并说清各有多少。
    expect(() => payEnergy({ ...base, grids: {} }, home, 10_000_000, '奇观')).toThrow(/能量不够/);
    expect(() => payEnergy({ ...base, grids: { [key]: 1 } }, home, 10_000_000, '奇观')).toThrow(/电网/);

    // 设计约束：单件建筑的造价不超过 3,000,000 kJ（更贵的用维护费表达）。
    for (const spec of Object.values(WONDER_SPECS)) {
      expect(spec.costKj).toBeLessThanOrEqual(3_000_000);
    }
  });

  it('商店补给：活性炭与干粮按公斤卖、信用点结账、有日限额（4.5.0）', () => {
    const system = createSystem({ seed: 13579, starMass: 1, planetCount: 4, maxMoons: 2 });
    const T0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, T0);
    // 望远镜 lv1：每天 12:00–14:00 开门；取 13:00 这一刻，商人正在。
    const lv1 = { ...base.upgrades, telescope: 1 };
    const open = { ...base, upgrades: lv1, credits: 1_000 };
    const at = (h: number) => T0 + h * base.msPerPlanetHour;

    const charcoal = buyMerchandise(open, 'charcoal', at(13), 5);
    expect(charcoal.state.inventory.charcoal).toBeCloseTo(5, 3);
    expect(charcoal.state.credits).toBe(1_000 - 5 * CHARCOAL_PRICE_CREDITS);
    expect(charcoal.text).toMatch(/活性炭/);

    // 干粮同理，单独计价。
    const food = buyMerchandise(open, 'dry_food', at(13), 2);
    expect(food.state.inventory.dry_food).toBeCloseTo(2, 3);
    expect(food.state.credits).toBe(1_000 - 2 * DRY_FOOD_PRICE_CREDITS);

    // 日限额：再买 30 kg 只能买到 20 kg 封顶。
    const full = buyMerchandise(charcoal.state, 'charcoal', at(13), 30);
    expect(full.state.inventory.charcoal).toBeCloseTo(20, 3);
    expect(() => buyMerchandise(full.state, 'charcoal', at(13), 1)).toThrow(/买满/);

    // 不在营业时间、没有望远镜、信用点不够，都要明确拒绝。
    expect(() => buyMerchandise(open, 'charcoal', at(20), 1)).toThrow(/商人/);
    expect(() => buyMerchandise({ ...base, credits: 1_000 }, 'charcoal', at(13), 1)).toThrow(/望远镜/);
    expect(() => buyMerchandise({ ...open, credits: 10 }, 'dry_food', at(13), 1)).toThrow(/信用点不够/);
  });

  it('居所与着陆舱收干粮：1 kg 干粮顶 1.67 kg 新鲜，先吃新鲜货（4.7.0）', () => {
    const system = createSystem({ seed: 314159, starMass: 1, planetCount: 4, maxMoons: 2 });
    const t0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, t0);
    const home = base.homePlanetIndex;
    const siteKey = `p${home}@0.0,0.0`;

    const habitat: StructureRecord = { id: 'hab-1', kind: 'habitat', siteKey, planetIndex: home, awake: 2, builtHomeHours: 0 };
    // 容量：居所口粮 300 kg + 干粮 180 kg；着陆舱 40 kg + 干粮 24 kg（舱不走 storeCapacityKg）。
    expect(storeCapacityKg(habitat, 'dry_food')).toBe(180);
    expect(POD_CAPACITY.dry_food).toBe(24);

    const seeded: GameState = {
      ...base,
      energyKj: 900_000,
      structures: [habitat],
      // 只有干粮，没有新鲜作物：2 个人 10 小时要 0.5 kg 新鲜当量 → 0.3 kg 干粮。
      stores: { 'hab-1': { dry_food: 10, water_drink: 100, oxygen: 20 } },
      siteStores: { [siteKey]: {} },
      lastLifeHomeHours: nowPlanetHours(base, t0),
    };
    const after = advanceLife(system, seeded, t0 + 10 * base.msPerPlanetHour).state;
    expect(after.stores['hab-1']?.dry_food).toBeCloseTo(9.7, 2);
    // 没饿到回休眠舱。
    expect(after.structures.find((s) => s.id === 'hab-1')?.awake).toBe(2);
    // 面板/模型看到的总粮要把干粮折进去（10 kg 干粮 ≈ 16.67 kg 新鲜当量）。
    const shown = habitatStatus(seeded)[0]!;
    expect(shown.food).toBeCloseTo(10 * (1 / 0.6), 1);
    expect(shown.dryFood).toBe(10);

    // 新鲜货优先：舱里同时有 1 kg 新鲜和 10 kg 干粮时，先吃新鲜。
    const mixed: GameState = {
      ...seeded,
      stores: { 'hab-1': { biomass: 1, dry_food: 10, water_drink: 100, oxygen: 20 } },
    };
    const mixedAfter = advanceLife(system, mixed, t0 + 10 * base.msPerPlanetHour).state;
    // 10 小时正好吃 0.5 kg：全从新鲜里出，剩 0.5 kg，干粮不动。
    expect(mixedAfter.stores['hab-1']?.biomass).toBeCloseTo(0.5, 2);
    expect(mixedAfter.stores['hab-1']?.dry_food).toBeCloseTo(10, 2);
  });

  it('着陆舱警戒线是 48 母星时，氧气按升显示（4.7.2）', () => {
    const system = createSystem({ seed: 271828, starMass: 1, planetCount: 4, maxMoons: 2 });
    const t0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, t0);
    expect(POD_WARN_HOME_HOURS).toBe(48);
    // 1 kg 氧 ≈ 700 L；休眠的人每母星时 0.007 kg → 4.9 L。
    expect(oxygenLiters(1)).toBe(700);
    expect(oxygenLiters(24)).toBe(16_800);
    expect(oxygenLiters(0.007)).toBe(5);

    // 20 人睡着：粮 0.1 kg/h、水 0.4 L/h、氧 0.14 kg/h。给 5.5 kg 粮 ≈ 55 小时。
    const seeded: GameState = {
      ...base,
      stores: { ...base.stores, pod: { biomass: 5.5, water_drink: 100, oxygen: 100 } },
      lastLifeHomeHours: nowPlanetHours(base, t0),
    };
    expect(shipSupplyStatus(seeded).hoursLeft).toBeGreaterThanOrEqual(54);
    const res = advanceLife(system, seeded, t0 + 10 * base.msPerPlanetHour);
    // 10 小时后只剩 45 小时上下，跨过 48 的警戒线 → 推一条带「警戒线」的 lowstock。
    expect(res.state.stores.pod?.biomass).toBeCloseTo(4.5, 2);
    const hoursAfter = shipSupplyStatus(res.state).hoursLeft ?? 0;
    expect(hoursAfter).toBeLessThanOrEqual(48);
    expect(hoursAfter).toBeGreaterThanOrEqual(44);
    expect(shipSupplyStatus(res.state).limiting).toBe('food');

    // 氧气满 24 kg 够 171 小时；但把水削到 28 L 后，真正卡住的是水（70 小时）。
    const waterShort: GameState = {
      ...base,
      stores: { ...base.stores, pod: { biomass: 40, water_drink: 28, oxygen: 24 } },
    };
    const w = shipSupplyStatus(waterShort);
    expect(w.oxygen).toBe(24);
    expect(w.hoursLeft).toBe(70);
    expect(w.limiting).toBe('water');
    // 只留氧、其余充足时，限制项才是氧。
    const oxygenOnly: GameState = {
      ...base,
      stores: { ...base.stores, pod: { biomass: 40, water_drink: 160, oxygen: 24 } },
    };
    expect(shipSupplyStatus(oxygenOnly).hoursLeft).toBe(171);
    expect(shipSupplyStatus(oxygenOnly).limiting).toBe('oxygen');
    // 开局舱里的存量本身：氧 24 kg 够 171 小时。
    expect(shipSupplyStatus(base).hoursLeft).toBe(171);
    expect(shipSupplyStatus(base).limiting).toBe('oxygen');
    const warned = res.events.find((e) => e.type === 'genesis.lowstock' && /警戒线/.test(e.text));
    expect(warned).toBeTruthy();
    expect(warned?.text).toMatch(/48 母星时/);
    expect(warned?.text).toMatch(/L/);
  });

  it('倍速下等 N 母星时就走 N 小时，不会把作物时钟顶到未来（4.7.3）', () => {
    const system = createSystem({ seed: 8128, starMass: 1, planetCount: 4, maxMoons: 2 });
    const t0 = Date.UTC(2026, 4, 1);
    let state = startGame(system, { starName: '长庚', homeName: '栖原' }, t0);
    state = setSpeed(state, 200, t0);
    const before = nowPlanetHours(state, t0);
    const result = waitFor(system, state, t0, { hours: 10 });
    const after = nowPlanetHours(result.state, t0);
    // 时钟正好走 10 小时——4.7.3 之前这里会走 2000 小时。
    expect(after - before).toBeCloseTo(10, 5);
    // 作物锚点不能被推到未来，否则下一 tick 的 delta < 0、永远不长。
    expect(result.state.lastFloraHomeHours).toBeLessThanOrEqual(after + 1e-6);
    expect(result.state.lastSettledHomeHours).toBeLessThanOrEqual(after + 1e-6);
  });

  it('锚点在未来的旧档会被夹回现在（4.7.3）', () => {
    const system = createSystem({ seed: 9191, starMass: 1, planetCount: 4, maxMoons: 2 });
    const t0 = Date.UTC(2026, 4, 2);
    const state = startGame(system, { starName: '长庚', homeName: '栖原' }, t0);
    const nowHome = nowPlanetHours(state, t0);
    const broken: GameState = {
      ...state,
      lastFloraHomeHours: nowHome + 20_000,
      lastSettledHomeHours: nowHome + 20_000,
    };
    const fixed = clampTimeAnchors(broken, nowHome);
    expect(fixed.clamped).toContain('lastFloraHomeHours');
    expect(fixed.state.lastFloraHomeHours).toBe(nowHome);
    expect(fixed.state.lastSettledHomeHours).toBe(nowHome);
    // 正常锚点不动。
    expect(clampTimeAnchors(state, nowHome).clamped).toEqual([]);
  });

  it('协议不把着陆舱的应急存货算成成绩，干粮按新鲜当量算（4.8.0）', () => {
    const system = createSystem({ seed: 24680, starMass: 1, planetCount: 4, maxMoons: 2 });
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, 1_700_000_000_000);
    const home = base.homePlanetIndex;
    const siteKey = `p${home}@0.0,0.0`;
    const task = (state: GameState, id: string) => protocolStatus(state).find((t) => t.id === id)!;
    // 开局舱里就有 160 L 水，但那是应急存货，不算「另备的」。
    expect(task(base, 'water').done).toBe(false);
    const warehouse: StructureRecord = { id: 'wh-1', kind: 'warehouse', siteKey, planetIndex: home, builtHomeHours: 0 };
    const stored: GameState = {
      ...base,
      structures: [warehouse],
      stores: { ...base.stores, 'wh-1': { water_drink: 120 } },
    };
    expect(task(stored, 'water').done).toBe(true);
    // 120 kg 干粮 ÷ 0.6 = 200 kg 新鲜当量。
    const dried: GameState = {
      ...base,
      structures: [warehouse],
      stores: { ...base.stores, 'wh-1': { dry_food: 120 } },
    };
    expect(task(dried, 'food').done).toBe(true);
    expect(task(dried, 'food').progress).toBeCloseTo(1, 3);
  });

  it('居所温度按它自己那颗行星算，不会串到下一颗（4.16.3）', () => {
    const system = createSystem({ seed: 606060, starMass: 1, planetCount: 4, maxMoons: 2 });
    const T0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, T0);
    // 挑一颗有地表的行星，且不是索引 1：planetIndex 是 1 起算，之前少减了 1，会读到下一颗的气候
    // （下一颗常常是气态巨星，于是居所按 18℃ 兜底、温室直接没有室内温度）。
    let planetIndex = 0;
    for (let k = 2; k <= system.planets.length; k += 1) {
      if (system.planets[k - 1]!.surface.kind === 'terrestrial') {
        planetIndex = k;
        break;
      }
    }
    expect(planetIndex).toBeGreaterThan(1);
    const { i, j } = cellIndexFor(0, 0);
    const site = {
      key: `p${planetIndex}@0.0,0.0`,
      planetIndex,
      latDeg: 0,
      lonDeg: 0,
      cellI: i,
      cellJ: j,
      kind: 'land',
      foundedHomeHours: 0,
      nutrients: { n: 0.5, p: 0.5, k: 0.5, trace: 0.5 },
    } as unknown as Site;
    const habitat = { id: 'h-1', kind: 'habitat', siteKey: site.key, planetIndex, builtHomeHours: 0 } as StructureRecord;
    const state: GameState = { ...base, sites: [site], structures: [habitat], energyKj: 0, grids: {} };
    const planet = system.planets[planetIndex - 1]!;
    const expected = climateAt(
      planet.surface as never,
      0,
      0,
      nowPlanetHours(state, T0),
      state.calendar.planetDaysPerYear * 24,
      planet.obliquityDeg,
    ).tempC;
    // 没通电的居所 = 室外温度；错位时会读到 planets[2]（第三颗）的气候。
    expect(habitatInteriorC(system, state, habitat, T0)).toBeCloseTo(expected, 1);
    expect(structureInteriorC(system, state, habitat, T0)).toBeCloseTo(expected, 1);
  });

  it('协议要求三座站点各种 25 株/群，而不是两座各 100 株（4.16.3）', () => {
    const system = createSystem({ seed: 515151, starMass: 1, planetCount: 4, maxMoons: 2 });
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, 1_700_000_000_000);
    const siteAt = (n: number) => ({
      key: `p1@0.0,${n}.0`,
      planetIndex: 1,
      latDeg: 0,
      lonDeg: n,
      cellI: 0,
      cellJ: n,
      kind: 'land',
      foundedHomeHours: 0,
      nutrients: { n: 0.5, p: 0.5, k: 0.5, trace: 0.5 },
    }) as unknown as Site;
    const plant = (id: string) => ({ id }) as never;
    const sites: Site[] = [siteAt(0), siteAt(1), siteAt(2)];
    const plants = {
      [sites[0].key]: Array.from({ length: 25 }, (_, k) => plant(`a${k}`)),
      [sites[1].key]: Array.from({ length: 25 }, (_, k) => plant(`b${k}`)),
      [sites[2].key]: Array.from({ length: 24 }, (_, k) => plant(`c${k}`)),
    };
    const state = { ...base, sites, plants } as GameState;
    const task = protocolStatus(state).find((t) => t.id === 'sites')!;
    expect(task.done).toBe(false);
    expect(task.progress).toBeCloseTo(2 / 3, 3);
    const three: GameState = { ...state, plants: { ...plants, [sites[2].key]: Array.from({ length: 25 }, (_, k) => plant(`c${k}`)) } };
    expect(protocolStatus(three).find((t) => t.id === 'sites')!.done).toBe(true);
  });

  it('熟了的作物每隔 6 母星时再提醒一遍，不是只报一次（4.16.4）', () => {
    const system = createSystem({ seed: 909090, starMass: 1, planetCount: 4, maxMoons: 2 });
    const T0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, T0);
    let founded: GameState | null = null;
    for (let lat = -60; lat <= 60 && !founded; lat += 10) {
      for (let lon = -180; lon < 180 && !founded; lon += 10) {
        try {
          founded = foundSite(system, base, lat, lon, T0).state;
        } catch {
          /* 水面或太陡，换一格 */
        }
      }
    }
    if (!founded) throw new Error('这张地表找不到能建站的陆地');
    const site = founded.sites[0]!;
    const planet = system.planets[site.planetIndex - 1]!;
    const tempC = climateAt(
      planet.surface as never,
      site.latDeg,
      site.lonDeg,
      nowPlanetHours(founded, T0),
      founded.calendar.planetDaysPerYear * 24,
      planet.obliquityDeg,
    ).tempC;
    // 挑一种温度合适的单株作物，免得它在提醒之前先应激枯掉。
    const species = SPECIES_IDS.find((id) => {
      const spec = SPECIES[id];
      return spec.model === 'individual' && tempC >= spec.tempMinC && tempC <= spec.tempMaxC;
    });
    expect(species).toBeTruthy();
    const genes = { tempOptC: SPECIES[species!].tempOptC, waterNeed: 0.05, growthRate: 1, yield: 1, climateTolerance: 0 };
    const ripe: PlantRecord = { ...newPlant('ripe-1', species!, genes, 0), stage: 'ripe', progress: 1, health: 100 };
    let state: GameState = {
      ...founded,
      plants: { [site.key]: [ripe] },
      lastFloraHomeHours: nowPlanetHours(founded, T0),
      lastRipeRemindHomeHours: undefined,
    };
    const ripeEvents = (events: Array<{ type: string; text: string }>) => events.filter((e) => e.type === 'genesis.ripe');
    // 第一小时：只落锚点，不再报（成熟那一刻已经有过一次性事件）。
    let step = advanceFlora(system, state, T0 + state.msPerPlanetHour);
    expect(ripeEvents(step.events)).toHaveLength(0);
    state = step.state;
    expect(state.lastRipeRemindHomeHours).toBeGreaterThan(0);
    // 两小时后还不够 6 小时，不重复。
    step = advanceFlora(system, state, T0 + state.msPerPlanetHour * 3);
    expect(ripeEvents(step.events)).toHaveLength(0);
    // 再等 6 小时：提醒一次，并且带上站点与株数。
    step = advanceFlora(system, step.state, T0 + state.msPerPlanetHour * 9);
    const reminded = ripeEvents(step.events);
    expect(reminded).toHaveLength(1);
    expect(reminded[0]!.text).toContain('熟了没收');
    expect(reminded[0]!.text).toContain(site.key);
    expect(reminded[0]!.text).toContain('×1');
  });

  it('仓库有湿区额度，堆场不收水氧，旧档里的液体搬进仓库（4.8.0）', () => {
    const system = createSystem({ seed: 13579, starMass: 1, planetCount: 4, maxMoons: 2 });
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, 1_700_000_000_000);
    // 着陆点可能在水面上，找一块陆地建站。
    let founded: GameState | null = null;
    for (let lat = -60; lat <= 60 && !founded; lat += 10) {
      for (let lon = -180; lon < 180 && !founded; lon += 10) {
        try {
          founded = foundSite(system, base, lat, lon, 1_700_000_000_000).state;
        } catch {
          /* 水面或太陡，换一格 */
        }
      }
    }
    if (!founded) throw new Error('这张地表找不到能建站的陆地');
    const site = founded.sites[founded.sites.length - 1]!;
    const siteKey = site.key;
    const home = site.planetIndex;
    const warehouse: StructureRecord = { id: 'wh-1', kind: 'warehouse', siteKey, planetIndex: home, builtHomeHours: 0 };
    expect(storeCapacityKg(warehouse, 'water')).toBe(WAREHOUSE_FLUID_CAP.water);
    expect(storeCapacityKg(warehouse, 'oxygen')).toBe(WAREHOUSE_FLUID_CAP.oxygen);
    expect(storeCapacityKg(warehouse, 'biomass')).toBe(1_000);
    const state: GameState = {
      ...founded,
      location: founded.location ? { ...founded.location, latDeg: site.latDeg, lonDeg: site.lonDeg } : null,
      structures: [warehouse],
      stores: {},
      siteStores: { [siteKey]: { water: 12, oxygen: 4, biomass: 30 } },
    };
    expect(() => depositTo(state, `site:${siteKey}`, 'water', 1)).toThrow(/不能倒在堆场/);
    const migrated = migrateYardFluids(state);
    expect(migrated.state.siteStores[siteKey]?.water).toBeUndefined();
    expect(migrated.state.siteStores[siteKey]?.oxygen).toBeUndefined();
    expect(migrated.state.stores['wh-1']?.water).toBeCloseTo(12, 3);
    expect(migrated.movedKg).toBeCloseTo(16, 3);
    // 没有仓库就清掉，不进别的容器。
    const nowhere = migrateYardFluids({ ...state, structures: [] });
    expect(nowhere.state.siteStores[siteKey]?.water).toBeUndefined();
    expect(nowhere.droppedKg).toBeCloseTo(16, 3);
  });

  it('动力泵：进口只能接容器或产水设备，出口能接净化器（4.8.0）', () => {
    const system = createSystem({ seed: 97531, starMass: 1, planetCount: 4, maxMoons: 2 });
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, 1_700_000_000_000);
    const home = base.homePlanetIndex;
    const siteKey = `p${home}@0.0,0.0`;
    const pump: StructureRecord = { id: 'tp-1', kind: 'transfer_pump', siteKey, planetIndex: home, builtHomeHours: 0 };
    const warehouse: StructureRecord = { id: 'wh-1', kind: 'warehouse', siteKey, planetIndex: home, builtHomeHours: 0 };
    const terminal: StructureRecord = { id: 't-1', kind: 'terminal', siteKey, planetIndex: home, builtHomeHours: 0 };
    const purifier: StructureRecord = { id: 'pur-1', kind: 'purifier', siteKey, planetIndex: home, builtHomeHours: 0 };
    const state: GameState = { ...base, structures: [pump, warehouse, terminal, purifier] };
    expect(() => assertPipeWiring(system, state, pump, 'wh-1', 'in')).not.toThrow();
    expect(() => assertPipeWiring(system, state, pump, 't-1', 'in')).toThrow(/进口只能接仓库/);
    expect(() => assertPipeWiring(system, state, pump, 'pur-1', 'out')).not.toThrow();
    expect(() => assertPipeWiring(system, state, warehouse, 'pur-1', 'out')).toThrow();
  });

  it('动力泵把水从一座仓库搬到另一座（4.8.0）', () => {
    const system = createSystem({ seed: 86420, starMass: 1, planetCount: 4, maxMoons: 2 });
    const t0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, t0);
    const home = base.homePlanetIndex;
    const siteKey = `p${home}@0.0,0.0`;
    const pump: StructureRecord = { id: 'tp-1', kind: 'transfer_pump', siteKey, planetIndex: home, pipesIn: 'wh-1', pipesOut: 'wh-2', builtHomeHours: 0 };
    const from: StructureRecord = { id: 'wh-1', kind: 'warehouse', siteKey, planetIndex: home, builtHomeHours: 0 };
    const to: StructureRecord = { id: 'wh-2', kind: 'warehouse', siteKey, planetIndex: home, builtHomeHours: 0 };
    const state: GameState = {
      ...base,
      energyKj: 100_000,
      structures: [pump, from, to],
      stores: { 'wh-1': { water: 100 }, 'wh-2': {} },
      lastLifeHomeHours: nowPlanetHours(base, t0),
    };
    const res = advanceLife(system, state, t0 + 2 * base.msPerPlanetHour);
    expect(res.state.stores['wh-2']?.water).toBeCloseTo(Math.min(100, TRANSFER_PUMP_KG_PER_HOUR * 2), 3);
  });

  it('商店开张倒计时不会变成负数，跨几天也对得上（4.8.1）', () => {
    // 望远镜 lv1 的窗口从 12:00 开始。
    expect(hoursUntilShopOpen(3.4, 1)).toBeCloseTo(8.6, 1);
    expect(hoursUntilShopOpen(3.4 + 24, 1)).toBeCloseTo(8.6, 1);
    expect(hoursUntilShopOpen(3.4 + 24 * 286, 1)).toBeCloseTo(8.6, 1);
    expect(hoursUntilShopOpen(13, 1)).toBeCloseTo(23, 1);
    expect(hoursUntilShopOpen(12, 1)).toBe(0);
    // 没有望远镜就没有商店，倒计时没有意义，按 0 处理。
    expect(hoursUntilShopOpen(3.4, 0)).toBe(0);
  });

  it('净化器不收活性炭时会说清该放哪（4.8.1）', () => {
    const system = createSystem({ seed: 24680, starMass: 1, planetCount: 4, maxMoons: 2 });
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, 1_700_000_000_000);
    const home = base.homePlanetIndex;
    const siteKey = `p${home}@0.0,0.0`;
    const purifier: StructureRecord = { id: 'pur-1', kind: 'purifier', siteKey, planetIndex: home, builtHomeHours: 0 };
    const state: GameState = { ...base, structures: [purifier], inventory: { charcoal: 5 } };
    expect(() => depositTo(state, 'pur-1', 'charcoal', 1)).toThrow(/净化器不存料/);
  });

  it('帆有维护费、风到处都有、电网按负载算并漏电（4.10.0）', () => {
    const system = createSystem({ seed: 2718281, starMass: 1, planetCount: 4, maxMoons: 2 });
    const t0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, t0);
    const home = base.homePlanetIndex;
    const siteKey = `p${home}@0.0,0.0`;

    // 帆：更贵、白天 4,000、维护 300；风机限 10 座；电网按负载 ×10、漏 0.1%。
    expect(SAIL_COST_KJ).toBe(18_000);
    expect(SAIL_KJ_PER_HOME_HOUR).toBe(4_000);
    expect(SAIL_UPKEEP_KJ_PER_HOUR).toBe(300);
    expect(WIND_MAX_PER_PLANET).toBe(10);
    expect(GRID_CAP_PER_LOAD).toBe(10);
    expect(GRID_LEAK_PER_HOME_HOUR).toBe(0.001);

    // 电网容量：空负载保底 500,000（4.13.2 起，防大停电）；负载 ×10 超过保底才按负载算。
    const empty: GameState = { ...base, structures: [] };
    expect(GRID_CAP_MIN_KJ).toBe(500_000);
    expect(gridCapacityFor(system, empty, home)).toBe(500_000);
    const miners = (n: number): StructureRecord[] =>
      Array.from({ length: n }, (_, i) => ({ id: `m${i}`, kind: 'miner', siteKey, planetIndex: home, builtHomeHours: 0 }) as StructureRecord);
    expect(gridCapacityFor(system, { ...empty, structures: miners(10) }, home)).toBe(500_000);
    // 每台采矿机 800 kJ/时 → 100 台 80,000 → 800,000，超过保底。
    expect(gridCapacityFor(system, { ...empty, structures: miners(100) }, home)).toBe(800_000);
    // 上限仍是 2,000,000。
    expect(gridCapacityFor(system, { ...empty, structures: miners(400) }, home)).toBe(2_000_000);

    // 电网漏电：100,000 存一小时，扣 0.1%（100）与电塔维护 200。
    const tower: StructureRecord = { id: 'rect-1', kind: 'rectifier', siteKey, planetIndex: home, builtHomeHours: 0 };
    const stored: GameState = {
      ...base,
      energyKj: 0,
      grids: { [gridKeyFor(home)]: 100_000 },
      structures: [tower],
      lastSettledHomeHours: nowPlanetHours(base, t0),
    };
    const leaked = settlePower(system, stored, t0 + base.msPerPlanetHour);
    expect(leaked.grids[gridKeyFor(home)]!).toBeCloseTo(100_000 - 200 - 100, 0);

    // 风：脚下的陆地至少能发一点电（4.10.0 之前非风暴带非高山是 0）。
    // 着陆点可能在水面上，先找一块能建站的陆地。
    let founded: GameState | null = null;
    for (let lat = -60; lat <= 60 && !founded; lat += 10) {
      for (let lon = -180; lon < 180 && !founded; lon += 10) {
        try {
          founded = foundSite(system, base, lat, lon, t0).state;
        } catch {
          /* 水面或太陡，换一格 */
        }
      }
    }
    if (!founded) throw new Error('这张地表找不到能建站的陆地');
    const homeSite = founded.sites[0]!;
    const wind: StructureRecord = { id: 'wind-1', kind: 'wind', siteKey: homeSite.key, planetIndex: homeSite.planetIndex, builtHomeHours: 0 };
    expect(windRateKjPerHour(system, { ...founded, structures: [wind] }, wind)).toBeGreaterThan(0);
  });

  it('化学反应室：四个仓各自计容，水+生物质自动做成乙烯（4.13.0）', () => {
    const system = createSystem({ seed: 606060, starMass: 1, planetCount: 4, maxMoons: 2 });
    const T0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, T0);
    const room: StructureRecord = {
      id: 'chem-1',
      kind: 'chemical_room',
      siteKey: 'p1@0,0',
      planetIndex: 1,
      builtHomeHours: 0,
    };
    const wetKey = chemicalBayKey('chem-1', 'wetIn');
    const dryKey = chemicalBayKey('chem-1', 'dryIn');
    const wetOut = chemicalBayKey('chem-1', 'wetOut');
    const dryOut = chemicalBayKey('chem-1', 'dryOut');
    expect(parseChemicalBayKey(wetKey)).toEqual({ roomId: 'chem-1', bay: 'wetIn' });
    expect(parseChemicalBayKey('chem-1:nope')).toBeNull();
    expect(parseChemicalBayKey('chem-1')).toBeNull();

    const state: GameState = {
      ...base,
      energyKj: 100_000,
      structures: [room],
      stores: { [wetKey]: { water: 8 }, [dryKey]: { biomass: 6 } },
      lastChemicalHomeHours: nowPlanetHours(base, T0),
    };
    // 干进仓不收液体：分类错了要当场拒绝。
    expect(() => depositTo({ ...state, inventory: { water: 1 } }, dryKey, 'water', 1)).toThrow(/不能放进干进仓/);

    const res = advanceChemicalRooms(system, state, T0 + 4 * base.msPerPlanetHour);
    expect(res.state.stores[wetOut]?.ethylene_gas).toBeCloseTo(2, 3);
    expect(res.state.stores[dryOut]?.substrate).toBeCloseTo(2, 3);
    expect(res.state.stores[wetKey]?.water).toBeUndefined();
    expect(res.state.stores[dryKey]?.biomass).toBeUndefined();
    expect(res.state.energyKj).toBeCloseTo(98_000, 0);
    // 四仓各 80 kg：仓满时不再往里塞。
    expect(CHEMICAL_BAY_KG).toBe(80);
    expect(CHEMICAL_RECIPES.map((r) => r.id)).toEqual(['ethylene', 'hdpe', 'electrolysis', 'ammonia']);

    // 聚合：液态乙烯 + 底物（干出仓里的底物能被直接取用）。
    const polyState: GameState = {
      ...state,
      stores: { [wetKey]: { ethylene_liquid: 4 }, [dryKey]: {}, [dryOut]: { substrate: 1 } },
      lastChemicalHomeHours: nowPlanetHours(base, T0),
    };
    const poly = advanceChemicalRooms(system, polyState, T0 + 4 * base.msPerPlanetHour);
    expect(poly.state.stores[dryOut]?.hdpe).toBeCloseTo(3, 3);
    expect(poly.state.stores[dryOut]?.chemical_waste).toBeCloseTo(0.5, 3);
  });

  it('合成氨链：电解水 9 kg 水 → 1 kg 氢 + 8 kg 氧，合成氨 1+5 → 6（4.15.0）', () => {
    const system = createSystem({ seed: 515151, starMass: 1, planetCount: 4, maxMoons: 2 });
    const T0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, T0);
    const room: StructureRecord = {
      id: 'chem-1',
      kind: 'chemical_room',
      siteKey: 'p1@0,0',
      planetIndex: 1,
      builtHomeHours: 0,
    };
    const wetKey = chemicalBayKey('chem-1', 'wetIn');
    const wetOut = chemicalBayKey('chem-1', 'wetOut');
    const electrolysis: GameState = {
      ...base,
      energyKj: 100_000,
      structures: [room],
      stores: { [wetKey]: { water: 9 } },
      lastChemicalHomeHours: nowPlanetHours(base, T0),
    };
    const got = advanceChemicalRooms(system, electrolysis, T0 + 2 * base.msPerPlanetHour);
    expect(got.state.stores[wetOut]?.hydrogen_gas).toBeCloseTo(1, 3);
    expect(got.state.stores[wetOut]?.oxygen).toBeCloseTo(8, 3);
    // 用户定案：电解一批 9 kg 水要 60,000 kJ。
    expect(got.state.energyKj).toBeCloseTo(40_000, 0);

    const synthState: GameState = {
      ...base,
      energyKj: 100_000,
      structures: [room],
      stores: { [wetKey]: { hydrogen_gas: 1, nitrogen_gas: 5 } },
      lastChemicalHomeHours: nowPlanetHours(base, T0),
    };
    const synth = advanceChemicalRooms(system, synthState, T0 + 4 * base.msPerPlanetHour);
    expect(synth.state.stores[wetOut]?.ammonia_gas).toBeCloseTo(6, 3);
    expect(synth.state.energyKj).toBeCloseTo(96_000, 0);
    expect(CHEMICAL_RECIPES.map((r) => r.id)).toEqual(['ethylene', 'hdpe', 'electrolysis', 'ammonia']);
  });

  it('氮/氢接进既有体系：抽氮 2 kg/时、氢能烧、一罐液氨 2 kg（4.15.0）', () => {
    expect(EXTRACT_GAS_SPECS.nitrogen).toEqual({
      name: '氮',
      resource: 'nitrogen_gas',
      perHour: 2,
      min: 0.5,
    });
    expect(FIRE_FUEL_KJ.hydrogen_gas).toBe(30_000);
    // 氢给满 60,000 就成零损耗电池了：燃烧值刻意只有电解成本的一半。
    expect(FIRE_FUEL_KJ.hydrogen_gas).toBeLessThan(60_000);
    expect(CANNED_AMMONIA_PER_CAN_KG).toBe(2);
    const warehouse = { id: 'wh-1', kind: 'warehouse', siteKey: 'p1@0,0', planetIndex: 1 } as unknown as StructureRecord;
    expect(storeCapacityKg(warehouse, 'nitrogen_gas')).toBe(60);
    expect(storeCapacityKg(warehouse, 'hydrogen_gas')).toBe(60);
  });

  it('封装器一罐液氨要 2 kg：4 kg 液氨只能装 2 罐（4.15.0）', () => {
    const system = createSystem({ seed: 616161, starMass: 1, planetCount: 4, maxMoons: 2 });
    const T0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, T0);
    const sealer = {
      id: 'sealer-1',
      kind: 'sealer',
      siteKey: 'p0@0,0',
      planetIndex: 0,
      builtHomeHours: 0,
    } as unknown as StructureRecord;
    const state: GameState = {
      ...base,
      energyKj: 100_000,
      structures: [sealer],
      stores: { 'sealer-1': { ammonia_liquid: 4 } },
      inventory: { ...base.inventory, cylinder: 2 },
      lastLifeHomeHours: nowPlanetHours(base, T0),
    };
    const res = advanceLife(system, state, T0 + base.msPerPlanetHour);
    expect(res.state.stores['sealer-1']?.canned_ammonia).toBe(2);
    expect(res.state.stores['sealer-1']?.ammonia_liquid).toBeUndefined();
    expect(res.state.inventory.cylinder ?? 0).toBe(0);
  });

  it('火电也能烧湿燃料：乙烯从自己的湿仓烧，每小时最多 4 kg（4.13.0）', () => {
    const system = createSystem({ seed: 778811, starMass: 1, planetCount: 4, maxMoons: 2 });
    const T0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, T0);
    const fire: StructureRecord = {
      id: 'fire-1',
      kind: 'fire',
      siteKey: 'p1@0,0',
      planetIndex: 1,
      builtHomeHours: 0,
    };
    expect(storeCapacityKg(fire, 'ethylene_gas')).toBe(60);
    expect(storeCapacityKg(fire, 'ammonia_liquid')).toBe(60);
    expect(storeCapacityKg(fire, 'biomass')).toBe(0);
    const state: GameState = {
      ...base,
      energyKj: 1_000,
      structures: [fire],
      stores: { 'fire-1': { ethylene_gas: 20 } },
      sites: [{
        key: 'p1@0,0', planetIndex: 1, latDeg: 0, lonDeg: 0,
        cellI: 18, cellJ: 36, kind: 'land', foundedHomeHours: 0,
        nutrients: { n: 0, p: 0, k: 0, trace: 0 },
      }],
      lastIndustryHomeHours: nowPlanetHours(base, T0),
    };
    const res = advanceIndustry(system, state, T0 + base.msPerPlanetHour);
    // 湿燃料每小时最多 4 kg，热值 46,000 kJ/kg。
    expect(res.state.stores['fire-1']?.ethylene_gas).toBeCloseTo(16, 3);
    expect(res.state.energyKj).toBeCloseTo(185_000, 0);
  });

  it('风机发的电先进电网；采矿机按自己的锚点结算，不再被 settlePower 吃掉时长（4.13.2）', () => {
    const NOW = 1_700_000_000_000;
    const system = createSystem({ seed: 313131, starMass: 1, planetCount: 4, maxMoons: 2 });
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, NOW);
    let founded: { state: GameState; siteKey: string } | undefined;
    for (const lat of [60, -60, 20, -20, 0]) {
      for (const lon of [0, 40, -40, 90]) {
        try {
          const out = foundSite(system, base, lat, lon, NOW);
          founded = { state: out.state, siteKey: out.state.sites[out.state.sites.length - 1]!.key };
          break;
        } catch {
          // 海面/冰盖，换一格。
        }
      }
      if (founded) break;
    }
    expect(founded).toBeDefined();
    const { state: foundedState, siteKey } = founded!;
    const home = base.homePlanetIndex;
    const tower: StructureRecord = { id: 'tower-1', kind: 'rectifier', siteKey, planetIndex: home, builtHomeHours: 0 };
    const wind: StructureRecord = { id: 'wind-1', kind: 'wind', siteKey, planetIndex: home, builtHomeHours: 0 };
    const anchored = (structures: StructureRecord[]): GameState => ({
      ...foundedState,
      energyKj: 10_000,
      structures,
      lastIndustryHomeHours: nowPlanetHours(foundedState, NOW),
      lastSettledHomeHours: nowPlanetHours(foundedState, NOW),
      lastMinerHomeHours: nowPlanetHours(foundedState, NOW),
    });
    // 有电塔：风进电网，电池不动。
    const withGrid = advanceIndustry(system, anchored([tower, wind]), NOW + foundedState.msPerPlanetHour);
    expect(withGrid.state.grids[gridKeyFor(home)] ?? 0).toBeGreaterThan(0);
    expect(withGrid.state.energyKj).toBeCloseTo(10_000, 0);
    // 没有电塔：风进电池。
    const noGrid = advanceIndustry(system, anchored([wind]), NOW + foundedState.msPerPlanetHour);
    expect(noGrid.state.energyKj).toBeGreaterThan(10_000);

    // 采矿：加一台海拔够高的采矿机，走完整 tick 两小时后钨会涨（4.13.2 之前恒为 0 小时）。
    const mining: GameState = {
      ...anchored([]),
      structures: [{ id: 'miner-1', kind: 'miner', siteKey, planetIndex: home, builtHomeHours: 0 }],
      lastSettledHomeHours: nowPlanetHours(foundedState, NOW),
      lastMinerHomeHours: nowPlanetHours(foundedState, NOW),
    };
    const before = mining.tungsten;
    const after = tick(system, mining, NOW + 2 * foundedState.msPerPlanetHour);
    expect(after.state.tungsten).toBeGreaterThan(before);
    expect(after.state.lastMinerHomeHours).toBeGreaterThan(nowPlanetHours(foundedState, NOW));
  });

  it('旧档没有采矿锚点时，第一次 tick 先落锚，第二次才采矿（4.14.1）', () => {
    const NOW = 1_700_000_000_000;
    const system = createSystem({ seed: 313131, starMass: 1, planetCount: 4, maxMoons: 2 });
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, NOW);
    const founded = (() => {
      for (const lat of [60, -60, 20, -20, 0]) {
        for (const lon of [0, 40, -40, 90]) {
          try {
            return foundSite(system, base, lat, lon, NOW);
          } catch {
            // 海面/冰盖，换一格。
          }
        }
      }
      throw new Error('找不到能建站的地方');
    })();
    const siteKey = founded.state.sites[founded.state.sites.length - 1]!.key;
    const home = base.homePlanetIndex;
    const mining: GameState = {
      ...founded.state,
      energyKj: 200_000,
      structures: [{ id: 'miner-1', kind: 'miner', siteKey, planetIndex: home, builtHomeHours: 0 }],
      lastSettledHomeHours: nowPlanetHours(founded.state, NOW),
    };
    delete (mining as { lastMinerHomeHours?: number }).lastMinerHomeHours;
    const first = tick(system, mining, NOW + 1 * founded.state.msPerPlanetHour);
    expect(first.state.lastMinerHomeHours).toBeGreaterThan(0);
    expect(first.state.tungsten).toBe(mining.tungsten);
    const second = tick(system, first.state, NOW + 3 * founded.state.msPerPlanetHour);
    expect(second.state.tungsten).toBeGreaterThan(mining.tungsten);
  });

  it('站点可以起名、记备忘，备忘最多 20 条（4.14.0）', () => {
    const site = {
      key: 'p1@10.0,20.0',
      planetIndex: 0,
      latDeg: 10,
      lonDeg: 20,
      cellI: 1,
      cellJ: 2,
      kind: 'land',
      foundedHomeHours: 0,
      nutrients: { n: 0.5, p: 0.5, k: 0.5, trace: 0.5 },
    } as unknown as Site;
    const base = { sites: [site] } as unknown as GameState;

    const named = renameSite(base, site.key, '北坡试验田');
    expect(named.name).toBe('北坡试验田');
    expect(named.state.sites[0].name).toBe('北坡试验田');
    expect(named.state.sites[0].key).toBe(site.key);
    expect(() => renameSite(base, site.key, 'x'.repeat(25))).toThrow(/24/);
    expect(() => renameSite(base, 'p9@0.0,0.0', '哪')).toThrow(/没有这个站点/);
    // 传空串 = 清掉名字
    expect(renameSite(named.state, site.key, '').state.sites[0].name).toBeUndefined();

    let state = base;
    for (let i = 0; i < SITE_NOTE_LIMIT + 3; i += 1) {
      state = noteSite(state, site.key, '第 ' + i + ' 条', '0栖原年-1日-0时').state;
    }
    const notes = state.sites[0].notes ?? [];
    expect(notes).toHaveLength(SITE_NOTE_LIMIT);
    expect(notes[notes.length - 1].text).toBe('第 ' + (SITE_NOTE_LIMIT + 2) + ' 条');
    expect(() => noteSite(base, site.key, '   ', 't')).toThrow(/不能是空的/);
    expect(() => noteSite(base, site.key, 'x'.repeat(201), 't')).toThrow(/200/);
    // 移动途中不许记
    expect(() => noteSite({ ...base, transit: { kind: 'surface' } } as unknown as GameState, site.key, '记一笔', 't')).toThrow(/移动途中/);
    // 清空
    expect(clearSiteNotes(state, site.key).sites[0].notes).toBeUndefined();
  });

  it('工作笔记：记一条、按上限挤掉旧的、最近的排在前面（4.16.0）', () => {
    const base = { notebook: [] } as unknown as GameState;
    let state = addNotebookEntry(base, '夜里维护费会把电池抽干，天亮前留 2 万 kJ', '0栖原年-1日-22时').state;
    state = addNotebookEntry(state, '苔原站先种地衣：速生草在 0℃ 以下会应激', '0栖原年-2日-3时').state;
    expect(state.notebook ?? []).toHaveLength(2);
    const text = notebookText(state);
    expect(text).toMatch(/工作笔记（2\//);
    // 最近的在前
    expect(text.indexOf('苔原站')).toBeLessThan(text.indexOf('夜里维护费'));

    for (let i = 0; i < NOTEBOOK_LIMIT + 5; i += 1) {
      state = addNotebookEntry(state, '第 ' + i + ' 条', 't').state;
    }
    const book = state.notebook ?? [];
    expect(book).toHaveLength(NOTEBOOK_LIMIT);
    expect(book[book.length - 1].text).toBe('第 ' + (NOTEBOOK_LIMIT + 4) + ' 条');

    expect(() => addNotebookEntry(base, '   ', 't')).toThrow(/不能是空的/);
    expect(() => addNotebookEntry(base, 'x'.repeat(NOTEBOOK_TEXT_LIMIT + 1), 't')).toThrow(/300/);
    expect(clearNotebook(state).notebook).toBeUndefined();
    expect(notebookText(base)).toMatch(/还是空的/);
  });

  it('野生动物会补回最低保有量：间隔随机、地点随机，到量就停（4.16.5）', () => {
    const system = createSystem(SPEC);
    const NOW = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, NOW);
    const planet = system.planets.find((p) => p.kind === 'rocky' && p.surface.kind === 'terrestrial');
    expect(planet).toBeTruthy();
    const planetIndex = system.planets.indexOf(planet!) + 1;
    const empty = {
      ...base,
      animals: [],
      homePlanetIndex: planetIndex,
      location: { planetIndex },
      lastAnimalSpawnHomeHours: 0,
    };
    // 还没到间隔（最少 12 母星时）：不补。
    expect(respawnAnimals(system, empty, 10).spawned).toBe(0);
    // 过了间隔：一次补几只，记下补货时刻。
    const first = respawnAnimals(system, empty, 100);
    expect(first.spawned).toBeGreaterThan(0);
    expect(first.spawned).toBeLessThanOrEqual(3);
    expect(first.animals).toHaveLength(first.spawned);
    expect(first.spawnHomeHours).toBe(100);
    for (const animal of first.animals) {
      expect(animal.planetIndex).toBe(planetIndex);
      expect(animal.ageHomeHours).toBe(0);
    }
    // 同一时刻再算：已经补过，不会重复补。
    expect(respawnAnimals(system, { ...empty, lastAnimalSpawnHomeHours: 100 }, 100).spawned).toBe(0);
    // 已经到下限：不再补。
    const full = {
      ...empty,
      animals: Array.from({ length: ANIMAL_MIN_PER_PLANET }, (_, i) => ({
        id: `x${i}`,
        species: 'dusk_deer',
        planetIndex,
        latDeg: 0,
        lonDeg: 0,
        hunger: 0,
        ageHomeHours: 0,
      })),
    };
    expect(respawnAnimals(system, full, 100).spawned).toBe(0);
    // 同样的输入给同样的结果。
    const a = respawnAnimals(system, empty, 100);
    const b = respawnAnimals(system, empty, 100);
    expect(a.animals.map((animal) => animal.id)).toEqual(b.animals.map((animal) => animal.id));
  });

  it('居所：同站点有通电温室就用温室温度，没有时自己拉（4.16.6）', () => {
    const system = createSystem({ seed: 515151, starMass: 1, planetCount: 4, maxMoons: 2 });
    const T0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, T0);
    const { i, j } = cellIndexFor(0, 0);
    const site = {
      key: 'p3@0.0,0.0',
      planetIndex: 3,
      latDeg: 0,
      lonDeg: 0,
      cellI: i,
      cellJ: j,
      kind: 'land',
      foundedHomeHours: 0,
      nutrients: { n: 0.5, p: 0.5, k: 0.5, trace: 0.5 },
    } as unknown as Site;
    // p3（系统里的第三颗）赤道 24.2℃：温室压得住，居所才有得跟。
    const habitat = { id: 'h-1', kind: 'habitat', siteKey: site.key, planetIndex: 3, builtHomeHours: 0 } as StructureRecord;
    const greenhouse = {
      id: 'gh-1',
      kind: 'greenhouse',
      siteKey: site.key,
      planetIndex: 3,
      builtHomeHours: 0,
      targetTempC: 25,
      cores: [],
    } as StructureRecord;
    const planet = system.planets[2]!;
    const ambient = climateAt(
      planet.surface as never,
      0,
      0,
      nowPlanetHours(base, T0),
      base.calendar.planetDaysPerYear * 24,
      planet.obliquityDeg,
    ).tempC;
    // 没电的温室不起作用：居所也没电＝室外。
    const dark: GameState = { ...base, sites: [site], structures: [habitat, greenhouse], energyKj: 0, grids: {} };
    expect(habitatInteriorC(system, dark, habitat, T0)).toBeCloseTo(ambient, 1);
    // 通电的居所自己往 18℃ 拉（没有温室）。
    const solo: GameState = { ...base, sites: [site], structures: [habitat], energyKj: 1_000, grids: {} };
    const pulled = ambient + Math.max(-12, Math.min(12, 18 - ambient));
    expect(habitatInteriorC(system, solo, habitat, T0)).toBeCloseTo(pulled, 1);
    // 通电温室压到 25℃ 时，居所跟着温室走。
    const bright: GameState = { ...base, sites: [site], structures: [habitat, greenhouse], energyKj: 1_000, grids: {} };
    expect(habitatInteriorC(system, bright, habitat, T0)).toBe(25);
  });

  it('协议里异星样本那条写「已带回 N/1 份」（4.16.6）', () => {
    const system = createSystem({ seed: 515151, starMass: 1, planetCount: 4, maxMoons: 2 });
    const T0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, T0);
    const before = protocolText({ ...base, samples: 0 });
    expect(before).toContain('已带回 0/1 份');
    expect(before).toContain('非母星');
    const after = protocolText({ ...base, samples: 1 });
    expect(after).toContain('[x] 带回一份异星生命样本');
    expect(protocolStatus({ ...base, samples: 1 }).find((t) => t.id === 'sample')?.done).toBe(true);
  });

  it('叫醒是从休眠舱出来、按居所空位分配，没醒着的人不会生孩子（4.16.7）', () => {
    const system = createSystem({ seed: 515151, starMass: 1, planetCount: 4, maxMoons: 2 });
    const T0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, T0);
    const siteAt = (lon: number, key: string): Site =>
      ({
        key,
        planetIndex: 3,
        latDeg: 0,
        lonDeg: lon,
        cellI: cellIndexFor(0, lon).i,
        cellJ: cellIndexFor(0, lon).j,
        kind: 'land',
        foundedHomeHours: 0,
        nutrients: { n: 0.5, p: 0.5, k: 0.5, trace: 0.5 },
      }) as unknown as Site;
    const sa = siteAt(0, 'p3@0.0,0.0');
    const sb = siteAt(1, 'p3@0.0,1.0');
    const sc = siteAt(2, 'p3@0.0,2.0');
    const hab = (id: string, siteKey: string, awake = 0): StructureRecord =>
      ({ id, kind: 'habitat', siteKey, planetIndex: 3, awake, builtHomeHours: 0 }) as StructureRecord;
    const gh = (id: string, siteKey: string): StructureRecord =>
      ({
        id,
        kind: 'greenhouse',
        siteKey,
        planetIndex: 3,
        builtHomeHours: 0,
        targetTempC: 25,
        cores: [],
      }) as StructureRecord;
    const plant = (id: string) => ({ id }) as never;
    const plants = {
      [sa.key]: Array.from({ length: 25 }, (_, k) => plant(`a${k}`)),
      [sb.key]: Array.from({ length: 25 }, (_, k) => plant(`b${k}`)),
      [sc.key]: Array.from({ length: 25 }, (_, k) => plant(`c${k}`)),
    };
    // 没人醒着：空居所跑够 96 母星时也不会「生」出人口，休眠舱还是 20 人。
    const asleep: GameState = {
      ...base,
      sites: [sa],
      structures: [hab('h-1', sa.key)],
      plants: {},
      lastLifeHomeHours: 0,
    };
    const afterAsleep = advanceLife(system, asleep, T0 + 96 * base.msPerPlanetHour).state;
    expect(afterAsleep.sleepers).toBe(20);
    expect(
      afterAsleep.structures
        .filter((s) => s.kind === 'habitat')
        .reduce((n, s) => n + (s.awake ?? 0), 0),
    ).toBe(0);

    const ready: GameState = {
      ...base,
      sites: [sa, sb, sc],
      structures: [hab('h-1', sa.key), hab('h-2', sb.key), gh('gh-1', sa.key), gh('gh-2', sb.key)],
      plants,
      energyKj: 1_000_000,
      upgrades: { ...base.upgrades, battery: 1, telescope: 3 },
      samples: 1,
      // 带着 3 层休眠损耗来叫醒：醒来以后这笔账要连同计时一起清掉（4.17.0）。
      cryoShortHours: 144,
      cryoShortSince: 100,
      stores: {
        [SHIP_POD_ID]: { biomass: 40, water_drink: 160, oxygen: 24 },
        'warehouse-1': { biomass: 200, oxygen: 60, water_drink: 100 },
      },
    };
    const awakeOf = (s: GameState) =>
      s.structures.filter((x) => x.kind === 'habitat').map((x) => x.awake ?? 0);
    const woke = wakeHumans(system, ready, undefined, T0);
    expect(woke.state.sleepers).toBe(0);
    expect(awakeOf(woke.state)).toEqual([10, 10]);
    expect(woke.text).toContain('分头住进了');
    // 醒来即清账：不再显示 3/3 层，下次叫醒不会重复扣损耗。
    expect(woke.state.cryoShortHours).toBe(0);
    expect(woke.state.cryoShortSince).toBeUndefined();
    expect(cryoDebtLayers(woke.state)).toBe(0);
    expect(() => wakeHumans(system, woke.state, undefined, T0)).toThrow(/没人了/);

    // 指定居所只进那一座；居所满了会拒绝。
    const onlyOne = wakeHumans(system, ready, 'h-2', T0);
    expect(awakeOf(onlyOne.state)).toEqual([0, 20]);
    const full: GameState = {
      ...ready,
      structures: ready.structures.map((s) => (s.id === 'h-2' ? { ...s, awake: 20 } : s)),
    };
    expect(() => wakeHumans(system, full, 'h-2', T0)).toThrow(/住满了/);
  });

  it('game.json 末尾多一个 } 也能读回来并自动修好（4.16.8）', async () => {
    const world = makeWorld();
    await world.start(new FakeHost());
    await callTool(world, 'genesis_create', SPEC);
    await world.stop();
    const dataDir = join(scratchDir, 'deployment', 'data');
    const gameFile = join(dataDir, 'genesis', 'game.json');
    const good = readFileSync(gameFile, 'utf8');
    const broken = `${good}}\n`;
    writeFileSync(gameFile, broken, 'utf8');
    expect(() => JSON.parse(broken)).toThrow();

    const save = await new GenesisStore({ dataDir }).read();
    const state = await new GameStore({ dataDir }).read(save!.system);
    expect(state?.sleepers).toBe(20);
    // 原件备份，切干净的一份写回。
    expect(existsSync(`${gameFile}.before-repair`)).toBe(true);
    expect(readFileSync(`${gameFile}.before-repair`, 'utf8')).toBe(broken);
    expect(JSON.parse(readFileSync(gameFile, 'utf8')).schema).toBe(6);
  });

  it('存档容错解析与原子写（4.16.8）', async () => {
    expect(parseJsonTolerant('{"a":1}').stripped).toBe(false);
    expect(parseJsonTolerant('{"a":1}\n}\n')).toEqual({ value: { a: 1 }, stripped: true });
    expect(() => parseJsonTolerant('{"a":')).toThrow();

    const world = makeWorld();
    await world.start(new FakeHost());
    await callTool(world, 'genesis_create', SPEC);
    await world.stop();
    const leftovers = readdirSync(join(scratchDir, 'deployment', 'data', 'genesis')).filter((name) => name.includes('.tmp-'));
    expect(leftovers).toEqual([]);
  });

  it('小段等待里干粮不因取整被误判不够——刚叫醒的人不会睡回去（4.17.0）', () => {
    const system = createSystem({ seed: 515151, starMass: 1, planetCount: 4, maxMoons: 2 });
    const T0 = 1_700_000_000_000;
    const base = startGame(system, { starName: '长庚', homeName: '栖原' }, T0);
    const site = {
      key: 'p3@0.0,0.0',
      planetIndex: 3,
      latDeg: 0,
      lonDeg: 0,
      cellI: cellIndexFor(0, 0).i,
      cellJ: cellIndexFor(0, 0).j,
      kind: 'land',
      foundedHomeHours: 0,
      nutrients: { n: 0.5, p: 0.5, k: 0.5, trace: 0.5 },
    } as unknown as Site;
    const habitat = {
      id: 'h-1',
      kind: 'habitat',
      siteKey: site.key,
      planetIndex: 3,
      awake: 20,
      builtHomeHours: 0,
    } as StructureRecord;
    const tiny = 0.0005; // 现实里约 3 秒；干粮需求只有 0.00015 kg
    const withCrew: GameState = {
      ...base,
      awakened: true,
      sleepers: 0,
      sites: [site],
      structures: [habitat],
      plants: {},
      lastLifeHomeHours: 100,
      stores: { 'h-1': { dry_food: 16, water_drink: 10, oxygen: 10 } },
      siteStores: {},
    };
    const nowMs = T0 + (100 + tiny) * base.msPerPlanetHour;
    const crew = advanceLife(system, withCrew, nowMs);
    expect(crew.state.structures.find((s) => s.id === 'h-1')?.awake).toBe(20);
    expect(crew.events.some((e) => e.type === 'genesis.lifeline')).toBe(false);
    // 干粮被扣不到 1 克，取整后还是 16——但不能因为请求取整成 0 就判成「没吃到」。
    expect(crew.state.stores['h-1']?.dry_food).toBe(16);

    // 睡着的人只吃干粮时：小段等待也不该被记成一次「断供」。
    const asleep: GameState = {
      ...withCrew,
      awakened: false,
      sleepers: 20,
      structures: [{ ...habitat, awake: 0 }],
      stores: { [SHIP_POD_ID]: { dry_food: 10, water_drink: 10, oxygen: 10 } },
    };
    const napped = advanceLife(system, asleep, nowMs);
    expect(napped.state.cryoShortSince).toBeUndefined();
    expect(napped.state.cryoShortHours ?? 0).toBe(0);
    expect(napped.events.some((e) => e.type === 'genesis.lowstock')).toBe(false);
  });
});
