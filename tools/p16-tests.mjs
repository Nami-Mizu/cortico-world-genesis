import { readFileSync, writeFileSync } from 'node:fs';

const pkg = 'C:/Users/Varme/Documents/deepseek-harness/default-workspace/_dev/packages/cortico-world-genesis/src';
const proto = 'C:/Users/Varme/Documents/deepseek-harness/default-workspace/_dev/projects/genesis/src';

// 1. sync the three changed sources into the prototype
for (const file of ['game.ts', 'trade.ts', 'flora.ts']) {
  const text = readFileSync(`${pkg}/${file}`, 'utf8');
  writeFileSync(`${proto}/${file}`, text);
}

// 2. append the 1.6.0 assertions before the final summary log
const testPath = 'C:/Users/Varme/Documents/deepseek-harness/default-workspace/_dev/projects/genesis/tests/run.ts';
const src = readFileSync(testPath, 'utf8');
if (src.includes('mining leaves slag and a scar')) {
  console.log('already present');
  process.exit(0);
}
const block = `
// ---- 1.6.0：采掘的代价、尾矿与交易终端 ----
{
  const sys = createSystem({ ...SPEC, seed: 4242 });
  const clockA = { ms: NOW };
  const base = startGame(sys, { starName: '长庚', homeName: '栖原' }, clockA.ms);
  // 找一格高海拔陆地，放矿机
  const surface = sys.planets[base.homePlanetIndex - 1].surface;
  assert.equal(surface.kind, 'terrestrial');
  let spot = null;
  for (let i = 0; i < surface.grid.lat && !spot; i += 1) {
    for (let j = 0; j < surface.grid.lon; j += 1) {
      if ((surface.biome[i][j] ?? 0) !== 0 && (surface.elevationM[i][j] ?? 0) >= 1200 && (surface.tungsten[i][j] ?? 0) > 50) {
        spot = cellCenter(surface, i, j);
        break;
      }
    }
  }
  assert.ok(spot, 'a high ore cell exists');
  const site = foundSite(sys, { ...base, tungsten: 100, energyKj: 5_000_000 }, spot.latDeg, spot.lonDeg, clockA.ms);
  const built = buildStructure(sys, site.state, 'miner', site.state.sites[0].key, clockA.ms);
  const mined = advanceMiners(sys, built.state, clockA.ms + 3 * built.state.msPerPlanetHour);
  const cell = cellIndexFor(spot.latDeg, spot.lonDeg);
  const pile = mined.siteStores[site.state.sites[0].key] ?? {};
  assert.ok((mined.tungsten ?? 0) > 100, 'the miner produced tungsten');
  assert.ok((pile.slag ?? 0) > 0, 'mining leaves slag');
  assert.ok(scarAt(sys, mined, 1, cell.i, cell.j) > 0, 'mining leaves a scar');
  // 疤压肥力：同格 climate 肥力应当低于无疤时
  const scarred = scarAt(sys, mined, 1, cell.i, cell.j);
  assert.ok(scarred > 0 && scarred < 1, 'scar is partial');
  // 尾矿堆满矿机停
  const full = { ...mined, siteStores: { ...mined.siteStores, [site.state.sites[0].key]: { slag: 500 } } };
  const idle = advanceMiners(sys, full, clockA.ms + 6 * full.msPerPlanetHour);
  assert.equal(idle.tungsten, full.tungsten, 'a full slag pile stops the miner');
  // 交易终端：连着无人机，每天自动清一次尾矿、净价 0
  const term = buildStructure(sys, { ...mined, tungsten: 100, energyKj: 5_000_000 }, 'terminal', site.state.sites[0].key, clockA.ms);
  const drone = buildStructure(sys, term.state, 'drone_cluster', site.state.sites[0].key, clockA.ms, term.state.structures[0].id);
  const withStock = {
    ...drone.state,
    stores: { ...drone.state.stores, [term.state.structures[0].id]: { slag: 40 } },
  };
  // 拨到商人开张后的第一个整点
  const dayStart = Math.ceil(nowPlanetHours(withStock, clockA.ms) / 24) * 24;
  const at = clockA.ms + (dayStart + 12.5 - nowPlanetHours(withStock, clockA.ms)) * withStock.msPerPlanetHour;
  const traded = advanceTerminals(sys, withStock, at);
  assert.equal(traded.credits, withStock.credits, 'slag trades at net zero');
  assert.ok((traded.stores[term.state.structures[0].id].slag ?? 0) < 40, 'the terminal cleared some slag');
}
`;
const anchor = src.lastIndexOf('console.log');
if (anchor < 0) throw new Error('no summary anchor');
const head = src.slice(0, anchor);
const tail = src.slice(anchor);
writeFileSync(testPath, `${head}${block}\n${tail}`);
console.log('inserted');
