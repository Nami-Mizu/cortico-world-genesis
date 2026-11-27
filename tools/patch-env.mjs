import { readFile, writeFile } from 'node:fs/promises';

const path = new URL('../src/ENV_PROMPT.md', import.meta.url);
let text = await readFile(path, 'utf8');
const swaps = [
  ['（或用 `body` 指定），花 1,000,000 kJ 与 0.1 母星时装一台', '（或用 `body` 指定），花 150,000 kJ 与 0.1 母星时装一台'],
  ['装一台（20,000 kJ，不耗时），白天每母星时产 1,000 kJ，夜里不产', '装一台（6,000 kJ，不耗时），白天每母星时产 7,000 kJ，夜里不产'],
  ['同样 1,000,000 kJ + 0.1 母星时', '同样 150,000 kJ + 0.1 母星时'],
  ['监测器要 1,000,000 kJ', '监测器要 150,000 kJ'],
  [
    '## 事件',
    `## 生命维持与协议

- 休眠舱里的人每天也在消耗：每 20 人每小时 0.15 kg 食物、0.6 L 水、0.21 kg 氧气、240 kJ 电，从开局就在扣。食物不够、水不够、氧不够，都会有人**回到休眠舱**——不会死人，但会一条条推 \`genesis.lifeline\`。
- 建【居所】（\`genesis_install\` 传 \`id: "habitat"\`，200,000 kJ + 500 信用点）可以把人接出来住；居所每小时再扣 800 kJ，内仓装食物 300 kg、水 300 L、氧气 60 kg。
- 补给链：【炭化炉】生物质→活性炭+灰；【净化器】水+活性炭→饮用水；【封装器】氧气+钢瓶→氧气瓶；【大气提取器】在 O₂>15% 的行星上直接产氧。钢瓶在商人那里买（\`genesis_buy\` 传 \`kind: "cylinder"\`）。
- 产氧的植物是蓝藻、硅藻、冰藻——它们长得越多，氧气越多。
- \`genesis_protocol\` 是唤醒清单：12 条、三章（活下来 / 住得下 / 叫醒他们）。全绿之后用 \`genesis_wake\` 叫醒人类。
- \`genesis_orders\` 是商人的基因订单：他要某个物种、某基因达到下限的一批货，报酬很高。\`genesis_mutate\` 能把一袋种子变成 3–5 颗基因抖动的突变种子（要现在诱变室所在站点）。
- 极端环境也有作物：极地苔（−60…0℃）、热泉蕨（40…80℃）、盐碱草、深根树——去更冷更热的星球，才种得出它们。

## 事件`,
  ],
];
for (const [from, to] of swaps) {
  if (!text.includes(from)) throw new Error(`missing: ${from.slice(0, 30)}`);
  text = text.replace(from, to);
}
await writeFile(path, text);
console.log('env prompt patched');
