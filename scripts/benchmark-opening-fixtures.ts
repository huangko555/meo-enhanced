import fs from 'node:fs';
import path from 'node:path';

// Include the probe added by benchmark-vscode-opening.cjs in the target size.
// The character count of a 50 MiB ASCII fixture can exceed VS Code's sync limit.
const probeBytes = Buffer.byteLength('Opening probe\n\n**Rendered marker**\n\n');
fs.mkdirSync('.local', { recursive: true });
const directory = fs.mkdtempSync('.local/opening-fixtures-');
if (process.argv.includes('--plain')) {
  // No Markdown probe, heading or markup. Keep the first two lines short
  // enough to verify both the typing target and a separate visible paragraph.
  const file = path.join(directory, 'plain.md');
  const subjects = ['river', 'forest', 'harbour', 'valley', 'village', 'marsh', 'reservoir', 'orchard'];
  const topics = ['rainfall', 'wind speed', 'soil moisture', 'temperature', 'visibility', 'humidity', 'sunlight'];
  const results = ['a small increase', 'no change', 'a steady decline', 'an unexpected peak', 'a seasonal pattern'];
  const lines = ['Field notes from the coast', 'The morning survey began before sunrise.'];
  for (let i = 0; i < 60; i++) {
    const subject = subjects[i % subjects.length];
    const topic = topics[(i * 3) % topics.length];
    const result = results[(i * 2) % results.length];
    lines.push(`At the ${subject} station we measured ${topic} on day ${i + 1}. The readings showed ${result}.`);
  }
  fs.writeFileSync(file, lines.join('\n\n'), { flag: 'wx' });
  console.log(file, fs.statSync(file).size, 'bytes without a formatting probe');
  process.exit(0);
}
// Vary the body as well as each heading. This control has no reusable
// chapters and still exercises tables, math, fenced code and inline marks.
const varied = process.argv.includes('--varied-rich');
if (varied || process.argv.includes('--unique-rich')) {
  const file = path.join(directory, varied ? 'varied-rich.md' : 'unique-rich.md');
  // A fixed seed keeps both the words and the distribution of lengths stable.
  let seed = 178305;
  const pick = (values: string[]) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return values[Math.floor(seed / 4294967296 * values.length)]!;
  };
  const places = '河谷 坡地 观测站 水库 海岸 山麓 旧镇 地下水井 村落附近 近郊 试验区 北部新区 南侧湿地'.split(' ');
  const topics = '微气候变化 年平均温度 降水分布 晨间湿度 取样偏差 水文特征 地面径流 调研结果 监测流程 植被覆盖度 风向记录 能见度'.split(' ');
  const actions = '复核 重新测量 核对 记录 检查 梳理 估算 对比 分析 校准 修订 比较'.split(' ');
  const ends = '变化不明显 需要补充更多样本 已单独标注 仍需核查原始数据 已完成交叉验证 存在季节差异 受强对流影响较大 应逐月对照统计结果 符合预期 超出往年范围'.split(' ');
  const starts = '按照本季度计划 下次采样前 现场人员 根据历史记录 试验开始后 本次调查中 考虑到季节差异 结合上月情况'.split(' ');
  const clause = () => pick(starts) + pick(actions) + pick(places) + pick(topics) + '，' + pick(ends);
  const fd = fs.openSync(file, 'wx');
  let bytes = 0;
  try {
    const write = (value: string) => { bytes += fs.writeSync(fd, value); };
    write('# Report\n\n```mermaid\nflowchart LR\n  A[Start] --> B{Ready}\n  B --> C[Read]\n  B --> D[Wait]\n```\n\n');
    for (let i = 1; bytes < 50 * 1024 * 1024; ++i) {
      const lines = [`## 第 ${i} 章\n`, '$$', `S_{${i}} = \\sum_{j=1}^{${i}} x_j`, '$$\n',
        '| Item | Status | Count |', '| --- | --- | ---: |'];
      for (let j = 1; j <= 4; ++j) lines.push(`| ${i}-${j} | 完成 | ${i * j} |`);
      lines.push('', '```typescript', `const result${i} = Math.sqrt(${i});`, '```\n');
      if (varied) lines[0] = `## ${pick(places)}${pick(topics)}与${pick(places)}${pick(topics)} 第${i}期\n`;
      for (let j = 1; j <= 12; ++j) {
        if (varied && j % 3 !== 0) {
          lines.push(clause() + pick(['。', `。${clause()}。`, `，另有${i * (j + 3)}份记录。`, `。${clause()}。${clause()}。`]) + '\n');
        } else {
          lines.push(`第 **${i}** 章第 ${j} 条记录，校验编号 \`${(i * 31 + j) ** 2}\`。请核对[记录 ${i}-${j}](#item-${i}-${j})的状态，保留原始数据和处理步骤。\n`);
        }
      }
      if (varied) lines.push(`${clause()}。${clause()}。${clause()}。\n`);
      write(lines.join('\n') + '\n');
    }
  } finally { fs.closeSync(fd); }
  console.log(file, bytes, 'bytes before adding the rich probe');
  process.exit(0);
}
for (const [name, size, unit] of [
  ['50mb', 50_000_000, 'ordinary editor text and the rest of this paragraph. '],
  ['50m-cn', 50 * 1024 * 1024, '文档中包含中文段落，用于测量真实打开和编辑速度。']
] as const) {
  const file = path.join(directory, name + '.md');
  const fd = fs.openSync(file, 'wx');
  try {
    let remaining = size - probeBytes;
    for (let i = 0; remaining > 0; ++i) {
      const length = Math.min(1000, remaining);
      const start = (i % 50 === 0 ? '## Chapter ' + (i / 50) + '\n\n' : '') + 'Paragraph ' + i + ' contains **Markdown** and ';
      const line = start + unit.repeat(Math.floor((length - 2 - start.length) / Buffer.byteLength(unit)));
      const chunk = Buffer.from(line + ' '.repeat(length - 2 - Buffer.byteLength(line)) + '\n\n');
      fs.writeFileSync(fd, chunk);
      remaining -= chunk.length;
    }
  } finally { fs.closeSync(fd); }
  console.log(file, fs.statSync(file).size + probeBytes, 'bytes including probe');
}
