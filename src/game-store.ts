import { readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { deserializeGame, repairGameRaw, serializeGame, type GameState } from './game.ts';
import type { StarSystem } from './model.ts';
import { backupRaw, parseJsonTolerant, writeTextAtomic } from './save-io.ts';

export interface GameStoreOptions {
  dataDir: string;
}

function gameText(state: GameState): string {
  return `${JSON.stringify(serializeGame(state), null, 2)}\n`;
}

/**
 * 游戏状态：`<dataDir>/genesis/game.json`。
 *
 * 与 `system.json` 分开存：system 是创世结果（写进去就不动），
 * game 是时间轴、位置、在途、观星窗口、名字——随时会变。
 * 时间按现实毫秒记，所以进程重启后照样能把「还剩多久到达」算回来。
 */
export class GameStore {
  readonly file: string;

  constructor(options: GameStoreOptions) {
    this.file = join(options.dataDir, 'genesis', 'game.json');
  }

  /**
   * 读档。JSON 解析不了时先试「切掉尾部多余字符」（4.16.8：game.json 末尾多一个 `}` 时旧代码直接报错，
   * 整份存档被当成读不出来）；能切干净就把原件备份后写回。字段不对时走 repairGameRaw 补缺省。
   */
  async read(system: StarSystem): Promise<GameState | null> {
    let raw: string;
    try {
      raw = await readFile(this.file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
    const { value: parsed, stripped } = parseJsonTolerant(raw);
    if (stripped) await backupRaw(this.file, raw);
    try {
      const state = deserializeGame(system, parsed);
      if (stripped) await writeTextAtomic(this.file, gameText(state)).catch(() => {});
      return state;
    } catch (error) {
      // 先把原件留一份，免得修复失败时把玩家的存档弄丢。
      if (!stripped) await backupRaw(this.file, raw);
      const state = deserializeGame(system, repairGameRaw(parsed));
      if (stripped) await writeTextAtomic(this.file, gameText(state)).catch(() => {});
      return state;
    }
  }

  async write(state: GameState): Promise<void> {
    await writeTextAtomic(this.file, gameText(state));
  }

  /** 删档时一起删；返回是否真的删掉了文件。 */
  async delete(): Promise<boolean> {
    try {
      await unlink(this.file);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
      throw error;
    }
  }
}
