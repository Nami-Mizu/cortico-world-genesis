/**
 * 电网搬电的两个按钮——标签与 action 的唯一来源。
 *
 * 引擎里的方向只有两个：`in` 是把电从电网搬进电池，`out` 是把电池的电送进电网。
 * 这里沿用 `genesis_store` 的 action 名：`grid_in` 指「电进电池」（从电网取），
 * `grid_out` 指「电出电池」（存进电网）。名字容易望文生义——3.6.4 之前面板把
 * 「存进电网」接到 `grid_in` 上，两个按钮就反了。
 */
export type GridTapAction = 'grid_in' | 'grid_out';

export interface GridTapButton {
  /** 按钮上给人看的字。 */
  readonly label: string;
  /** 点下去发给 `genesis_store` 的 action。 */
  readonly action: GridTapAction;
}

export const GRID_TAP_BUTTONS: readonly GridTapButton[] = [
  { label: '存进电网', action: 'grid_out' },
  { label: '从电网取', action: 'grid_in' },
];
