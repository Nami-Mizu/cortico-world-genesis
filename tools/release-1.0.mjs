import { readFile, writeFile } from 'node:fs/promises';

const base = new URL('../', import.meta.url);
const pkgPath = new URL('package.json', base);
const pkg = JSON.parse(await readFile(pkgPath, 'utf8'));
pkg.version = '1.0.0';
await writeFile(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

const changes = [
  ['`id` 取 `mobility_core` / `telescope` / `spark_plug` / `battery` / `subagent`', '`id` 取 `mobility_core` / `telescope` / `spark_plug` / `battery` / `subagent`'],
];

const readmePath = new URL('README.md', base);
let readme = await readFile(readmePath, 'utf8');
const guideRow = readme.split('\n').find((l) => l.startsWith('| `genesis_guide`'));
if (!guideRow) throw new Error('guide row missing');
const newRows = [
  guideRow,
  '| `genesis_protocol` | 唤醒清单：12 条三章，带每条的进度。 |',
  '| `genesis_orders` | 商人的基因订单：今日 1–2 张，交货换信用点。 |',
  '| `genesis_mutate` | 在诱变室把一袋种子变成 3–5 颗基因抖动的种子。 |',
  '| `genesis_wake` | 协议全绿后叫醒人类。 |',
].join('\n');
readme = readme.replace(guideRow, newRows);

readme = readme.replace(
  '## 存档与锁定',
  `## 生命维持

- 休眠舱里的人从开局就在消耗：每 20 人每小时 0.15 kg 食物、0.6 L 水、0.21 kg 氧气、240 kJ（清醒时的 20%）。断供会有人回到休眠舱，不死人。
- 【居所】200,000 kJ + 500 信用点，把 20 人接出来住；内仓 300 kg 食物 / 300 L 水 / 60 kg 氧，每小时再扣 800 kJ。
- 补给链：炭化炉（生物质→活性炭）、净化器（水+活性炭→饮用水）、封装器（氧气+钢瓶→氧气瓶）、大气提取器（O₂>15% 时产氧）。
- 产氧植物是蓝藻、硅藻、冰藻；钢瓶在商人处买（\`genesis_buy\` 传 \`kind: "cylinder"\`）。
- \`genesis_protocol\` 的 12 条全绿后，\`genesis_wake\` 才能叫醒人类。

## 存档与锁定`,
);

readme = readme.replace(
  '## 已知简化',
  `## 已知简化

- 生命维持是“站点内循环”：水、氧都不跨站点共享，居所只吃自己站点堆场与内仓。
- 订单要求手里有活株，但只检查基因，不检查那株是否到了收获期（设计上允许“先订后种”）。`,
);

await writeFile(readmePath, readme);

const changelogPath = new URL('CHANGELOG.md', base);
const changelog = await readFile(changelogPath, 'utf8');
const entry = `## 1.0.0

第一个 1.0：把「活下来」变成主线。

- **数值**：太阳能帆 20,000→6,000 kJ、白天 1,000→7,000 kJ/母星时（略强于烧生物质）；环境监测器 1,000,000→150,000 kJ；凌日计数器同价。
- **生命维持**：休眠消耗（清醒的 20%）从开局就在扣；居所 200,000 kJ + 500 信用点、内仓、每小时 800 kJ；炭化炉 / 净化器 / 封装器 / 大气提取器组成补给链；钢瓶按累计购买量打折。断供把人送回休眠舱并推 \`genesis.lifeline\`。
- **协议**：\`genesis_protocol\` 12 条三章；全绿后 \`genesis_wake\` 叫醒人类，推 \`genesis.awakened\`。
- **异星样本**：非母星站点测绘得样本，解锁带异星基因的订单。
- **订单**：\`genesis_orders\` 每日 1–2 张，指定物种 + 基因下限 + 重量，换大量信用点。
- **诱变室**：8,000 信用点 + 0.5 母星时，一袋种子 → 3–5 颗 ±10% 抖动的种子。
- **极端物种**：极地苔 / 热泉蕨 / 盐碱草 / 深根树，各产新资源。
- 工具 26→30；面板加生命/协议/订单/居所区；教程加「生命维持」篇。
- 验证：原型 119 项、World harness 52 项、双 tsc 0/0、describe/check 通过。
- \`game.json\` 仍 schema 6，旧档可继续（新字段按缺省处理）。

`;
await writeFile(changelogPath, entry + changelog);
console.log('version 1.0.0, changelog and readme updated');
