import { readFileSync, writeFileSync } from 'node:fs';

const file = 'src/game.ts';
let src = readFileSync(file, 'utf8');
const before = src.length;
const log = [];

function count(re) {
  return (src.match(re) ?? []).length;
}

// 1) 新工程要追加到队列，而不是覆盖（并行施工的前提）。
log.push(['append-from-spent', count(/builds: \[pending\] \}, nowMs\)/g)]);
src = src.replace(/builds: \[pending\] \}, nowMs\)/g, 'builds: [...spentKj.builds, pending] }, nowMs)');
log.push(['append-from-spent-return', count(/builds: \[pending\] \},\n/g)]);
src = src.replace(/builds: \[pending\] \},\n/g, 'builds: [...spentKj.builds, pending] },\n');
log.push(['append-from-state', count(/inventory, builds: \[pending\] \}/g)]);
src = src.replace(/inventory, builds: \[pending\] \}/g, 'inventory, builds: [...state.builds, pending] }');

// 2) 「队列满」判断统一走 buildQueueBlocked。
const throwBlock = /\s*if \(state\.builds\.length > 0\) \{\n\s*const busy = state\.builds\[0\]!;\n\s*const left = Math\.max\(0, busy\.completeHomeHours - nowPlanetHours\(state, nowMs\)\);\n\s*throw new Error\(`[^`]*`\);\n\s*\}/g;
log.push(['throw-block', count(throwBlock)]);
src = src.replace(throwBlock, '\n  const blocked = buildQueueBlocked(state, nowMs);\n  if (blocked) throw new Error(blocked);');

const blockersPattern = /\s*const busy = state\.builds\[0\]!;\n(\s*)const left = Math\.max\(0, busy\.completeHomeHours - nowPlanetHours\(state, nowMs\)\);\n\s*blockers\.push\(`还有工程没完工：[^`]*`\);/g;
log.push(['blockers-block', count(blockersPattern)]);
src = src.replace(blockersPattern, '\n$1const queueMsg = buildQueueBlocked(state, nowMs);\n$1if (queueMsg) blockers.push(queueMsg);');

log.push(['can-repair', count(/if \(state\.builds\.length > 0\) return false;/g)]);
src = src.replace(/if \(state\.builds\.length > 0\) return false;/g, 'if (state.builds.length >= buildQueueSlots(state)) return false;');

// 3) 辅助函数放在 buildLabel 之后。
const anchor = `export function mobilityCoreReady(state: GameState): boolean {`;
const helpers = `/** 当前能同时开工的工程数（子代理等级决定）。 */
export function buildQueueSlots(state: GameState): number {
  return buildSlotsFor(state.upgrades.subagent);
}

/** 队列满了就返回一句人话，没满返回 null。 */
export function buildQueueBlocked(state: GameState, nowMs: number): string | null {
  const slots = buildQueueSlots(state);
  if (state.builds.length < slots) return null;
  const busy = state.builds[0]!;
  const left = Math.max(0, busy.completeHomeHours - nowPlanetHours(state, nowMs));
  return \`施工队列满了（\${state.builds.length}/\${slots}）：\${buildLabel(busy.kind)}（\${busy.siteKey}）还要 \${left.toFixed(1)} 母星时。修【子代理】能多开几条队列，或者先等它完工。\`;
}

`;
if (!src.includes('export function buildQueueSlots')) {
  src = src.replace(anchor, helpers + anchor);
}

// 4) buildLabel 认识 subagent。
src = src.replace(
  `  if (kind === 'battery') return '蓄电池';`,
  `  if (kind === 'battery') return '蓄电池';\n  if (kind === 'subagent') return '子代理';`,
);

// 5) startGame 默认值。
src = src.replace(
  `upgrades: { mobilityCore: 'broken', telescope: 0, sparkPlug: 0, battery: 0 },`,
  `upgrades: { mobilityCore: 'broken', telescope: 0, sparkPlug: 0, battery: 0, subagent: 0 },`,
);

writeFileSync(file, src, 'utf8');
console.log(log.map(([k, v]) => `${k}: ${v}`).join('\n'));
console.log(`bytes ${before} -> ${src.length}`);
