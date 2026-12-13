/**
 * 资源的四类物态：干（solid）、液（liquid）、气（gas）、种（seed）。
 *
 * 4.13.0 之前，代码里散着 `FLUID_RESOURCES`、`PUMPABLE_RESOURCES` 这类手写名单，
 * 每加一种液体或气体都得记得改三四处，很容易漏（漏了就能倒进露天堆场）。
 * 现在统一按物态分类，仓库/堆场/管路/面板都问 `resourceClass()`。
 *
 * 这个文件故意不依赖任何别的模块：面板要引它，不能把引擎拖进浏览器包。
 */

export type ResourceClass = 'solid' | 'liquid' | 'gas' | 'seed';

/** 液体：会流、会渗，只能装进容器。 */
export const LIQUIDS: ReadonlySet<string> = new Set([
  'water',
  'water_drink',
  'ammonia_liquid',
  'methane_liquid',
  'ethylene_liquid',
  'oxygen_liquid',
]);

/** 气体：会跑，只能装进容器。氧气瓶、罐装液氨这些「装好的」算固体。 */
export const GASES: ReadonlySet<string> = new Set([
  'oxygen',
  'ammonia_gas',
  'methane_gas',
  'ethylene_gas',
  'hydrogen_gas',
  'nitrogen_gas',
  'carbon_dioxide',
]);

/** 种子：目前种子袋不进背包（走 `bags`），保留这一类给后面的种子物品。 */
const SEEDS: ReadonlySet<string> = new Set(['seed', 'seeds']);

/** 所有「湿货」（液体 + 气体）：露天堆场一律不收。 */
export const WET_RESOURCES: readonly string[] = [...LIQUIDS, ...GASES];

export function resourceClass(id: string): ResourceClass {
  if (LIQUIDS.has(id)) return 'liquid';
  if (GASES.has(id)) return 'gas';
  if (SEEDS.has(id)) return 'seed';
  return 'solid';
}

export function isWetResource(id: string): boolean {
  const cls = resourceClass(id);
  return cls === 'liquid' || cls === 'gas';
}

export function isLiquidResource(id: string): boolean {
  return resourceClass(id) === 'liquid';
}

export function isGasResource(id: string): boolean {
  return resourceClass(id) === 'gas';
}

/** 面板与手册用的中文名。 */
export function resourceClassLabel(cls: ResourceClass): string {
  if (cls === 'liquid') return '液体';
  if (cls === 'gas') return '气体';
  if (cls === 'seed') return '种子';
  return '干料';
}
