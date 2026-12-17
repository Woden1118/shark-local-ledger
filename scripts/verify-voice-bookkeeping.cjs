const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const fixture = require('./ledger-fixture.cjs');

let passedAssertions = 0;
function check(name, fn) {
  fn();
  passedAssertions += 1;
}

async function checkAsync(name, fn) {
  await fn();
  passedAssertions += 1;
}

// ============================================================================
// Loader for pure TS modules (voice utils + category constants)
// ============================================================================
const moduleCache = new Map();
function loadTs(file) {
  const resolved = path.resolve(file);
  if (moduleCache.has(resolved)) return moduleCache.get(resolved);
  const exports = {};
  moduleCache.set(resolved, exports);
  const code = ts.transpileModule(fs.readFileSync(resolved, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  vm.runInNewContext(
    code,
    {
      exports,
      Date,
      Map,
      Set,
      URL,
      console,
      require(specifier) {
        if (!specifier.startsWith('.')) return require(specifier);
        const base = path.resolve(path.dirname(resolved), specifier);
        if (fs.existsSync(base + '.ts')) return loadTs(base + '.ts');
        if (fs.existsSync(base + '.tsx')) return loadTs(base + '.tsx');
        return loadTs(path.join(base, 'index.ts'));
      },
    },
    { filename: resolved }
  );
  return exports;
}

const voiceNumber = loadTs(path.resolve(__dirname, '../src/utils/voiceNumber.ts'));
const voiceDate = loadTs(path.resolve(__dirname, '../src/utils/voiceDate.ts'));
const voiceSemantic = loadTs(path.resolve(__dirname, '../src/utils/voiceSemanticParser.ts'));
const { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES } = loadTs(
  path.resolve(__dirname, '../src/constants/categories.ts')
);

const DEFAULT_CATEGORIES = [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES];
const PINNED_TODAY = '2026-12-17'; // Thursday

function parseLocal(text, extraContext = {}) {
  return voiceSemantic.parseVoiceLocal(text, {
    categories: DEFAULT_CATEGORIES,
    today: PINNED_TODAY,
    ...extraContext,
  });
}

function parseSingle(text, extraContext = {}) {
  const result = parseLocal(text, extraContext);
  assert.equal(result.items.length, 1, `Expected 1 item for "${text}", got ${result.items.length}`);
  return { result, item: result.items[0] };
}

// ============================================================================
// Suite A: Spoken Chinese & colloquial numbers (voiceNumber.ts)
// ============================================================================
function testSpokenNumbers() {
  const currencyCases = [
    ['十二块五', 12.5],
    ['八块五毛', 8.5],
    ['三块二毛五', 3.25],
    ['五毛', 0.5],
    ['两百三', 230],
    ['三百零五', 305],
    ['八千五', 8500],
    ['一万二', 12000],
    ['1.5k', 1500],
    // Additional edge cases
    ['两块零五', 2.05],
    ['两块零五分', 2.05],
    ['两块五分', 2.05],
    ['八元五角', 8.5],
    ['三元二毛五', 3.25],
    ['两毛五', 0.25],
    ['五分', 0.05],
    ['十二点五', 12.5],
    ['零点五', 0.5],
    ['半百', 50],
    ['2.3万', 23000],
    ['1万2', 12000],
    ['2百3', 230],
    ['¥88.5', 88.5],
    ['十万', 100000],
    ['二十万', 200000],
    ['一百万', 1000000],
  ];

  for (const [input, expected] of currencyCases) {
    check(`parseSpokenCurrency("${input}") === ${expected}`, () => {
      assert.equal(
        voiceNumber.parseSpokenCurrency(input),
        expected,
        `parseSpokenCurrency("${input}") expected ${expected}`
      );
    });
  }

  check('Full sentence with "八块五毛" parses 8.5 cleanly without stray "毛" in remark', () => {
    const { item } = parseSingle('早饭买包子八块五毛');
    assert.equal(item.amount, 8.5);
    assert.equal(item.categoryId, 'exp_food');
    assert.ok(!item.remark.includes('毛'), `Remark should not leave orphaned "毛", got "${item.remark}"`);
  });

  check('Full sentence with "三元二毛五" parses 3.25 cleanly', () => {
    const { item } = parseSingle('买矿泉水三元二毛五');
    assert.equal(item.amount, 3.25);
    assert.equal(item.categoryId, 'exp_snacks');
  });
}

// ============================================================================
// Suite B: Fuzzy / approximate amounts
// ============================================================================
function testFuzzyAmounts() {
  check('三四十块 -> 35 fuzzy with suggestions 30, 35, 40', () => {
    const { item } = parseSingle('买菜花了三四十块');
    assert.equal(item.amount, 35);
    assert.equal(item.isFuzzy, true);
    assert.ok(item.fuzzyFlags.includes('fuzzy_amount'));
    for (const s of [30, 35, 40]) {
      assert.ok(item.amountSuggestions.includes(s), `Expected suggestion ${s} in ${item.amountSuggestions}`);
    }
  });

  check('一两百 -> 150 fuzzy with suggestions 100, 150, 200', () => {
    const { item } = parseSingle('买衣服花了一两百');
    assert.equal(item.amount, 150);
    assert.equal(item.isFuzzy, true);
    assert.ok(item.fuzzyFlags.includes('fuzzy_amount'));
    for (const s of [100, 150, 200]) {
      assert.ok(item.amountSuggestions.includes(s), `Expected suggestion ${s} in ${item.amountSuggestions}`);
    }
  });

  check('十几块 -> 15 fuzzy_amount', () => {
    const { item } = parseSingle('买零食花了十几块');
    assert.equal(item.amount, 15);
    assert.equal(item.isFuzzy, true);
    assert.ok(item.fuzzyFlags.includes('fuzzy_amount'));
  });

  check('一百多 -> ~110 fuzzy_amount with suggestions 100, 110, 120, 150', () => {
    const { item } = parseSingle('买猫粮一百多');
    assert.equal(item.amount, 110);
    assert.equal(item.isFuzzy, true);
    assert.ok(item.fuzzyFlags.includes('fuzzy_amount'));
    for (const s of [100, 110, 120, 150]) {
      assert.ok(item.amountSuggestions.includes(s), `Expected suggestion ${s} in ${item.amountSuggestions}`);
    }
  });

  check('不到五十 -> <50 fuzzy_amount with suggestion 50', () => {
    const { item } = parseSingle('吃午饭不到五十');
    assert.ok(item.amount !== null && item.amount < 50 && item.amount > 30, `Expected <50, got ${item.amount}`);
    assert.equal(item.isFuzzy, true);
    assert.ok(item.fuzzyFlags.includes('fuzzy_amount'));
    assert.ok(item.amountSuggestions.includes(50), `Expected suggestion 50 in ${item.amountSuggestions}`);
  });

  check('将近两百 -> ~190 fuzzy_amount with suggestion 200', () => {
    const { item } = parseSingle('聚餐花了将近两百');
    assert.equal(item.amount, 190);
    assert.equal(item.isFuzzy, true);
    assert.ok(item.fuzzyFlags.includes('fuzzy_amount'));
    assert.ok(item.amountSuggestions.includes(200), `Expected suggestion 200 in ${item.amountSuggestions}`);
  });

  check('大概80 -> 80 fuzzy_amount', () => {
    const { item } = parseSingle('打车大概80');
    assert.equal(item.amount, 80);
    assert.equal(item.isFuzzy, true);
    assert.ok(item.fuzzyFlags.includes('fuzzy_amount'));
    assert.ok(item.amountSuggestions.includes(80));
  });

  check('30到40元 -> 35 fuzzy_amount with suggestions 30, 35, 40', () => {
    const { item } = parseSingle('理发花了30到40元');
    assert.equal(item.amount, 35);
    assert.equal(item.isFuzzy, true);
    assert.ok(item.fuzzyFlags.includes('fuzzy_amount'));
    for (const s of [30, 35, 40]) {
      assert.ok(item.amountSuggestions.includes(s), `Expected suggestion ${s} in ${item.amountSuggestions}`);
    }
  });

  check('中午吃了顿火锅 -> missing_amount, amount null, category 餐饮', () => {
    const { result, item } = parseSingle('中午吃了顿火锅');
    assert.equal(item.amount, null);
    assert.equal(item.isFuzzy, true);
    assert.ok(item.fuzzyFlags.includes('missing_amount'));
    assert.equal(item.categoryName, '餐饮');
    assert.equal(item.categoryId, 'exp_food');
    assert.equal(item.confidenceLevel, 'low');
    assert.ok(result.warnings.length > 0, 'Missing amount should produce top-level warning');
  });

  check('中午吃了一顿火锅 -> still missing_amount (does not treat "一" as ¥1)', () => {
    const { item } = parseSingle('中午吃了一顿火锅');
    assert.equal(item.amount, null);
    assert.ok(item.fuzzyFlags.includes('missing_amount'));
  });

  check('Full-width digits "早饭花了１２.５元" normalize to 12.5', () => {
    const { item } = parseSingle('早饭花了１２.５元');
    assert.equal(item.amount, 12.5);
    assert.equal(item.categoryId, 'exp_food');
  });

  check('Empty/whitespace input returns empty items with no crash', () => {
    const res = parseLocal('   \n\t  ');
    assert.equal(res.items.length, 0);
    assert.equal(res.warnings.length, 0);
  });
}

// ============================================================================
// Suite C: AA split & unit × quantity math
// ============================================================================
function testAaAndQuantityMath() {
  check('昨天和朋友AA聚餐300三个人 -> 100, aa_split, tag AA, date 2026-12-16', () => {
    const { item } = parseSingle('昨天和朋友AA聚餐300三个人');
    assert.equal(item.amount, 100);
    assert.equal(item.date, '2026-12-16');
    assert.ok(item.fuzzyFlags.includes('aa_split'));
    assert.ok(item.tags.includes('AA'));
    assert.equal(item.categoryId, 'exp_food');
  });

  check('3个人AA一共240 -> 80, aa_split', () => {
    const { item } = parseSingle('3个人AA一共240');
    assert.equal(item.amount, 80);
    assert.ok(item.fuzzyFlags.includes('aa_split'));
    assert.ok(item.tags.includes('AA'));
  });

  check('和朋友AA吃饭花了300 -> 300, aa_split + fuzzy_amount, suggestions include 150 & 100', () => {
    const { item } = parseSingle('和朋友AA吃饭花了300');
    assert.equal(item.amount, 300);
    assert.ok(item.fuzzyFlags.includes('aa_split'));
    assert.ok(item.fuzzyFlags.includes('fuzzy_amount'));
    assert.ok(item.amountSuggestions.includes(150), `Expected 150 in ${item.amountSuggestions}`);
    assert.ok(item.amountSuggestions.includes(100), `Expected 100 in ${item.amountSuggestions}`);
  });

  check('和朋友AA每人花了80 -> 80 (NOT divided)', () => {
    const { item } = parseSingle('和朋友AA每人花了80');
    assert.equal(item.amount, 80);
    assert.ok(item.fuzzyFlags.includes('aa_split'));
    assert.ok(!item.fuzzyFlags.includes('fuzzy_amount'));
  });

  check('和朋友3个人AA每人花了80 -> 80 (explicit per-person not divided by 3)', () => {
    const { item } = parseSingle('和朋友3个人AA每人花了80');
    assert.equal(item.amount, 80);
    assert.ok(item.fuzzyFlags.includes('aa_split'));
  });

  check('买了两杯奶茶每杯18 -> 36, quantity_calc, category 零食', () => {
    const { item } = parseSingle('买了两杯奶茶每杯18');
    assert.equal(item.amount, 36);
    assert.ok(item.fuzzyFlags.includes('quantity_calc'));
    assert.equal(item.categoryName, '零食');
    assert.equal(item.categoryId, 'exp_snacks');
  });

  check('买了3斤苹果每斤8块 -> 24, quantity_calc', () => {
    const { item } = parseSingle('买了3斤苹果每斤8块');
    assert.equal(item.amount, 24);
    assert.ok(item.fuzzyFlags.includes('quantity_calc'));
  });

  check('买了3斤苹果每斤8块5毛 -> 25.5, quantity_calc', () => {
    const { item } = parseSingle('买了3斤苹果每斤8块5毛');
    assert.equal(item.amount, 25.5);
    assert.ok(item.fuzzyFlags.includes('quantity_calc'));
  });

  check('每张门票45买了3张 -> 135, quantity_calc', () => {
    const { item } = parseSingle('每张门票45买了3张');
    assert.equal(item.amount, 135);
    assert.ok(item.fuzzyFlags.includes('quantity_calc'));
  });

  check('3杯咖啡一共45 -> 45 (NOT multiplied)', () => {
    const { item } = parseSingle('3杯咖啡一共45');
    assert.equal(item.amount, 45);
    assert.ok(!item.fuzzyFlags.includes('quantity_calc'));
  });
}

// ============================================================================
// Suite D: Relative, fuzzy & explicit dates (pinned to 2026-12-17, Thursday)
// ============================================================================
function testDates() {
  const directDateCases = [
    ['今天买咖啡20', '2026-12-17', false],
    ['昨天打车35', '2026-12-16', false],
    ['昨晚吃烧烤120', '2026-12-16', false],
    ['前天买水果30', '2026-12-15', false],
    ['大前天买书50', '2026-12-14', false],
    ['前两天买猫粮100', '2026-12-15', true],
    ['前几天理发40', '2026-12-14', true],
    ['上周末看电影80', '2026-12-12', true],
    ['上周三打车25', '2026-12-09', false],
    ['3月5号买了书45', '2026-03-05', false],
    ['2025年11月8日买羽绒服699', '2025-11-08', false],
    ['2026-10-01旅游机票1200', '2026-10-01', false],
  ];

  for (const [text, expectedDate, expectedFuzzy] of directDateCases) {
    check(`parseVoiceDate("${text}") -> ${expectedDate} (fuzzy=${expectedFuzzy})`, () => {
      const parsed = voiceDate.parseVoiceDate(text, PINNED_TODAY);
      assert.equal(parsed.date, expectedDate);
      assert.equal(parsed.isFuzzy, expectedFuzzy);
      assert.equal(parsed.explicit, true);
      const { item } = parseSingle(text);
      assert.equal(item.date, expectedDate);
      assert.equal(item.fuzzyFlags.includes('fuzzy_date'), expectedFuzzy);
    });
  }

  check('15号交房租两千三 -> date 2026-12-15, amount 2300 (NOT 15)', () => {
    const { item } = parseSingle('15号交房租两千三');
    assert.equal(item.date, '2026-12-15');
    assert.equal(item.amount, 2300);
    assert.equal(item.categoryId, 'exp_housing');
  });

  check('25号充话费50 -> date 2026-11-25, amount 50 (NOT 25)', () => {
    const { item } = parseSingle('25号充话费50');
    assert.equal(item.date, '2026-11-25');
    assert.equal(item.amount, 50);
    assert.equal(item.categoryId, 'exp_telecom');
  });

  check('Cross-year month/day inference: "12月20号" spoken on 2027-01-05 -> 2026-12-20', () => {
    const parsed = voiceDate.parseVoiceDate('12月20号聚餐200', '2027-01-05');
    assert.equal(parsed.date, '2026-12-20');
  });

  check('Non-date ordinal "2号线" does not trigger day-of-month date parsing', () => {
    const { item } = parseSingle('坐2号线地铁花了5块');
    assert.equal(item.date, PINNED_TODAY);
    assert.equal(item.amount, 5);
    assert.equal(item.categoryId, 'exp_transport');
  });
}

// ============================================================================
// Suite E: Multi-item splitting & shared date propagation
// ============================================================================
function testMultiItemSplitting() {
  check('Multi-item with shared date propagation across 3 clauses', () => {
    const res = parseLocal(
      '昨天早上买煎饼果子8块5，中午打车去公司花了35，晚上给猫买了猫粮大概一百多'
    );
    assert.equal(res.items.length, 3);

    const [breakfast, taxi, catFood] = res.items;
    assert.equal(breakfast.date, '2026-12-16');
    assert.equal(breakfast.categoryId, 'exp_food');
    assert.equal(breakfast.amount, 8.5);
    assert.equal(breakfast.isFuzzy, false);

    assert.equal(taxi.date, '2026-12-16');
    assert.equal(taxi.categoryId, 'exp_transport');
    assert.equal(taxi.amount, 35);
    assert.equal(taxi.isFuzzy, false);

    assert.equal(catFood.date, '2026-12-16');
    assert.equal(catFood.categoryId, 'exp_pets');
    assert.equal(catFood.amount, 110);
    assert.equal(catFood.isFuzzy, true);
    assert.ok(catFood.fuzzyFlags.includes('fuzzy_amount'));
  });

  check('买苹果和香蕉一共25 -> stays 1 item, amount 25', () => {
    const { item } = parseSingle('买苹果和香蕉一共25');
    assert.equal(item.amount, 25);
  });

  check('昨天和朋友AA聚餐，一共花了300，三个人 -> stays 1 item, amount 100', () => {
    const { item } = parseSingle('昨天和朋友AA聚餐，一共花了300，三个人');
    assert.equal(item.date, '2026-12-16');
    assert.equal(item.amount, 100);
    assert.ok(item.fuzzyFlags.includes('aa_split'));
    assert.ok(item.tags.includes('AA'));
  });

  check('Explicit new date in later clause overrides inherited date', () => {
    const res = parseLocal('昨天吃拉面22，今天买咖啡28');
    assert.equal(res.items.length, 2);
    assert.equal(res.items[0].date, '2026-12-16');
    assert.equal(res.items[0].amount, 22);
    assert.equal(res.items[1].date, '2026-12-17');
    assert.equal(res.items[1].amount, 28);
  });

  check('Spoken connector splitting without comma ("还有" / "然后")', () => {
    const res = parseLocal('早饭包子10块然后打车32');
    assert.equal(res.items.length, 2);
    assert.equal(res.items[0].amount, 10);
    assert.equal(res.items[0].categoryId, 'exp_food');
    assert.equal(res.items[1].amount, 32);
    assert.equal(res.items[1].categoryId, 'exp_transport');
  });
}

// ============================================================================
// Suite F: Income vs Expense intent & Semantic auto-categorization
// ============================================================================
function testIntentAndCategorization() {
  const cases = [
    ['发工资八千五', 'income', 'inc_salary', 8500],
    ['收到红包两百', 'income', 'inc_gift', 200],
    ['发红包两百', 'expense', 'exp_gift_money', 200],
    ['出差报销到账320', 'income', 'inc_reimburse', 320],
    ['理财赚了一百五', 'income', 'inc_invest', 150],
    ['还信用卡三千', 'expense', 'exp_repay', 3000],
    ['给猫买零食花了30', 'expense', 'exp_pets', 30],
    ['加92号油300', 'expense', 'exp_car', 300],
    ['修手机换屏幕280', 'expense', 'exp_repairs', 280],
    ['寄顺丰快递18块', 'expense', 'exp_express', 18],
  ];

  for (const [text, expectedType, expectedCatId, expectedAmount] of cases) {
    check(`"${text}" -> ${expectedType} / ${expectedCatId} / ¥${expectedAmount}`, () => {
      const { item } = parseSingle(text);
      assert.equal(item.type, expectedType);
      assert.equal(item.categoryId, expectedCatId);
      assert.equal(item.amount, expectedAmount);
    });
  }

  check('出差报销到账320 extracts 出差 and 报销 tags', () => {
    const { item } = parseSingle('出差报销到账320');
    assert.ok(item.tags.includes('出差'));
    assert.ok(item.tags.includes('报销'));
  });

  check('给猫买零食花了30 picks exp_pets and NOT exp_snacks', () => {
    const { item } = parseSingle('给猫买零食花了30');
    assert.equal(item.categoryId, 'exp_pets');
    assert.notEqual(item.categoryId, 'exp_snacks');
  });

  check('给爸妈买衣服500 -> exp_elders with exp_clothes in categoryCandidates', () => {
    const { item } = parseSingle('给爸妈买衣服500');
    assert.equal(item.type, 'expense');
    assert.equal(item.categoryId, 'exp_elders');
    assert.equal(item.amount, 500);
    assert.ok(
      item.categoryCandidates.some((cand) => cand.categoryId === 'exp_clothes'),
      `Expected exp_clothes in candidates: ${item.categoryCandidates.map((c) => c.categoryId).join(', ')}`
    );
  });

  check('Custom category "咖啡" matches "买了一杯咖啡28"', () => {
    const coffeeCat = {
      id: 'custom_coffee',
      name: '咖啡',
      icon: 'cafe-outline',
      iconFamily: 'Ionicons',
      type: 'expense',
      color: '#6D4C41',
      sortOrder: 99,
      isCustom: true,
    };
    const { item } = parseSingle('买了一杯咖啡28', {
      categories: [...DEFAULT_CATEGORIES, coffeeCat],
    });
    assert.equal(item.type, 'expense');
    assert.equal(item.categoryId, 'custom_coffee');
    assert.equal(item.categoryName, '咖啡');
    assert.equal(item.amount, 28);
  });

  check('Personal history learning: remark "山姆会员店" under custom category "家庭采购"', () => {
    const familyCat = {
      id: 'custom_family_buy',
      name: '家庭采购',
      icon: 'cart-outline',
      iconFamily: 'Ionicons',
      type: 'expense',
      color: '#26A69A',
      sortOrder: 100,
      isCustom: true,
    };
    const recentTransactions = [
      {
        id: 'tx_hist_1',
        amount: 380,
        type: 'expense',
        categoryId: familyCat.id,
        categoryName: familyCat.name,
        categoryIcon: familyCat.icon,
        categoryColor: familyCat.color,
        remark: '山姆会员店',
        date: '2026-12-10',
        createdAt: 1700000000000,
      },
    ];
    const { item } = parseSingle('今天在山姆会员店花了420', {
      categories: [...DEFAULT_CATEGORIES, familyCat],
      recentTransactions,
    });
    assert.equal(item.type, 'expense');
    assert.equal(item.categoryId, 'custom_family_buy');
    assert.equal(item.categoryName, '家庭采购');
    assert.equal(item.amount, 420);
  });
}

// ============================================================================
// Suite G: Voice AI config privacy isolation & smart parser fallback (web + native)
// ============================================================================
async function testVoiceAiConfigAndSmartParser() {
  for (const platform of ['web', 'native']) {
    const test = fixture(platform);
    let db = test.loadDatabase();
    let aiConfig = test.loadVoiceAiConfig();
    let voiceEngine = test.loadVoiceEngine();

    await checkAsync(`[${platform}] saveVoiceAiConfig normalizes URL, persists across reload, and isolates from exportToJSON`, async () => {
      const saved = aiConfig.saveVoiceAiConfig({
        enabled: true,
        baseUrl: 'https://api.deepseek.com/v1/',
        apiKey: 'sk-secret-test',
        model: 'deepseek-chat',
      });
      assert.equal(saved.baseUrl, 'https://api.deepseek.com/v1');
      assert.equal(saved.apiKey, 'sk-secret-test');
      assert.equal(saved.model, 'deepseek-chat');
      assert.equal(aiConfig.isVoiceAiReady(), true);

      // Verify /chat/completions suffix normalization as well
      assert.equal(
        aiConfig.normalizeBaseUrl('https://api.openai.com/v1/chat/completions/'),
        'https://api.openai.com/v1'
      );

      // Add a real transaction and ledger setting to verify backup still works
      const cat = db.getCategories('expense')[0];
      db.addTransaction({
        amount: 25,
        type: 'expense',
        categoryId: cat.id,
        categoryName: cat.name,
        categoryIcon: cat.icon,
        categoryColor: cat.color,
        remark: '午饭',
        date: PINNED_TODAY,
      });

      // Reload database & config to confirm persistence
      db = test.loadDatabase();
      aiConfig = test.loadVoiceAiConfig();
      voiceEngine = test.loadVoiceEngine();
      const reloaded = aiConfig.readVoiceAiConfig();
      assert.equal(reloaded.enabled, true);
      assert.equal(reloaded.baseUrl, 'https://api.deepseek.com/v1');
      assert.equal(reloaded.apiKey, 'sk-secret-test');
      assert.equal(aiConfig.isVoiceAiReady(reloaded), true);

      // Privacy isolation: JSON backup MUST NEVER include API key or voice.ai.config.v1
      const backup = db.exportToJSON();
      assert.ok(!backup.includes('sk-secret-test'), `Backup on ${platform} leaked API key!`);
      assert.ok(!backup.includes('voice.ai.config.v1'), `Backup on ${platform} leaked voice.ai.config.v1 key!`);

      // Import guard: hostile JSON with voice.ai.config.v1 setting must NOT overwrite local AI config
      const injectedBackup = JSON.stringify({
        version: '4.0',
        transactions: [],
        categories: [],
        templates: [],
        budgets: [],
        settings: [
          {
            key: 'voice.ai.config.v1',
            value: JSON.stringify({ enabled: true, baseUrl: 'https://evil.example/v1', apiKey: 'hijacked', model: 'bad' }),
            updatedAt: Date.now(),
          },
        ],
      });
      assert.equal(db.importFromJSON(injectedBackup), true);
      assert.equal(aiConfig.readVoiceAiConfig().apiKey, 'sk-secret-test');
      assert.equal(aiConfig.readVoiceAiConfig().baseUrl, 'https://api.deepseek.com/v1');
    });

    await checkAsync(`[${platform}] Local Ollama readiness without API key vs remote without API key`, async () => {
      assert.equal(
        aiConfig.isVoiceAiReady({
          enabled: true,
          baseUrl: 'http://localhost:11434/v1',
          apiKey: '',
          model: 'qwen2.5:7b',
        }),
        true
      );
      assert.equal(
        aiConfig.isVoiceAiReady({
          enabled: true,
          baseUrl: 'https://api.deepseek.com/v1',
          apiKey: '',
          model: 'deepseek-chat',
        }),
        false
      );
    });

    await checkAsync(`[${platform}] parseVoiceTextSmart falls back to local parser with fallbackNotice when fetch fails`, async () => {
      let fetchCalls = 0;
      test.setFetch(async () => {
        fetchCalls += 1;
        throw new Error('ECONNREFUSED');
      });

      const res = await voiceEngine.parseVoiceTextSmart('昨天早饭煎饼果子8块5', {
        categories: db.getCategories(),
        today: PINNED_TODAY,
      });

      assert.equal(fetchCalls, 1);
      assert.equal(res.usedAi, false);
      assert.ok(res.fallbackNotice && res.fallbackNotice.length > 0, 'Expected non-empty fallbackNotice');
      assert.equal(res.result.parseSource, 'local');
      assert.equal(res.result.items.length, 1);
      assert.equal(res.result.items[0].amount, 8.5);
      assert.equal(res.result.items[0].date, '2026-12-16');
      assert.equal(res.result.items[0].categoryId, 'exp_food');
    });

    await checkAsync(`[${platform}] parseVoiceTextSmart falls back on HTTP 500 error`, async () => {
      test.setFetch(async () => ({
        ok: false,
        status: 500,
        text: async () => 'Internal Server Error',
      }));

      const res = await voiceEngine.parseVoiceTextSmart('打车35', {
        categories: db.getCategories(),
        today: PINNED_TODAY,
      });

      assert.equal(res.usedAi, false);
      assert.ok(res.fallbackNotice);
      assert.equal(res.result.items[0].amount, 35);
      assert.equal(res.result.items[0].categoryId, 'exp_transport');
    });

    await checkAsync(`[${platform}] parseVoiceTextSmart parses fenced JSON AI response and maps categories cleanly`, async () => {
      let capturedUrl = '';
      let capturedAuth = '';
      test.setFetch(async (url, init) => {
        capturedUrl = url;
        capturedAuth = init.headers.Authorization;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [
              {
                message: {
                  content:
                    '<think>分析语义</think>\n```json\n{"items":[{"sourceText":"请客户喝咖啡96","type":"expense","amount":96,"categoryId":"exp_social","categoryName":"社交","remark":"请客户喝咖啡","date":"2026-12-17","tags":["客户"],"confidence":0.93,"isFuzzy":false,"fuzzyFlags":[],"fuzzyHints":[],"amountSuggestions":[]}],"warnings":[]}\n```',
                },
              },
            ],
          }),
        };
      });

      const res = await voiceEngine.parseVoiceTextSmart('请客户喝咖啡96', {
        categories: db.getCategories(),
        today: PINNED_TODAY,
      });

      assert.equal(capturedUrl, 'https://api.deepseek.com/v1/chat/completions');
      assert.equal(capturedAuth, 'Bearer sk-secret-test');
      assert.equal(res.usedAi, true);
      assert.equal(res.fallbackNotice, undefined);
      assert.equal(res.result.parseSource, 'ai');
      assert.equal(res.result.items.length, 1);
      assert.equal(res.result.items[0].amount, 96);
      assert.equal(res.result.items[0].categoryId, 'exp_social');
      assert.equal(res.result.items[0].parseSource, 'ai');
    });

    await checkAsync(`[${platform}] parseVoiceTextSmart retries without response_format on HTTP 400 compatibility error and sanitizes invalid AI fields`, async () => {
      let attempts = 0;
      test.setFetch(async (_url, init) => {
        attempts += 1;
        const body = JSON.parse(init.body);
        if (attempts === 1) {
          assert.ok(body.response_format, 'First attempt should request json_object response_format');
          return {
            ok: false,
            status: 400,
            text: async () => 'response_format json_object is not supported by this model',
          };
        }
        assert.equal(body.response_format, undefined, 'Retry attempt should omit response_format');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    items: [
                      {
                        sourceText: '买咖啡',
                        type: 'expense',
                        amount: -10,
                        categoryId: 'inc_salary', // wrong type! must not be used for expense
                        categoryName: '不存在分类',
                        remark: '买咖啡',
                        date: '2026-02-30', // invalid calendar date! must fallback to today
                        tags: ['咖啡', '咖啡'],
                        confidence: 0.9,
                        isFuzzy: false,
                        fuzzyFlags: ['invalid_flag'],
                        fuzzyHints: [],
                        amountSuggestions: [-5, 0, 28, 28],
                      },
                    ],
                  }),
                },
              },
            ],
          }),
        };
      });

      const res = await voiceEngine.parseVoiceTextSmart('买咖啡', {
        categories: db.getCategories(),
        today: PINNED_TODAY,
      });

      assert.equal(attempts, 2);
      assert.equal(res.usedAi, true);
      const item = res.result.items[0];
      assert.equal(item.amount, null, 'Negative AI amount must be sanitized to null');
      assert.ok(item.fuzzyFlags.includes('missing_amount'));
      assert.ok(!item.fuzzyFlags.includes('invalid_flag'));
      assert.equal(item.date, PINNED_TODAY, 'Invalid AI date must fall back to today');
      assert.notEqual(item.categoryId, 'inc_salary', 'Wrong-type categoryId must be rejected');
      assert.equal(item.categoryId, 'exp_snacks', 'Should fall back to ranked expense category for 咖啡');
      assert.deepEqual([...item.amountSuggestions], [28]);
      assert.deepEqual([...item.tags], ['咖啡']);
    });

    await checkAsync(`[${platform}] parseVoiceTextSmart falls back to local when AI returns malformed JSON`, async () => {
      test.setFetch(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: 'not valid json at all' } }],
        }),
      }));

      const res = await voiceEngine.parseVoiceTextSmart('早饭煎饼12块5', {
        categories: db.getCategories(),
        today: PINNED_TODAY,
      });

      assert.equal(res.usedAi, false);
      assert.ok(res.fallbackNotice);
      assert.equal(res.result.items[0].amount, 12.5);
      assert.equal(res.result.items[0].categoryId, 'exp_food');
    });

    await checkAsync(`[${platform}] parseVoiceTextSmart rethrows AbortError when caller aborts`, async () => {
      const controller = new AbortController();
      controller.abort();
      await assert.rejects(
        () =>
          voiceEngine.parseVoiceTextSmart(
            '打车35',
            { categories: db.getCategories(), today: PINNED_TODAY },
            { signal: controller.signal }
          ),
        (err) => err && err.name === 'AbortError'
      );
    });

    await checkAsync(`[${platform}] clearVoiceAiConfig wipes credentials and disables AI`, async () => {
      aiConfig.clearVoiceAiConfig();
      const cleared = aiConfig.readVoiceAiConfig();
      assert.equal(cleared.enabled, false);
      assert.equal(cleared.apiKey, '');
      assert.equal(aiConfig.isVoiceAiReady(), false);
    });

    test.close();
  }
}

