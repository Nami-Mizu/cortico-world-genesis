# 工具总表

每个工具一行：**做什么 · 关键参数 · 一句提醒**。
价格、材料、当前等级一律现查（`genesis_info` / `genesis_upgrade` 不带 id 的总表），别凭记忆报价。

## 一、创世与档案

| 工具 | 说明 |
| --- | --- |
| `genesis_create` | 建世：`seed`（数字或一句话）、`starMass`（0.15–2.0）、`starName`、`homeName`。**不带任何参数 = 创世菜单**（四个输入的取值范围、当前是否已创世）。只能成功一次；重复调用只回「已经创世过了」，不返回星卡。 |
| `genesis_reset` | 删档重来：**必须** `confirm: "DELETE"`，且对方明确同意。 |
| `genesis_card` | 星卡：恒星与**已装监测器**的天体属性。没监测器的天体只会写「尚未观测」。装了【凌日计数器】时，开头还会说你现在在第几颗行星/卫星。 |
| `genesis_info` | 查单件东西：建筑、资源、作物、升级、机制。`query` 可写 id 或中文名，模糊搜，回 3 条。 |

## 二、时间、天象与观测

| 工具 | 说明 |
| --- | --- |
| `genesis_time` | 现在几点、在哪、是否在移动、电量与着陆舱补给；脚下时还会给太阳高度角/方位角/当地太阳时（高度角 > 0 是白天，换过经纬度后以它为准）。时间格式「13曙光年-42曙光日-7.5曙光时」。暂停时会额外提示。 |
| `genesis_pause` | 暂停/继续时间：暂停后母星时、作物、施工、航行、事件全部冻结，模型忙别的事时用。不传参数 = 切换；`run: true` 继续。面板顶栏同一个开关。 |
| `genesis_notebook` | 工作笔记：记操作要点、踩过的坑、下次注意的事（一条 ≤300 字，最多 40 条）。不传参数 = 看全部（最近的在前）；`text` 追加；`clear: true` 清空。再创世时带到下一颗星；面板「概况」页显示最近 5 条。 |
| `genesis_stargaze` | 观星：可见度 > 0.5 才可用，列出够亮的天体，开 1 母星时的航行窗口。望远镜 lv2 起可见度 +0.15。 |
| `genesis_veins` | 扫矿：脚下 5×5 格剩余钨含量 + 最富格的方位距离；需要【质谱仪】，每 6 母星时一次。 |

## 三、看与走

| 工具 | 说明 |
| --- | --- |
| `genesis_look` | 此刻这里：脚下、太阳、近处 5×5 地形、200 km 内站点与建筑、天上可见天体。传 `lat`/`lon`（可配 `planetIndex`/`moonIndex`）就改看那片格子；远处天体要先装【环境监测器】。 |
| `genesis_move` | `kind: "surface"` 带 `lat`/`lon` 走过去；`"interstellar"` 带 `target`（`p2`、`p2-m1` 或【未抵星体-xxxx】）；`"home"` 回母星。都要时间，路上不能观星/起名。 |
| `genesis_wait` | 原地等：`hours`（≤7 母星日）或 `until: dawn\|dusk\|noon\|open\|ripe\|built\|arrive`。按 1 母星时步进并汇报。 |
| `genesis_name` | 起名：给脚下天体（≤12 字，不重名；恒星与已命名天体不能再改）；也可给**站点**命名并记备忘——传 `site` + `name`（≤24 字，`key` 不变）、`note`（≤200 字，自动带星历时间，存 20 条）、`clear: true`（清空备忘）。 |

## 四、建造与安装

| 工具 | 说明 |
| --- | --- |
| `genesis_install` | 唯一的建造入口。`id` 取：`greenhouse` `pump` `warehouse` `cold_store` `inert_room` `drone_cluster` `rocket` `biome_changer` `monitor` `counter` `sail` `rectifier` `miner` `kiln` `purifier` `sealer` `atmo_extractor` `chemical_room` `mutator` `habitat` `arm` `terminal` `storage_terminal` `duty` `carrier` `wind` `fire` `converter` `transfer_pump` `planter`，以及配件 `cooler` `heater` `realism`（配件不进队列）。气态/冰巨星的子建筑把 `site` 写成 `carrier:<母舰id>`。大气提取器用 `extractGas` 选抽什么：`oxygen`（默认，走管路）/ `ammonia` / `methane` / `nitrogen`（大气含氮 ≥50%，2 kg/时，进仓库，不用接管）。温室只管**它所在的那个站点**（整站作物），同一站点多建不叠加。 |
| `genesis_upgrade` | 船上升级：`mobility_core` `telescope` `spark_plug` `battery` `subagent` `blueprints` `spectrometer`。不带 `id` = 清单 + 升级与维修总表（等级、造价、材料、还差什么、下一级效果）。 |
| `genesis_store` | 容器与背包：`list`、`deposit`、`withdraw`、`demolish`、`bags`、`take`、`dry`（在封装器里压干粮：生物质 1→0.6 kg，500 kJ/kg）、`grid`/`grid_in`/`grid_out`（电网，`grid_in` 电进电池＝从电网取，`grid_out` 电出电池＝存进电网）。着陆舱用 `building: "pod"`；站点堆场用 `building: "site:<站点key>"`，要站在站点上（1,000 kg，堆场只列有东西的）；化学反应室的四个仓用 `building: "<房间id>:wetIn"` 这样的写法（干进/湿进/干出/湿出各 80 kg，干仓只收固体、湿仓只收液气）。施肥走 `genesis_fertilize`。 |

