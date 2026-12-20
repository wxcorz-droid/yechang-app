/* 夜唱手记 · 网页版数据层
 * 与小程序 utils/records.js + utils/stats.js + utils/tree.js 保持一致的算法
 * 数据只存本机 localStorage，不联网、不上传
 */

const RECORD_KEY = 'yechang_records_v1';
const PROFILE_KEY = 'yechang_profile_v1';
const SETTINGS_KEY = 'yechang_settings_v1';

const DEFAULT_PROFILE = {
    stageName: '',
    baseSalary: 14000,
    // 一朵花多少钱（基础礼物，按朵计）
    flowerPrice: 20,
    threshold: 30000,
    lowRate: 20,
    tier2: 50000,
    tier2Rate: 40,
    tier3: 80000,
    tier3Rate: 50,
    tier4Rate: 60,
    theme: 'mint',
};

/* ---------- 礼物类型 ----------
 * 除小费外，所有礼物都计入业绩（营业额）
 * unit: 'count' 表示按个数算（数量 × 单价），'money' 表示直接填金额
 */
const GIFT_TYPES = [
    { key: 'flower', name: '花', short: '花', price: 20, unit: 'count', icon: '🌼' },
    { key: 'bouquet', name: '捧花', short: '捧花', price: 520, unit: 'count', icon: '💐' },
    { key: 'song', name: '点歌', short: '点歌', price: 1314, unit: 'count', icon: '🎵' },
    { key: 'goldSong', name: '金牌点歌', short: '金牌', price: 3888, unit: 'count', icon: '🏅' },
    { key: 'wings', name: '翅膀', short: '翅膀', price: 8888, unit: 'count', icon: '🪽' },
    { key: 'other', name: '其他', short: '其他', price: 0, unit: 'money', icon: '✨' },
];

// 按 key 取礼物定义
function giftOf(key) {
    for (let i = 0; i < GIFT_TYPES.length; i += 1) {
        if (GIFT_TYPES[i].key === key) { return GIFT_TYPES[i]; }
    }
    return null;
}

// 一条记录里某个礼物的数量
function giftCountOf(record, key) {
    if (!record) { return 0; }
    // 兼容旧数据：老记录只有 flowerCount
    if (key === 'flower') {
        if (record.gifts && record.gifts.flower !== undefined) {
            return toNumber(record.gifts.flower);
        }
        return toNumber(record.flowerCount);
    }
    if (record.gifts) { return toNumber(record.gifts[key]); }
    return 0;
}

// 一条记录里某个礼物的金额
function giftMoneyOf(record, key, profile) {
    const def = giftOf(key);
    if (!def) { return 0; }
    if (def.unit === 'money') {
        // 「其他」直接存金额
        if (record.gifts && record.gifts.otherMoney !== undefined) {
            return toNumber(record.gifts.otherMoney);
        }
        return 0;
    }
    const price = key === 'flower'
        ? (toNumber(profile && profile.flowerPrice) || 20)
        : def.price;
    return giftCountOf(record, key) * price;
}

// 一条记录的业绩（所有礼物合计，不含小费）
function revenueOf(record, profile) {
    if (!record) { return 0; }
    let sum = 0;
    for (let i = 0; i < GIFT_TYPES.length; i += 1) {
        sum += giftMoneyOf(record, GIFT_TYPES[i].key, profile);
    }
    // 极端兼容：既没有 gifts 也没有 flowerCount，但有手填 revenue
    if (!record.gifts && !toNumber(record.flowerCount) && toNumber(record.revenue)) {
        return toNumber(record.revenue);
    }
    return sum;
}

// 一条记录的总礼物件数（用于展示"收到 X 束花"之类）
function giftTotalCountOf(record) {
    let n = 0;
    for (let i = 0; i < GIFT_TYPES.length; i += 1) {
        const t = GIFT_TYPES[i];
        if (t.unit === 'count') { n += giftCountOf(record, t.key); }
    }
    return n;
}

const DEFAULT_ACTIONS = [
    { key: 'offstage', text: '下台走动' },
    { key: 'handmic', text: '递麦给客人' },
    { key: 'callname', text: '点名致意' },
    { key: 'chat', text: '散场后聊几句' },
    { key: 'dedicate', text: '为客人点歌' },
    { key: 'photo', text: '合影 / 加微信' },
    { key: 'encore', text: '主动返场一首' },
    { key: 'thanks', text: '谢幕致谢' },
];

/* ---------- 基础工具 ---------- */

function toNumber(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return 0;
    return n;
}

function round2(n) {
    return Math.round(n * 100) / 100;
}

function pad(v) {
    return v < 10 ? '0' + String(v) : String(v);
}

