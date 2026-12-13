/**
 * 展示单位换算：氧气对玩家按「升」显示，存档内部仍按 kg。
 * 放在这个独立小文件里，是为了让 WebUI 面板能引用它而不把整个引擎打进浏览器包。
 */

/** 1 个标准大气压下的氧气：1 kg ≈ 700 L。 */
export const O2_LITERS_PER_KG = 700;

/** kg 氧气 → 升（取整，给展示用）。 */
export function oxygenLiters(kg: number): number {
  return Math.round(kg * O2_LITERS_PER_KG);
}

/** 着陆舱里「先缺哪一样」的中文名：面板与事件文案共用。 */
export const POD_LIMIT_LABELS = { food: '口粮', water: '水', oxygen: '氧气' } as const;

/**
 * 会固氮的藻（4.11.0 起三种都能固氮，速率不同）。
 * 放在这里而不是 `flora.ts`，是因为面板要按它决定「取藻肥」按钮出在哪几行，
 * 而浏览器包不该为此把整份物种表打进去。
 */
export const ALGAE_FIXER_SPECIES = ['cyanobacteria', 'diatom', 'ice_alga'] as const;

