import {
  COLONY_HARVEST_FRACTION,
  COLONY_INOCULUM_KG,
  COLONY_RIPE_FRACTION,
  growthFactor,
  NUTRIENT_GROWTH_FLOOR,
  NUTRIENT_IDS,
  NUTRIENT_LABELS,
  NUTRIENT_NEEDS,
  RESOURCE_LABELS,
  STAGE_LABELS,
  SUBCOMFORT_HEALTH_FLOOR,
  scarcestNutrient,
  SPECIES,
  waterFactorOf,
  type ClimateSample,
  type PlantRecord,
} from './flora.ts';

function pct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/** 健康本身就是百分数（0–100），只补一位小数：99.7%，不要乘一百。 */
function healthPct(value: number): string {
  return `${value.toFixed(1)}%`;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** 温度和水分两段单独算出来，用于「为什么长得慢」的拆解。 */
function pieces(plant: PlantRecord, climate: ClimateSample): {
  temp: number;
  water: number;
  nutrient: number;
  fertility: number;
  total: number;
} {
  const spec = SPECIES[plant.species];
  const t = plant.genes.tempOptC;
  const inBand = climate.tempC >= spec.tempMinC && climate.tempC <= spec.tempMaxC;
  const span = climate.tempC >= t ? Math.max(1e-6, spec.tempMaxC - t) : Math.max(1e-6, t - spec.tempMinC);
  const temp = inBand ? Math.max(0, Math.min(1, 1 - Math.abs(climate.tempC - t) / span)) : 0;
  const water = waterFactorOf(plant, climate);
  const need = NUTRIENT_NEEDS[plant.species];
  let nutrient = 1;
  if (climate.nutrients) {
    for (const dim of NUTRIENT_IDS) {
      const limit = need[dim];
      if (limit <= 0) continue;
      nutrient = Math.min(nutrient, Math.max(0, Math.min(1, climate.nutrients[dim] / limit)));
    }
  }
  return { temp, water, nutrient, fertility: 0.6 + 0.4 * climate.fertility, total: growthFactor(plant, climate) };
}

/** 生长因子的一句话拆解。 */
export function growFactorText(plant: PlantRecord, climate: ClimateSample): string {
  const p = pieces(plant, climate);
  const note = p.nutrient < 0.15 ? '（养分见底：只减速，不伤苗）' : '';
  return `温度 ×${round2(p.temp)} · 水分 ×${round2(p.water)} · 养分 ×${round2(p.nutrient)} · 肥力 ×${round2(p.fertility)} → 合计 ×${round2(p.total)}${note}`;
}

/** 按当前气候还要多少母星时。0 表示已经到顶。 */
function hoursLeft(plant: PlantRecord, climate: ClimateSample): number | null {
  const spec = SPECIES[plant.species];
  const factor = growthFactor(plant, climate);
  if (factor <= 0) return null;
  if (plant.stage === 'ripe' || plant.stage === 'withering') return 0;
  if (spec.model === 'colony') {
    const cap = spec.yieldKg * plant.genes.yield;
    if (cap <= 0) return null;
    const x0 = Math.min(1 - 1e-6, Math.max(1e-6, plant.biomassKg / cap));
    if (x0 >= COLONY_RIPE_FRACTION) return 0;
    // 逻辑斯蒂曲线只会接近上限、永远到不了 100%：所以「还要多久」要算到「九成能收」，而不是算到上限。
    const r = (Math.LN2 / Math.max(1e-6, spec.cycleHomeHours)) * factor;
    const target = COLONY_RIPE_FRACTION;
    const hours = (Math.log(target / (1 - target)) - Math.log(x0 / (1 - x0))) / r;
    return Math.max(0, Math.round(hours * 10) / 10);
  }
  const perHour = (plant.genes.growthRate / Math.max(1e-6, spec.cycleHomeHours)) * factor;
  return Math.max(0, Math.round(((0.9 - plant.progress) / perHour) * 10) / 10);
}

/**
 * 一株作物的详情卡：基因、有效温区、当前气候、四维养分、生长因子拆解、预计收成。
 * 纯函数，面板与工具共用。
 */
export function inspectPlantText(plant: PlantRecord, climate: ClimateSample, siteLabel: string): string {
  const spec = SPECIES[plant.species];
  const p = pieces(plant, climate);
  const need = NUTRIENT_NEEDS[plant.species];
  const lines: string[] = [];
  lines.push(`${spec.name}（${plant.id}）· ${siteLabel}`);
  lines.push(
    `  阶段：${STAGE_LABELS[plant.stage]} · 进度 ${pct(plant.progress)} · 健康 ${healthPct(plant.health)}${plant.stress ? ' · 应激' : ''}${plant.starved ? ' · 缺肥（长得慢）' : ''}${plant.bred ? ' · 已留过种' : ''}`,
  );
  lines.push(
    `  基因：最适 ${plant.genes.tempOptC}℃ · 需水 ${plant.genes.waterNeed} · 长速 ×${plant.genes.growthRate} · 产量 ×${plant.genes.yield} · 耐人工气候 ${plant.genes.climateTolerance ?? 0}`,
  );
  lines.push(`  有效温区：${spec.tempMinC}–${plant.genes.tempOptC}–${spec.tempMaxC}℃（物种 ${spec.tempMinC}–${spec.tempOptC}–${spec.tempMaxC}）`);
  lines.push(`  这里：${climate.tempC}℃ · 湿度 ${climate.wetness} · 肥力 ${climate.fertility}`);
  if (climate.nutrients) {
    const parts = NUTRIENT_IDS.map((dim) => {
      const stock = climate.nutrients![dim];
      const ok = need[dim] <= 0 || stock >= need[dim];
      return `${NUTRIENT_LABELS[dim]} ${stock}/${need[dim]}${ok ? '' : '↓'}`;
    });
    const worst = scarcestNutrient(plant, climate);
    lines.push(`  养分：${parts.join(' · ')}${worst ? `（最缺${NUTRIENT_LABELS[worst]}）` : ''}`);
  } else {
    lines.push('  养分：这块地没有养分记录。');
  }
  lines.push(`  生长：${growFactorText(plant, climate)}`);
  const outside = climate.tempC < spec.tempMinC || climate.tempC > spec.tempMaxC || climate.wetness < plant.genes.waterNeed;
  if (plant.stress && !outside) {
    const comfort = round2(p.temp * p.water);
    const tempGap = round2(Math.abs(climate.tempC - plant.genes.tempOptC));
    const waterGap = round2(climate.wetness - plant.genes.waterNeed);
    lines.push(
      `  健康在掉（−1.2/时）：温度 ×${round2(p.temp)} × 水分 ×${round2(p.water)} = ×${comfort}，低于 0.35 的舒适线——温度离最适 ${tempGap}℃、湿度只比需水高 ${waterGap}。掉到 ${SUBCOMFORT_HEALTH_FLOOR}% 就停住，不会枯死；挪到更暖/更湿的格子或进温室就会回血。`,
    );
  }
  const hours = hoursLeft(plant, climate);
  if (p.total <= 0) {
    lines.push(
      p.temp <= 0 || p.water <= 0
        ? '  现在完全不长：温度或水分是 ×0——它已经在应激了，先把它挪到舒坦的地方。'
        : '  现在完全不长：看上面哪一项是 ×0，先把它补上。',
    );
  } else if (p.nutrient < 0.15) {
    lines.push(
      `  养分见底：它不会死、也不会应激，只是长得慢（养分这一项压到 ×${NUTRIENT_GROWTH_FLOOR} 左右）——补肥能加快，不补也能慢慢长。`,
    );
  } else if (hours !== null) {
    lines.push(hours <= 0 ? '  可以收了。' : `  按这个速度还要 ${hours} 母星时。`);
  }
  if (spec.model === 'individual') {
    const yieldKg = spec.yieldKg * plant.genes.yield * (0.7 + 0.3 * climate.fertility) * (0.5 + 0.5 * Math.min(1, p.nutrient));
    const label = RESOURCE_LABELS[spec.resource] ?? spec.resource;
    const byproduct = spec.resource === 'biomass' ? '' : ` + ${round2(yieldKg)} kg 生物质`;
    lines.push(`  预计收成：${round2(yieldKg)} kg ${label}${byproduct}（按当前肥力与养分）`);
  } else {
    const taken = round2(Math.max(0, plant.biomassKg - COLONY_INOCULUM_KG) * COLONY_HARVEST_FRACTION);
    const label = RESOURCE_LABELS[spec.resource] ?? spec.resource;
    const byproduct = spec.resource === 'biomass' ? '' : ` + ${taken} kg 生物质`;
    lines.push(`  这一茬能收：${taken} kg ${label}${byproduct}（收走现有存量的 50%，留 ${COLONY_INOCULUM_KG} kg 接种）`);
    if (plant.progress >= COLONY_RIPE_FRACTION) {
      lines.push('  藻群长到九成就算成熟，收完还会接着长；它不会长到 100%——曲线只会无限接近上限。');
    }
  }
  return lines.join('\n');
}
