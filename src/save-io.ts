/**
 * 存档文件的读写小工具：容忍「合法 JSON 后面还跟着多余字符」，以及整份文件的原子写入。
 *
 * 4.16.8：game.json 末尾多出一个 `}` 时，旧的 read() 在 JSON.parse 直接抛错，
 * 整份存档就被当成读不出来（面板显示「未创世」）。这里先把第一个完整 JSON 值切出来再解析。
 */
import { existsSync } from 'node:fs';
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/** 第一个完整 JSON 值的结束下标（不含）；找不到返回 -1。 */
export function firstJsonEnd(raw: string): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') depth += 1;
    else if (ch === '}' || ch === ']') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

export interface ParsedJson {
  value: unknown;
  /** 原文件在第一个完整 JSON 值之后还有多余字符，已切掉。 */
  stripped: boolean;
}

/** 正常整份解析；失败时只取第一个完整 JSON 值再试一次。都失败就抛原始错误。 */
export function parseJsonTolerant(raw: string): ParsedJson {
  try {
    return { value: JSON.parse(raw), stripped: false };
  } catch (error) {
    const end = firstJsonEnd(raw);
    if (end < 0 || raw.slice(end).trim() === '') throw error;
    try {
      return { value: JSON.parse(raw.slice(0, end)), stripped: true };
    } catch {
      throw error;
    }
  }
}

/** 把原件备份成 `<file>.before-repair`（已存在就加序号，不覆盖旧备份）；返回备份路径，失败返回 null。 */
export async function backupRaw(file: string, raw: string): Promise<string | null> {
  try {
    let target = `${file}.before-repair`;
    for (let n = 2; existsSync(target) && n < 100; n += 1) target = `${file}.before-repair-${n}`;
    if (existsSync(target)) return null;
    await writeFile(target, raw, 'utf8');
    return target;
  } catch {
    return null;
  }
}

/** 原子写：先写同目录的临时文件，再 rename 覆盖。中途崩溃不会留下半截存档。 */
export async function writeTextAtomic(file: string, text: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    await writeFile(tmp, text, 'utf8');
    await rename(tmp, file);
  } catch (error) {
    try {
      await unlink(tmp);
    } catch {
      // 临时文件清不掉就算了
    }
    throw error;
  }
}