function formatDate(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function today() {
    return formatDate(new Date());
}

function parseDate(text) {
    if (typeof text !== 'string') return new Date();
    const p = text.split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

function weekdayText(text) {
    return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][parseDate(text).getDay()];
}

function monthOf(text) {
    return typeof text === 'string' ? text.slice(0, 7) : '';
}

/* ---------- 提成：四档分段累进 ---------- */

function tiersOf(profile) {
    const p = profile || {};
    return [
        { upTo: toNumber(p.threshold) || 30000, rate: (p.lowRate === undefined ? 20 : p.lowRate) / 100 },
        { upTo: toNumber(p.tier2) || 50000, rate: (p.tier2Rate === undefined ? 40 : p.tier2Rate) / 100 },
        { upTo: toNumber(p.tier3) || 80000, rate: (p.tier3Rate === undefined ? 50 : p.tier3Rate) / 100 },
        { upTo: Infinity, rate: (p.tier4Rate === undefined ? 60 : p.tier4Rate) / 100 },
    ];
}

function commissionByTiers(amount, profile) {
    const total = toNumber(amount);
    const tiers = tiersOf(profile);
    let from = 0;
    let sum = 0;
    tiers.forEach(function (tier) {
        if (total <= from) return;
        const to = Math.min(total, tier.upTo);
        if (to > from) {
            sum += (to - from) * tier.rate;
            from = to;
        }
    });
    return round2(sum);
}

function breakdownOf(amount, profile) {
    const total = toNumber(amount);
    const tiers = tiersOf(profile);
    const rows = [];
    let from = 0;
    tiers.forEach(function (tier, index) {
        if (total <= from) {
            rows.push({ index: index, from: from, to: from, amount: 0, rate: Math.round(tier.rate * 1000) / 10, earn: 0, active: false });
            return;
        }
        const to = Math.min(total, tier.upTo);
        const span = to > from ? to - from : 0;
        rows.push({
            index: index,
            from: from,
            to: to,
            amount: round2(span),
            rate: Math.round(tier.rate * 1000) / 10,
            earn: round2(span * tier.rate),
            active: span > 0,
        });
        from = to;
    });
    return rows;
}

function monthSummary(records, month, profile, settings) {
    const list = (records || [])
        .filter(function (item) { return monthOf(item.date) === month; })
        .sort(function (a, b) { return a.date < b.date ? -1 : 1; });

    const threshold = toNumber(profile && profile.threshold) || 30000;
    const base = toNumber(profile && profile.baseSalary);
    const price = toNumber(profile && profile.flowerPrice) || 20;
    // 默认把小费算进最终到手；设置里可关掉，改由小费单列
    const tipInIncome = !settings || settings.tipInIncome !== false;

    let cumulative = 0;
    let tips = 0;
    let flowers = 0;
    // 各礼物分类汇总
    const giftTotals = {};
    GIFT_TYPES.forEach(function (g) { giftTotals[g.key] = { count: 0, money: 0 }; });

    list.forEach(function (item) {
        // 业绩 = 所有礼物金额之和（不含小费）
        cumulative += revenueOf(item, profile);
        tips += toNumber(item.tipAmount);
        flowers += giftCountOf(item, 'flower');
        GIFT_TYPES.forEach(function (g) {
            giftTotals[g.key].count += giftCountOf(item, g.key);
            giftTotals[g.key].money += giftMoneyOf(item, g.key, profile);
        });
    });

    const commission = commissionByTiers(cumulative, profile);
    // 档位判定（与计算器保持一致）：
    // tiers[i].upTo 是该档上限，tiers[i].rate 是该档自己的费率
    // 先找到累计额当前落在哪一档，再用它的 upTo 算到下一档的距离
    const tiers = tiersOf(profile);
    let currentIdx = 0;
    for (let i = 0; i < tiers.length; i += 1) {
        if (cumulative < tiers[i].upTo) { currentIdx = i; break; }
        currentIdx = i;
    }
    const currentRate = Math.round(tiers[currentIdx].rate * 1000) / 10;
    const nextDef = tiers[currentIdx + 1] || null;
    const ceil = tiers[currentIdx].upTo;
    const nextTier = nextDef
        ? {
            rate: Math.round(nextDef.rate * 1000) / 10,
            gap: round2(Math.max(0, ceil - cumulative)),
            upTo: ceil,
        }
        : null;

    return {
        month: month,
        days: list.length,
        revenue: round2(cumulative),
        commission: round2(commission),
        tips: round2(tips),
        tipsIncluded: tipInIncome,
        tipInIncome: tipInIncome,
        flowers: flowers,
        flowerPrice: price,
        giftTotals: giftTotals,
        base: base,
        total: round2(base + commission + (tipInIncome ? tips : 0)),
        threshold: threshold,
        overThreshold: cumulative > threshold,
        remainToThreshold: round2(Math.max(0, threshold - cumulative)),
        progress: threshold > 0 ? Math.min(100, Math.round((cumulative / threshold) * 100)) : 0,
        nextTier: nextTier,
        daily: list,
    };
}

/* ---------- 序列 / 聚合 ---------- */

function series(records, days, field) {
    const map = {};
    (records || []).forEach(function (item) { map[item.date] = item; });
    const out = [];
    const cursor = new Date();
    cursor.setHours(0, 0, 0, 0);
    for (let i = days - 1; i >= 0; i -= 1) {
        const d = new Date(cursor.getTime() - i * 86400000);
        const key = formatDate(d);
        const hit = map[key];
        out.push({
            date: key,
            label: (d.getMonth() + 1) + '/' + d.getDate(),
            value: hit ? toNumber(hit[field]) : 0,
            has: !!hit,
        });
    }
    return out;
}

function weekdayStats(records, field) {
    const buckets = [];
    for (let i = 0; i < 7; i += 1) buckets.push({ sum: 0, count: 0 });
    (records || []).forEach(function (item) {
        const day = parseDate(item.date).getDay();
        buckets[day].sum += toNumber(item[field]);
        buckets[day].count += 1;
    });
    const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    let max = 1;
    const rows = buckets.map(function (b, i) {
        const avg = b.count ? b.sum / b.count : 0;
        if (avg > max) max = avg;
        return { name: names[i], avg: round2(avg), count: b.count };
    });
    rows.forEach(function (row) {
        row.percent = Math.max(6, Math.round((row.avg / max) * 100));
    });
    return rows;
}

function heatmap(records, days) {
    const map = {};
    (records || []).forEach(function (item) { map[item.date] = item; });
    const out = [];
    const cursor = new Date();
    cursor.setHours(0, 0, 0, 0);
    for (let i = days - 1; i >= 0; i -= 1) {
        const d = new Date(cursor.getTime() - i * 86400000);
        const key = formatDate(d);
        const hit = map[key];
        let level = 0;
        if (hit) {
            const score = toNumber(hit.score);
            level = score >= 4 ? 4 : score >= 3 ? 3 : score >= 2 ? 2 : 1;
        }
        out.push({ date: key, level: level, has: !!hit });
    }
    return out;
}

function songRank(records) {
    const map = {};
    (records || []).forEach(function (item) {
        const songs = Array.isArray(item.songs) ? item.songs : [];
        songs.forEach(function (song) {
            if (!song || !song.name) return;
            const key = String(song.name).trim();
            if (!key) return;
            if (!map[key]) map[key] = { name: key, count: 0, flowers: 0, tips: 0 };
            map[key].count += 1;
            map[key].flowers += toNumber(song.flowers);
            map[key].tips += toNumber(song.tips);
        });
    });
    const rows = Object.keys(map).map(function (k) { return map[k]; });
    rows.sort(function (a, b) { return (b.flowers + b.tips * 10) - (a.flowers + a.tips * 10); });
    return rows.slice(0, 10);
}

function actionStats(records, actionList) {
    const counts = {};
    (actionList || []).forEach(function (a) { counts[a.key] = 0; });
    let nights = 0;
    (records || []).forEach(function (item) {
        const done = Array.isArray(item.actions) ? item.actions : [];
        nights += 1;
        done.forEach(function (k) { if (counts[k] !== undefined) counts[k] += 1; });
    });
    const rows = (actionList || []).map(function (a) {
        const count = counts[a.key] || 0;
        return { key: a.key, text: a.text, count: count, percent: nights ? Math.round((count / nights) * 100) : 0 };
    });
    const sorted = rows.slice().sort(function (a, b) { return b.count - a.count; });
    return { top: sorted.slice(0, 3), miss: sorted.slice().reverse().slice(0, 2), rows: rows, nights: nights };
}

/* ---------- 成长树 ---------- */

// 果实落点：坐标基于 tree-wrap（210×230）内树冠实际覆盖区域（x 约 22~186，y 约 14~176）
// 用百分比表示，保证无论容器怎么缩放都落在树冠里
const FRUIT_SPOTS = [
    { x: 34, y: 46 },   // 左中
    { x: 58, y: 30 },   // 上中
    { x: 44, y: 24 },   // 顶部
    { x: 72, y: 40 },   // 右上
    { x: 26, y: 34 },   // 左上
    { x: 50, y: 54 },   // 正中
    { x: 38, y: 62 },   // 左下
    { x: 64, y: 58 },   // 右下
    { x: 52, y: 18 },   // 最上
    { x: 78, y: 52 },   // 右中
    { x: 24, y: 52 },   // 最左
    { x: 56, y: 68 },   // 下方
];

function fruitKindOf(record) {
    const score = Number(record && record.score) || 0;
    // 用所有礼物总件数判断，不只是花
    const giftCount = giftTotalCountOf(record);
    if (score >= 4 || giftCount >= 6) return 2;
    if (score >= 3 || giftCount >= 3) return 1;
    return 0;
}

function stageOf(days) {
    if (days <= 0) return { level: 0, name: '一颗种子', next: 1, hint: '记下第一晚，它就会发芽' };
    if (days < 5) return { level: 1, name: '小芽', next: 5, hint: '再记 ' + (5 - days) + ' 次长出枝干' };
    if (days < 15) return { level: 2, name: '小树苗', next: 15, hint: '再记 ' + (15 - days) + ' 次枝繁叶茂' };
    if (days < 30) return { level: 3, name: '会开花的树', next: 30, hint: '再记 ' + (30 - days) + ' 次满树繁花' };
    if (days < 60) return { level: 4, name: '结果的树', next: 60, hint: '再记 ' + (60 - days) + ' 次变成大树' };
    return { level: 5, name: '一棵大树', next: 0, hint: '它已经长成你的样子了' };
}

function buildTree(records) {
    const list = (records || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    const days = list.length;
    const stage = stageOf(days);

    const fruits = [];
    const shown = list.slice(-FRUIT_SPOTS.length);
    shown.forEach(function (item, index) {
        const spot = FRUIT_SPOTS[index % FRUIT_SPOTS.length];
        fruits.push({
            id: item.date,
            x: spot.x,
            y: spot.y,
            kind: fruitKindOf(item),
            date: item.date,
            delay: index * 70,
        });
    });

    let streak = 0;
    const set = {};
    list.forEach(function (item) { set[item.date] = true; });
    if (days > 0) {
        const cursor = parseDate(list[days - 1].date);
        while (set[formatDate(cursor)]) {
            streak += 1;
            cursor.setDate(cursor.getDate() - 1);
        }
    }

    return {
        days: days,
        stage: stage,
        fruits: fruits,
        fruitTotal: days,
        overflow: Math.max(0, days - fruits.length),
        streak: streak,
        progress: stage.next ? Math.min(100, Math.round((days / stage.next) * 100)) : 100,
    };
}

/* ---------- 存储 ---------- */

const store = {
    read(key, fallback) {
        try {
            const raw = localStorage.getItem('studio-v2:'+key);
            if (raw === null) return fallback;
            const parsed = JSON.parse(raw);
            return parsed === null || parsed === undefined ? fallback : parsed;
        } catch (e) {
            return fallback;
        }
    },
    write(key, value) {
        try {
            localStorage.setItem('studio-v2:'+key, JSON.stringify(value));
            return true;
        } catch (e) {
            return false;
        }
    },
};

const api = {
    // 返回按日期升序的完整列表
    listRecords() {
        const list = store.read(RECORD_KEY, []);
        if (!Array.isArray(list)) return [];
        return list.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    },
    getByDate(date) {
        const hit = api.listRecords().filter(function (item) { return item.date === date; })[0];
        return hit || null;
    },
    saveRecord(payload) {
        const arr = store.read(RECORD_KEY, []);
        const list = Array.isArray(arr) ? arr : [];
        const record = Object.assign({}, payload);
        const idx = list.findIndex(function (item) { return item.date === record.date; });
        if (idx >= 0) {
            list[idx] = record;
        } else {
            list.push(record);
        }
        list.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
        store.write(RECORD_KEY, list);
        return record;
    },
    removeRecord(date) {
        const list = store.read(RECORD_KEY, []).filter(function (item) { return item.date !== date; });
        store.write(RECORD_KEY, list);
    },
    clearRecords() {
        store.write(RECORD_KEY, []);
    },
    getProfile() {
        return Object.assign({}, DEFAULT_PROFILE, store.read(PROFILE_KEY, {}));
    },
    saveProfile(patch) {
        const next = Object.assign({}, DEFAULT_PROFILE, store.read(PROFILE_KEY, {}), patch);
        store.write(PROFILE_KEY, next);
        return next;
    },
    getSettings() {
        const saved = store.read(SETTINGS_KEY, null);
        let actions = DEFAULT_ACTIONS;
        if (saved && Array.isArray(saved.actions) && saved.actions.length) {
            actions = saved.actions;
        }
        return {
            actions: actions,
            animOn: !saved || saved.animOn !== false,
            // 小费默认计入最终到手；用户可在设置里关掉
            tipInIncome: !saved || saved.tipInIncome !== false,
            // 输入小费时是否隐藏数字（隐私）
            hideTip: !!(saved && saved.hideTip === true),
            // 深色模式
            darkMode: saved?.darkMode !== false,
            // 上次备份时间
            lastBackupAt: (saved && saved.lastBackupAt) || null,
        };
    },
    saveSettings(patch) {
        const cur = api.getSettings();
        const next = Object.assign({}, cur, patch);
        store.write(SETTINGS_KEY, next);
        return next;
    },
};