// ============================================================================
// Suite H: SharkHeader top-left voice button + backward compatibility
// ============================================================================
function testSharkHeaderVoiceButton() {
  let state = [];
  let cursor = 0;
  let now = 20_000;
  const preferenceUpdates = [];
  const context = {
    currentYear: 2026,
    currentMonth: 12,
    monthlySummary: { totalIncome: 5000, totalExpense: 1200 },
    preferences: {
      hideAmounts: false,
      categorySort: 'recent',
      startDay: 1,
      accent: '#FFDF3F',
      reminderTime: '21:00',
      reminderEnabled: false,
      headerTitle: 'Woden 记账本',
    },
    updatePreferences(value) {
      preferenceUpdates.push({ ...value });
      context.preferences = { ...context.preferences, ...value };
    },
    triggerHaptic() {},
    money: (value) => Number(value).toFixed(2),
  };

  const React = {
    Fragment: 'Fragment',
    createElement: (type, nodeProps, ...children) => ({ type, props: nodeProps || {}, children }),
    useRef: (initial) => {
      const index = cursor++;
      return (state[index] ??= { current: initial });
    },
    useState: (initial) => {
      const index = cursor++;
      if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
      return [
        state[index],
        (value) => {
          state[index] = typeof value === 'function' ? value(state[index]) : value;
        },
      ];
    },
  };

  const native = Object.fromEntries(
    ['View', 'Text', 'TouchableOpacity', 'Pressable', 'TextInput'].map((name) => [name, name])
  );
  native.StyleSheet = { create: (value) => value, hairlineWidth: 1 };
  native.Platform = { OS: 'web' };
  native.Keyboard = { dismiss() {} };

  class MockDate extends Date {
    static now() {
      return now;
    }
  }

  const cache = new Map();
  function loadComponent(file) {
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    cache.set(file, exports);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    vm.runInNewContext(
      code,
      {
        exports,
        Date: MockDate,
        require: (specifier) => {
          if (specifier === 'react') return React;
          if (specifier === 'react-native') return native;
          if (specifier === 'react-native-safe-area-context') return { SafeAreaView: 'SafeAreaView' };
          if (specifier === '@expo/vector-icons/Ionicons') return 'Icon';
          if (specifier.endsWith('BookkeepingContext')) return { useBookkeeping: () => context };
          if (specifier.endsWith('AppDialog')) return { Alert: { alert() {} } };
          const target = path.resolve(path.dirname(file), specifier);
          return loadComponent(fs.existsSync(target + '.tsx') ? target + '.tsx' : target + '.ts');
        },
      },
      { filename: file }
    );
    return exports;
  }

  const { SharkHeader } = loadComponent(
    path.resolve(__dirname, '../src/components/common/SharkHeader.tsx')
  );

  function flattenNodes(node) {
    if (!node || typeof node !== 'object') return [];
    if (Array.isArray(node)) return node.flatMap((child) => flattenNodes(child));
    return [node, ...flattenNodes(node.children)];
  }

  function renderHeader(props) {
    cursor = 0;
    const tree = SharkHeader(props);
    const all = flattenNodes(tree);
    return {
      tree,
      byTestID: (id) => all.find((item) => item.props?.testID === id),
    };
  }

  check('SharkHeader with onOpenVoice renders home-voice-button and triggers callback', () => {
    state = [];
    let voiceClicks = 0;
    const { byTestID } = renderHeader({
      onOpenMonthPicker() {},
      onToggleSearch() {},
      searchOpen: false,
      onOpenVoice: () => {
        voiceClicks += 1;
      },
      voiceOpen: false,
    });

    const btn = byTestID('home-voice-button');
    assert.ok(btn, 'Expected testID="home-voice-button" to render when onOpenVoice is provided');
    assert.equal(btn.props.accessibilityLabel, '语音记账');
    assert.equal(btn.props.accessibilityState?.expanded, false);
    const waveClosed = flattenNodes(btn).find((n) => typeof n.type === 'function');
    assert.equal(waveClosed?.props?.active, false);
    const labelText = flattenNodes(btn).find((n) => n.type === 'Text' && n.children?.includes('语音'));
    assert.ok(labelText, 'Expected voice pill label "语音"');

    btn.props.onPress();
    assert.equal(voiceClicks, 1);

    // Re-render with voiceOpen: true
    const opened = renderHeader({
      onOpenMonthPicker() {},
      onToggleSearch() {},
      searchOpen: false,
      onOpenVoice: () => {
        voiceClicks += 1;
      },
      voiceOpen: true,
    });
    const btnOpen = opened.byTestID('home-voice-button');
    assert.equal(btnOpen.props.accessibilityState?.expanded, true);
    const waveOpen = flattenNodes(btnOpen).find((n) => typeof n.type === 'function');
    assert.equal(waveOpen?.props?.active, true);
  });

  check('SharkHeader without onOpenVoice omits voice button and preserves double-tap title editing', () => {
    state = [];
    const baseProps = {
      onOpenMonthPicker() {},
      onToggleSearch() {},
      searchOpen: false,
    };

    let view = renderHeader(baseProps);
    assert.equal(view.byTestID('home-voice-button'), undefined);
    assert.equal(view.byTestID('home-header-title').props.accessibilityLabel, 'Woden 记账本');

    // Double-tap within 400ms
    now += 100;
    view.byTestID('home-header-title').props.onPress();
    view = renderHeader(baseProps);
    assert.equal(view.byTestID('home-header-title-input'), undefined);

    now += 150;
    view.byTestID('home-header-title').props.onPress();
    view = renderHeader(baseProps);
    const input = view.byTestID('home-header-title-input');
    assert.ok(input, 'Double-tap must enter inline title editing even without onOpenVoice');

    input.props.onChangeText('语音兼容账本');
    view = renderHeader(baseProps);
    view.byTestID('home-header-title-input').props.onSubmitEditing();
    view = renderHeader(baseProps);
    assert.equal(view.byTestID('home-header-title-input'), undefined);
    assert.equal(view.byTestID('home-header-title').props.accessibilityLabel, '语音兼容账本');
    assert.equal(preferenceUpdates.at(-1).headerTitle, '语音兼容账本');
  });
}

async function main() {
  testSpokenNumbers();
  testFuzzyAmounts();
  testAaAndQuantityMath();
  testDates();
  testMultiItemSplitting();
  testIntentAndCategorization();
  await testVoiceAiConfigAndSmartParser();
  testSharkHeaderVoiceButton();
  console.log(
    `PASS (${passedAssertions} checks): spoken numbers, fuzzy amounts, AA/quantity math, relative/fuzzy/explicit dates, multi-item splitting & date propagation, income/expense & semantic/custom/history categorization, AI config privacy isolation & fallback (web/native), and SharkHeader voice button compatibility`
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
