import { readFile, writeFile } from 'node:fs/promises';

const path = new URL('../src/guide.ts', import.meta.url);
let text = await readFile(path, 'utf8');

const bt = '\\`';
const lines = [
  '  life: `# 生命维持与叫醒人类',
  '',
  '## 从开局就在消耗',
  `- 休眠舱里的人每 20 人每小时扣 0.15 kg 食物、0.6 L 水、0.21 kg 氧气、240 kJ——这是清醒时的 20%。`,
  `- 断供不会死人，只会有人回到休眠舱，并推一条 ${bt}genesis.lifeline${bt}。`,
  '',
  '## 建居所',
  `- ${bt}genesis_install${bt} 传 ${bt}id: "habitat"${bt}：200,000 kJ + 500 信用点，只能建在陆地。`,
  '- 居所自带 300 kg 食物、300 L 水、60 kg 氧的内仓，每小时再扣 800 kJ。',
  '',
  '## 补给链',
  '- 产氧：蓝藻/硅藻/冰藻长得越多，氧气越多（光合放氧）。',
  '- 水和氧要走：水泵 → 净化器（+活性炭）→ 饮用水；氧气 + 钢瓶 → 封装器 → 氧气瓶；O₂>15% 的星球直接用大气提取器。',
  '- 活性炭来自炭化炉（烧生物质）；钢瓶在商人那买。',
  '',
  '## 协议与叫醒',
  `- ${bt}genesis_protocol${bt} 12 条三章：活下来（温室/存粮/电池/能量）、住得下（居所/氧/水/站点）、叫醒他们（望远镜 lv3/异星样本/能量 1M/唤醒）。`,
  `- 全绿后 ${bt}genesis_wake${bt} 叫醒人类；没全绿会被拒绝并告诉你差几项。`,
  '',
  '## 极端环境',
  '- 极地苔 −60…0℃、热泉蕨 40…80℃、盐碱草、深根树——别在母星硬种，去更冷更热的星球找它们。',
  '',
  '`,',
  '',
  '',
].join('\n');

const start = text.indexOf('  life: `# 生命维持与叫醒人类');
const end = text.indexOf('  trouble: `# 卡住了怎么办');
if (start < 0 || end < 0) throw new Error('block not found');
text = text.slice(0, start) + lines + text.slice(end);
await writeFile(path, text);
console.log('guide life block fixed');