## 五、农业

| 工具 | 说明 |
| --- | --- |
| `genesis_site` | 在脚下建 1 km² 站点（一格最多 3 个；水面不行，冰盖可以，会自带 100 L 冰窖）。`kind` 自动判湿地/旱地。 |
| `genesis_plant` | 播种：`site`（或 `planter:<建筑id>`）+ 种子袋 id，`count` 可一次多种。站点当前温度（温室算过之后）不在这个物种的适应温区里会被直接拒绝。 |
| `genesis_flora` | 农场总览：站点气候、作物阶段/进度/健康、温室与种植盆状态；也用来建/收/施肥。 |
| `genesis_harvest` | 收一株或一片：大型作物一次收完，群落留接种量；收成进站点或值班仓库。 |
| `genesis_inspect` | 一株作物的全部细节：基因、有效温区、温湿肥、四维养分当前/阈值、生长因子拆解、剩余母星时、预计收成。 |
| `genesis_transplant` | 移栽：把进度 ≥15% 的作物挖回种子袋（基因不变，这株就没了）。 |
| `genesis_breed` | 留种：`mode: "self"`（300 kJ、0.2 时、3 粒，产量每代 −4%）/ `"cross"`（800 kJ、0.5 时、4 粒，需同物种另一株）。**一株一辈子只留一次**。 |
| `genesis_fertilize` | 施肥统一入口：`material` 取 `compost`（生物质堆肥）/ `ash`（草木灰）/ `fertilizer`（复合肥）/ `ammonia`（罐装液氨，传罐数）/ `algae`（藻肥，要 `colony`；蓝藻、硅藻、冰藻都能取，效力 100% / 50% / 30%）；`kg` 是公斤数，`site` 可选。不带 `material` 列出背包与缺哪一维。 |
| `genesis_remove` | 拔掉枯死/应激到 20% 以下的作物，腾出位置。 |

## 六、贸易与信用点

| 工具 | 说明 |
| --- | --- |
| `genesis_shop` | 商店：货架、当日价、限额、营业窗口；带 `sell` + `amount` 可卖货。商人不在就什么都不行。 |
| `genesis_buy` | 买：`kind` 取 `random_seed` `premium_seed` `cylinder` `chart` `tungsten` `energy_block` `charcoal` `dry_food` `fertilizer`（`kg`）。种子用 kJ，其余多用信用点；炭与干粮按公斤、每天各 20 kg。 |
| `genesis_survey` | 测绘：每颗行星的每个群系只认第一次，普通 1 份、难去的地方 2 份，50 信用点/份。在**非母星**行星测到新群系会额外带回 1 份异星生命样本（协议与再创世用，不在背包里）。 |
| `genesis_orders` | 商人的基因订单：接单、交货；只在开张时能做。 |

## 七、物流与自动化

| 工具 | 说明 |
| --- | --- |
| `genesis_route` | 仓储终端编排表：给容器（按槽位或 id）设优先级，数字越大越先被取，0 最低；不写进去的不动。 |
| `genesis_link` | 改机械臂线路：`inputs`（多个）/ `output`（一个）/ `items`（白名单，不传全搬）。臂展 5 km，每行星 20 座，成环只提醒不拦。 |
| `genesis_duty` | 改值班终端绑定：`habitat` / `store` / `sites`（≤6）。没有值班终端，人只吃饭不干活。 |
| `genesis_pipe` | 接/拆管路：泵只能接净化器；净化器只能接仓库、居所或着陆舱（`pod`）；抽氧提取器只能接居所或着陆舱。**动力泵**两个口：`input: true` 接进口（仓库/居所/着陆舱/产水设备），不传接出口。管长 5 km，不接就不产（动力泵要两头都接）。不传参数列出全部管路。 |

## 八、生命、协议与手册

| 工具 | 说明 |
| --- | --- |
| `genesis_protocol` | 唤醒清单：12 条三章；门槛只数前 11 条，第 12 条是结果。 |
| `genesis_wake` | 叫醒人类（前 11 条协议）：人从休眠舱出来，不传 `habitat` 就按空位分进各座居所（每座 20 人、只住 5–32℃）；传 `habitat`/`carrier` 只进那一座。休眠舱没人了或居所住满了会报错。叫醒成功后休眠损耗清零。 |
| `genesis_mutate` | 诱变：一袋种子 → 3–5 颗基因抖动的种子，需站在诱变室站点。 |
| `genesis_guide` | 教程：不带 `topic` 给目录；`start` `plan` `time` `power` `mine` `farm` `logistics` `trade` `upgrade` `life` `trouble`。 |
| `genesis_tools` | 这张表。`query` 可搜工具名或关键词。 |
