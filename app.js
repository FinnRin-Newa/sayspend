'use strict';

/* ============================================================
   SaySpend — AI expense tracker
   Type one sentence, the AI parses it into a structured
   expense, and the dashboard, charts and insights update.
   Data lives only in localStorage on this device.
   ============================================================ */

var CATEGORIES = ['Food', 'Transport', 'Shopping', 'Entertainment', 'Bills', 'Health', 'Other'];

var CATEGORY_COLORS = {
  Food: '#f97316',
  Transport: '#3b82f6',
  Shopping: '#8b5cf6',
  Entertainment: '#ec4899',
  Bills: '#64748b',
  Health: '#10b981',
  Other: '#a3a3a3'
};

var CATEGORY_KEYWORDS = {
  Food: ['lunch', 'dinner', 'breakfast', 'brunch', 'coffee', 'pizza', 'burger', 'sushi', 'restaurant', 'cafe', 'starbucks', 'mcdonald', 'subway', 'kfc', 'food', 'meal', 'snack', 'bubble tea', 'boba', 'bakery', '咖啡', '午饭', '晚饭', '早饭', '午餐', '晚餐', '早餐', '奶茶', '面包', '吃饭', '火锅', '外卖'],
  Transport: ['taxi', 'uber', 'lyft', 'bus', 'metro', 'subway fare', 'train', 'flight', 'gas', 'petrol', 'parking', 'toll', 'car', 'bike', 'ride', '打车', '出租车', '地铁', '公交', '高铁', '机票', '火车', '停车', '加油', '滴滴'],
  Shopping: ['groceries', 'walmart', 'amazon', 'clothes', 'shirt', 'shoes', 'books', 'book', 'grocery', 'supermarket', 'shopping', 'target', 'ikea', 'phone', 'headphones', '买菜', '超市', '购物', '衣服', '鞋子', '书店', '沃尔玛', '淘宝', '京东'],
  Entertainment: ['netflix', 'spotify', 'movie', 'cinema', 'concert', 'game', 'steam', 'youtube', 'disney', 'ticket', 'show', 'bar', 'club', '电影', '演唱会', '门票', '唱歌', '酒吧'],
  Bills: ['rent', 'electricity', 'electric', 'water', 'internet', 'phone bill', 'bill', 'insurance', 'subscription', 'utility', '房租', '电费', '水费', '网费', '话费', '账单', '保险', '物业'],
  Health: ['gym', 'pharmacy', 'doctor', 'dentist', 'medicine', 'vitamins', 'yoga', 'fitness', 'hospital', '健身', '药店', '医院', '看病', '牙医', '体检']
};

var CURRENCY_SYMBOLS = { USD: '$', CNY: '¥', EUR: '€', GBP: '£', JPY: '¥' };
var STORE_KEY = 'sayspend.expenses.v1';
var POLLINATIONS_URL = 'https://text.pollinations.ai/';

function daysAgo(n) {
  var d = new Date();
  d.setDate(d.getDate() - n);
  return isoDate(d);
}
function isoDate(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function todayStr() { return isoDate(new Date()); }
function uid() { return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

function seedExpenses() {
  var s = function (days, merchant, amount, category, currency) {
    return { id: uid(), date: daysAgo(days), merchant: merchant, amount: amount, category: category, currency: currency || 'USD' };
  };
  return [
    s(0, 'Starbucks', 4.50, 'Food'),
    s(1, 'Subway', 12.80, 'Food'),
    s(1, 'Taxi', 38.00, 'Transport'),
    s(2, 'Walmart', 56.20, 'Shopping'),
    s(3, 'Netflix', 15.49, 'Entertainment'),
    s(4, 'Pizza Hut', 32.00, 'Food'),
    s(5, 'Electricity bill', 85.00, 'Bills'),
    s(6, 'Gym membership', 29.00, 'Health'),
    s(7, 'Movie tickets', 24.00, 'Entertainment'),
    s(8, 'Uber', 18.50, 'Transport'),
    s(9, 'Whole Foods', 42.30, 'Shopping'),
    s(10, 'Pharmacy', 12.40, 'Health'),
    s(11, 'Bus pass', 25.00, 'Transport'),
    s(12, 'Books', 21.99, 'Shopping')
  ];
}

var store = {
  load: function () {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) {
        var seed = seedExpenses();
        localStorage.setItem(STORE_KEY, JSON.stringify(seed));
        return seed;
      }
      var list = JSON.parse(raw);
      return Array.isArray(list) ? list : seedExpenses();
    } catch (e) { return seedExpenses(); }
  },
  save: function (list) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch (e) { /* storage unavailable */ }
  }
};

var expenses = (typeof localStorage !== 'undefined') ? store.load() : seedExpenses();
var pendingParse = null;
var insightsTimer = null;

/* ---------------- Local (offline) parser ---------------- */

function detectCurrency(text) {
  if (/[¥￥]|CNY|RMB|元|块/.test(text)) return 'CNY';
  if (/€|EUR/.test(text)) return 'EUR';
  if (/£|GBP/.test(text)) return 'GBP';
  if (/JPY|円/.test(text)) return 'JPY';
  return 'USD';
}

function detectCategory(text) {
  var lower = text.toLowerCase();
  var best = 'Other', bestCount = 0, bestEarliest = Infinity, bestLongest = 0;
  CATEGORIES.forEach(function (cat) {
    var matches = [];
    (CATEGORY_KEYWORDS[cat] || []).forEach(function (kw) {
      var idx = lower.indexOf(kw);
      if (idx !== -1) matches.push({ kw: kw, idx: idx });
    });
    if (!matches.length) return;
    var count = matches.length;
    var earliest = Math.min.apply(null, matches.map(function (m) { return m.idx; }));
    var longest = Math.max.apply(null, matches.map(function (m) { return m.kw.length; }));
    if (count > bestCount ||
        (count === bestCount && earliest < bestEarliest) ||
        (count === bestCount && earliest === bestEarliest && longest > bestLongest)) {
      best = cat; bestCount = count; bestEarliest = earliest; bestLongest = longest;
    }
  });
  return best;
}

function detectDate(text) {
  var m = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  if (/\byesterday\b/i.test(text) || /昨天|昨日/.test(text)) return daysAgo(1);
  if (/前天/.test(text)) return daysAgo(2);
  return todayStr();
}

function titleCase(s) {
  return s.replace(/\w\S*/g, function (w) { return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(); });
}

function parseLocally(text) {
  var currency = detectCurrency(text);
  var numbers = text.match(/\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?/g) || [];
  var amount = numbers.length ? parseFloat(numbers[numbers.length - 1].replace(/,/g, '')) : null;
  var category = detectCategory(text);
  var cleaned = text;
  if (amount !== null) {
    cleaned = cleaned.replace(/\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?/g, '');
  }
  cleaned = cleaned.replace(/[$€£¥]/g, '').replace(/\b(USD|CNY|RMB|EUR|GBP|JPY|dollars?|bucks?|yuan)\b/gi, '').replace(/[元块角分]/g, '').replace(/花了|买了|吃了|喝了|付了|给了/g, '');
  var merchant = '';
  var atMatch = cleaned.match(/\bat\s+(.+)$/i);
  if (atMatch) {
    merchant = atMatch[1];
  } else {
    merchant = cleaned;
  }
  merchant = merchant.replace(/\b(today|yesterday)\b/gi, '').replace(/今天|昨天|昨日|前天/g, '').trim();
  var prevMerchant;
  do {
    prevMerchant = merchant;
    merchant = merchant.replace(/^(bought|paid|spent|for|on|at|to|my|the|a|an)\s+/i, '').trim();
  } while (merchant !== prevMerchant);
  merchant = merchant.replace(/\s+/g, ' ');
  if (!merchant) merchant = category;
  return {
    amount: amount,
    currency: currency,
    category: category,
    merchant: titleCase(merchant).slice(0, 60),
    date: detectDate(text)
  };
}

/* ---------------- AI parser (Pollinations) ---------------- */

function extractJson(text) {
  var m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch (e) { return null; }
}

function normalizeParsed(obj, fallback) {
  if (!obj || typeof obj !== 'object') return null;
  var amount = parseFloat(obj.amount);
  if (isNaN(amount) || amount <= 0) return null;
  var category = 'Other';
  if (typeof obj.category === 'string') {
    var wanted = obj.category.trim().toLowerCase();
    CATEGORIES.forEach(function (c) { if (c.toLowerCase() === wanted) category = c; });
  }
  var currency = (typeof obj.currency === 'string' && CURRENCY_SYMBOLS[obj.currency.trim().toUpperCase()])
    ? obj.currency.trim().toUpperCase() : (fallback ? fallback.currency : 'USD');
  var date = (typeof obj.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.date)) ? obj.date : todayStr();
  var merchant = (typeof obj.merchant === 'string' && obj.merchant.trim())
    ? obj.merchant.trim().slice(0, 60)
    : (fallback ? fallback.merchant : category);
  return { amount: Math.round(amount * 100) / 100, currency: currency, category: category, merchant: merchant, date: date };
}

function aiParsePrompt(text) {
  return 'Parse this expense into JSON. Today is ' + todayStr() + '. ' +
    'Expense: "' + text + '". ' +
    'Reply with ONLY a JSON object, no other text: ' +
    '{"amount": number, "currency": "USD" or "CNY" or "EUR" or "GBP" or "JPY", ' +
    '"category": one of Food, Transport, Shopping, Entertainment, Bills, Health, Other, ' +
    '"merchant": short merchant or note, "date": "YYYY-MM-DD"}. ' +
    'Use the amount the person actually spent. If no date is mentioned use today. ' +
    'If no merchant is mentioned, use a short description of what was bought.';
}

function parseWithAI(text) {
  var local = parseLocally(text);
  var url = POLLINATIONS_URL + encodeURIComponent(aiParsePrompt(text));
  var controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  var timer = null;
  if (controller) timer = setTimeout(function () { controller.abort(); }, 20000);
  return fetch(url, controller ? { signal: controller.signal } : {})
    .then(function (res) {
      if (!res.ok) throw new Error('AI service returned HTTP ' + res.status);
      return res.text();
    })
    .then(function (raw) {
      if (timer) clearTimeout(timer);
      var data = normalizeParsed(extractJson(raw), local);
      if (!data) throw new Error('AI reply was not usable JSON');
      return { data: data, source: 'ai' };
    })
    .catch(function (err) {
      if (timer) clearTimeout(timer);
      if (local.amount !== null && local.amount > 0) {
        return { data: local, source: 'local', error: String(err && err.message || err) };
      }
      throw err;
    });
}

/* ---------------- Stats & insights ---------------- */

function sum(list) { return list.reduce(function (a, e) { return a + e.amount; }, 0); }
function inRange(list, from, to) {
  return list.filter(function (e) { return e.date >= from && e.date <= to; });
}
function dominantCurrency(list) {
  var counts = {};
  list.forEach(function (e) { counts[e.currency] = (counts[e.currency] || 0) + 1; });
  var best = 'USD', bestN = 0;
  Object.keys(counts).forEach(function (c) { if (counts[c] > bestN) { bestN = counts[c]; best = c; } });
  return best;
}
function fmt(amount, currency) {
  var sym = CURRENCY_SYMBOLS[currency] || '$';
  return sym + amount.toFixed(2);
}
function byCategory(list) {
  var map = {};
  CATEGORIES.forEach(function (c) { map[c] = 0; });
  list.forEach(function (e) { map[e.category] = (map[e.category] || 0) + e.amount; });
  return map;
}

function computeStats(list) {
  var now = new Date();
  var monthKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  var monthAll = list.filter(function (e) { return e.date.indexOf(monthKey) === 0; });
  var currency = dominantCurrency(monthAll.length ? monthAll : list);
  // Totals are per-currency: never add ¥ into a $ total (no FX conversion).
  var monthList = monthAll.filter(function (e) { return e.currency === currency; });
  var weekList = inRange(list, daysAgo(6), todayStr()).filter(function (e) { return e.currency === currency; });
  var prevWeekList = inRange(list, daysAgo(13), daysAgo(7)).filter(function (e) { return e.currency === currency; });
  var cat = byCategory(monthList);
  var topCat = '—', topAmt = 0;
  CATEGORIES.forEach(function (c) { if (cat[c] > topAmt) { topAmt = cat[c]; topCat = c; } });
  var monthTotal = sum(monthList);
  var topShare = monthTotal > 0 ? Math.round(topAmt / monthTotal * 100) : 0;
  return {
    monthTotal: monthTotal,
    monthCurrency: currency,
    monthKey: monthKey,
    weekTotal: sum(weekList),
    prevWeekTotal: sum(prevWeekList),
    weekDelta: prevWeekList.length ? Math.round((sum(weekList) - sum(prevWeekList)) / Math.max(sum(prevWeekList), 1) * 100) : 0,
    topCategory: topCat,
    topShare: topShare,
    count: list.length,
    weekList: weekList,
    prevWeekList: prevWeekList,
    byCategory: cat
  };
}

function buildInsightsLocal(list) {
  var s = computeStats(list);
  var out = [];
  if (!list.length) return ['No expenses yet — add your first one and insights will appear here.'];
  var catEmoji = { Food: '🍽️', Transport: '🚕', Shopping: '🛍️', Entertainment: '🎬', Bills: '🧾', Health: '💪', Other: '💸' };
  if (s.topCategory !== '—') {
    out.push((catEmoji[s.topCategory] || '💸') + ' ' + s.topCategory + ' is your biggest spend this month at ' + fmt(s.byCategory[s.topCategory], s.monthCurrency) +
      ' — ' + s.topShare + '% of everything you spent.');
  }
  if (s.prevWeekTotal > 0) {
    var dir = s.weekDelta >= 0 ? 'more' : 'less';
    out.push('📈 You spent ' + Math.abs(s.weekDelta) + '% ' + dir + ' in the last 7 days (' +
      fmt(s.weekTotal, s.monthCurrency) + ') than the 7 days before (' + fmt(s.prevWeekTotal, s.monthCurrency) + ').');
  } else {
    out.push('📈 You spent ' + fmt(s.weekTotal, s.monthCurrency) + ' in the last 7 days across ' + s.weekList.length + ' expenses.');
  }
  var biggest = list.slice().sort(function (a, b) { return b.amount - a.amount; })[0];
  out.push('💸 Your biggest single expense recently was ' + fmt(biggest.amount, biggest.currency) + ' on ' + biggest.merchant + ' (' + biggest.date + ').');
  var avg = s.weekList.length ? s.weekTotal / 7 : 0;
  out.push('📊 That is about ' + fmt(avg, s.monthCurrency) + ' per day over the last week.');
  return out.slice(0, 3);
}

function insightsSummary(list) {
  var s = computeStats(list);
  var catWeek = byCategory(s.weekList), catPrev = byCategory(s.prevWeekList);
  var changes = CATEGORIES.map(function (c) {
    return { category: c, thisWeek: Math.round(catWeek[c] * 100) / 100, lastWeek: Math.round(catPrev[c] * 100) / 100 };
  }).filter(function (x) { return x.thisWeek > 0 || x.lastWeek > 0; });
  var biggest = list.slice().sort(function (a, b) { return b.amount - a.amount; })[0];
  return {
    currency: s.monthCurrency,
    monthTotal: Math.round(s.monthTotal * 100) / 100,
    weekTotal: Math.round(s.weekTotal * 100) / 100,
    prevWeekTotal: Math.round(s.prevWeekTotal * 100) / 100,
    byCategoryThisMonth: s.byCategory,
    categoryWeekOverWeek: changes,
    biggestExpense: biggest ? { merchant: biggest.merchant, amount: biggest.amount, category: biggest.category, date: biggest.date } : null,
    expenseCount: list.length
  };
}

function refreshInsights(source) {
  var listEl = document.getElementById('insights-list');
  var noteEl = document.getElementById('insights-source');
  if (!expenses.length) {
    listEl.innerHTML = '<li>No expenses yet — add your first one and insights will appear here.</li>';
    noteEl.textContent = '';
    return Promise.resolve();
  }
  if (source === 'local-only') {
    renderInsights(buildInsightsLocal(expenses), 'Insights computed on your device (AI unavailable).');
    return Promise.resolve();
  }
  listEl.innerHTML = '<li class="muted">✨ Thinking about your spending…</li>';
  var prompt = 'You are a friendly personal finance assistant. Here is a user\'s spending summary as JSON: ' +
    JSON.stringify(insightsSummary(expenses)) +
    '. Write exactly 3 short insights, one per line, each starting with a fitting emoji. ' +
    'Use the real numbers. Point out one thing that stands out, one week-over-week change, and one practical tip. ' +
    'No generic advice, no headings, no extra text.';
  var controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  var timer = null;
  if (controller) timer = setTimeout(function () { controller.abort(); }, 20000);
  return fetch(POLLINATIONS_URL + encodeURIComponent(prompt), controller ? { signal: controller.signal } : {})
    .then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    })
    .then(function (raw) {
      if (timer) clearTimeout(timer);
      var lines = raw.split('\n').map(function (l) { return l.replace(/^\s*[\d\-\*\.)\s]+/, '').trim(); })
        .filter(function (l) { return l.length > 8; }).slice(0, 3);
      if (!lines.length) throw new Error('empty AI reply');
      renderInsights(lines, 'Insights generated by AI (Pollinations) from your ledger.');
    })
    .catch(function () {
      if (timer) clearTimeout(timer);
      renderInsights(buildInsightsLocal(expenses), 'AI insights unavailable right now — showing insights computed on your device.');
    });
}

function renderInsights(lines, note) {
  var listEl = document.getElementById('insights-list');
  var noteEl = document.getElementById('insights-source');
  listEl.innerHTML = '';
  lines.forEach(function (line) {
    var li = document.createElement('li');
    li.textContent = line;
    listEl.appendChild(li);
  });
  noteEl.textContent = note || '';
}

/* ---------------- Charts (vanilla canvas) ---------------- */

function setupCanvas(canvas) {
  var dpr = window.devicePixelRatio || 1;
  var w = canvas.width, h = canvas.height;
  canvas.style.width = '100%';
  canvas.style.height = 'auto';
  var ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx: ctx, w: w, h: h };
}

function drawDonut(canvas, data) {
  var c = setupCanvas(canvas);
  var ctx = c.ctx;
  ctx.clearRect(0, 0, c.w, c.h);
  var total = data.reduce(function (a, d) { return a + d.value; }, 0);
  var cx = 140, cy = 140, r = 105, inner = 68;
  if (total <= 0) {
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = '#e5e7eb'; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, inner, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.fillStyle = '#6b7280'; ctx.font = '600 15px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('No data yet', cx, cy + 5);
    return;
  }
  var start = -Math.PI / 2;
  data.forEach(function (d) {
    var angle = d.value / total * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, start, start + angle);
    ctx.closePath();
    ctx.fillStyle = d.color;
    ctx.fill();
    start += angle;
  });
  ctx.beginPath(); ctx.arc(cx, cy, inner, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.fillStyle = '#171923'; ctx.font = '800 19px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(fmt(total, data.currency || 'USD'), cx, cy - 2);
  ctx.fillStyle = '#6b7280'; ctx.font = '13px sans-serif';
  ctx.fillText('this month', cx, cy + 18);
}

function drawBars(canvas, days) {
  var c = setupCanvas(canvas);
  var ctx = c.ctx;
  ctx.clearRect(0, 0, c.w, c.h);
  var max = Math.max.apply(null, days.map(function (d) { return d.total; }).concat([1]));
  var padL = 44, padB = 26, padT = 12, padR = 8;
  var chartW = c.w - padL - padR, chartH = c.h - padT - padB;
  var bw = chartW / days.length;
  ctx.strokeStyle = '#e5e7eb'; ctx.fillStyle = '#6b7280'; ctx.font = '11px sans-serif'; ctx.textAlign = 'right';
  [0, 0.5, 1].forEach(function (f) {
    var y = padT + chartH * (1 - f);
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(c.w - padR, y); ctx.stroke();
    ctx.fillText('$' + Math.round(max * f), padL - 6, y + 4);
  });
  ctx.textAlign = 'center';
  days.forEach(function (d, i) {
    var h = d.total / max * chartH;
    var x = padL + i * bw + bw * 0.18;
    var w = bw * 0.64;
    ctx.fillStyle = d.total > 0 ? '#4f46e5' : '#e5e7eb';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, padT + chartH - h, w, Math.max(h, 2), 4);
    else ctx.rect(x, padT + chartH - h, w, Math.max(h, 2));
    ctx.fill();
    if (i % 2 === 0 || days.length <= 7) ctx.fillText(d.label, padL + i * bw + bw / 2, c.h - 8);
  });
}

/* ---------------- Rendering ---------------- */

function last14Days(list) {
  var currency = dominantCurrency(list);
  var out = [];
  for (var i = 13; i >= 0; i--) {
    var d = daysAgo(i);
    var total = sum(list.filter(function (e) { return e.date === d && e.currency === currency; }));
    out.push({ date: d, label: d.slice(5), total: Math.round(total * 100) / 100 });
  }
  return out;
}

function renderAll() {
  var s = computeStats(expenses);
  document.getElementById('stat-month').textContent = fmt(s.monthTotal, s.monthCurrency);
  document.getElementById('stat-month-sub').textContent =
    s.monthKey + ' · ' + expenses.filter(function (e) { return e.date.indexOf(s.monthKey) === 0; }).length + ' expenses';
  document.getElementById('stat-week').textContent = fmt(s.weekTotal, s.monthCurrency);
  document.getElementById('stat-week-sub').textContent =
    s.prevWeekTotal > 0
      ? (s.weekDelta >= 0 ? '▲ ' : '▼ ') + Math.abs(s.weekDelta) + '% vs previous 7 days'
      : 'first week of data';
  document.getElementById('stat-top').textContent = s.topCategory;
  document.getElementById('stat-top-sub').textContent =
    s.topCategory !== '—' ? s.topShare + '% of this month' : 'of all spending';
  document.getElementById('stat-count').textContent = String(s.count);
  document.getElementById('stat-count-sub').textContent = 'in your ledger';

  var donutData = CATEGORIES.map(function (cat) {
    return { category: cat, value: Math.round(s.byCategory[cat] * 100) / 100, color: CATEGORY_COLORS[cat] };
  }).filter(function (d) { return d.value > 0; });
  donutData.currency = s.monthCurrency;
  drawDonut(document.getElementById('donut'), donutData);
  var legend = document.getElementById('donut-legend');
  legend.innerHTML = '';
  var total = donutData.reduce(function (a, d) { return a + d.value; }, 0);
  if (!donutData.length) legend.innerHTML = '<span class="muted">Add an expense to see the breakdown.</span>';
  donutData.forEach(function (d) {
    var row = document.createElement('div');
    row.className = 'legend-row';
    row.innerHTML = '<span class="legend-dot" style="background:' + d.color + '"></span>' +
      '<span>' + d.category + '</span><span class="pct">' + fmt(d.value, s.monthCurrency) +
      ' · ' + (total > 0 ? Math.round(d.value / total * 100) : 0) + '%</span>';
    legend.appendChild(row);
  });

  drawBars(document.getElementById('bars'), last14Days(expenses));
  renderLedger();
}

function renderLedger() {
  var filter = document.getElementById('filter-category').value;
  var body = document.getElementById('ledger-body');
  body.innerHTML = '';
  var rows = expenses.slice().sort(function (a, b) { return (b.date + b.id).localeCompare(a.date + a.id); });
  if (filter !== 'All') rows = rows.filter(function (e) { return e.category === filter; });
  document.getElementById('ledger-empty').classList.toggle('hidden', rows.length > 0);
  rows.forEach(function (e) {
    var tr = document.createElement('tr');
    var tdDate = document.createElement('td'); tdDate.textContent = e.date;
    var tdWhat = document.createElement('td'); tdWhat.textContent = e.merchant;
    var tdCat = document.createElement('td');
    var pill = document.createElement('span');
    pill.className = 'cat-pill';
    pill.style.background = CATEGORY_COLORS[e.category] || '#a3a3a3';
    pill.textContent = e.category;
    tdCat.appendChild(pill);
    var tdAmt = document.createElement('td'); tdAmt.className = 'num'; tdAmt.textContent = fmt(e.amount, e.currency);
    var tdDel = document.createElement('td');
    var btn = document.createElement('button');
    btn.className = 'row-del'; btn.type = 'button'; btn.textContent = '✕'; btn.title = 'Delete';
    btn.setAttribute('aria-label', 'Delete expense ' + e.merchant);
    btn.addEventListener('click', function () { deleteExpense(e.id); });
    tdDel.appendChild(btn);
    tr.appendChild(tdDate); tr.appendChild(tdWhat); tr.appendChild(tdCat); tr.appendChild(tdAmt); tr.appendChild(tdDel);
    body.appendChild(tr);
  });
}

function deleteExpense(id) {
  expenses = expenses.filter(function (e) { return e.id !== id; });
  store.save(expenses);
  renderAll();
  scheduleInsights();
}

function scheduleInsights() {
  if (insightsTimer) clearTimeout(insightsTimer);
  insightsTimer = setTimeout(function () { refreshInsights(); }, 600);
}

/* ---------------- Parse flow ---------------- */

function showParseResult(parsed, source, note) {
  pendingParse = parsed;
  document.getElementById('f-amount').value = parsed.amount;
  document.getElementById('f-currency').value = parsed.currency;
  var catSel = document.getElementById('f-category');
  catSel.value = parsed.category;
  document.getElementById('f-merchant').value = parsed.merchant;
  document.getElementById('f-date').value = parsed.date;
  var badge = document.getElementById('parse-source');
  if (source === 'ai') {
    badge.textContent = '✨ AI parsed';
    badge.className = 'badge';
  } else {
    badge.textContent = '📴 Parsed offline';
    badge.className = 'badge local';
  }
  document.getElementById('parse-result').classList.remove('hidden');
  var status = document.getElementById('parse-status');
  status.className = 'status ok';
  status.textContent = note || (source === 'ai'
    ? 'The AI read your sentence. Check the fields, then add it.'
    : 'The AI was unreachable, so the built-in parser read your sentence. Check the fields, then add it.');
}

function readPendingFromForm() {
  var amount = parseFloat(document.getElementById('f-amount').value);
  return {
    amount: isNaN(amount) ? 0 : Math.round(amount * 100) / 100,
    currency: document.getElementById('f-currency').value,
    category: document.getElementById('f-category').value,
    merchant: document.getElementById('f-merchant').value.trim().slice(0, 60) || 'Expense',
    date: document.getElementById('f-date').value || todayStr()
  };
}

function doParse() {
  var input = document.getElementById('expense-input');
  var text = input.value.trim();
  var status = document.getElementById('parse-status');
  if (!text) {
    status.className = 'status error';
    status.textContent = 'Type an expense first — for example "Taxi 38".';
    input.focus();
    return;
  }
  var btn = document.getElementById('btn-parse');
  btn.disabled = true;
  btn.textContent = 'Parsing…';
  status.className = 'status';
  status.textContent = 'Asking the AI to read your sentence…';
  parseWithAI(text)
    .then(function (res) {
      showParseResult(res.data, res.source);
      document.getElementById('btn-confirm').focus();
    })
    .catch(function (err) {
      status.className = 'status error';
      status.textContent = 'Could not parse that — the AI is unreachable and no amount was found. Try something like "Taxi 38". (' + (err && err.message || err) + ')';
    })
    .then(function () {
      btn.disabled = false;
      btn.textContent = 'Parse & add';
    });
}

function confirmAdd() {
  if (!pendingParse) return;
  var data = readPendingFromForm();
  if (!data.amount || data.amount <= 0) {
    var status = document.getElementById('parse-status');
    status.className = 'status error';
    status.textContent = 'Amount needs to be more than 0.';
    return;
  }
  expenses.push({
    id: uid(),
    date: data.date,
    merchant: data.merchant,
    amount: data.amount,
    category: data.category,
    currency: data.currency
  });
  store.save(expenses);
  document.getElementById('expense-input').value = '';
  document.getElementById('parse-result').classList.add('hidden');
  pendingParse = null;
  var status2 = document.getElementById('parse-status');
  status2.className = 'status ok';
  status2.textContent = '✓ Added ' + fmt(data.amount, data.currency) + ' — ' + data.merchant + ' (' + data.category + ').';
  renderAll();
  scheduleInsights();
}

/* ---------------- Voice input ---------------- */

function setupVoice() {
  var btn = document.getElementById('btn-mic');
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    btn.disabled = true;
    btn.title = 'Voice input is not supported in this browser — type instead.';
    return;
  }
  var rec = new SR();
  rec.lang = 'en-US';
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  rec.onresult = function (ev) {
    var text = ev.results[0][0].transcript;
    document.getElementById('expense-input').value = text;
    btn.classList.remove('recording');
    doParse();
  };
  rec.onerror = function () {
    btn.classList.remove('recording');
    var status = document.getElementById('parse-status');
    status.className = 'status error';
    status.textContent = 'Voice input did not work — please type the expense instead.';
  };
  rec.onend = function () { btn.classList.remove('recording'); };
  btn.addEventListener('click', function () {
    btn.classList.add('recording');
    try { rec.start(); } catch (e) { btn.classList.remove('recording'); }
  });
}

/* ---------------- Init ---------------- */

function init() {
  var catSel = document.getElementById('f-category');
  CATEGORIES.forEach(function (c) {
    var o = document.createElement('option');
    o.value = c; o.textContent = c;
    catSel.appendChild(o);
  });
  var filter = document.getElementById('filter-category');
  CATEGORIES.forEach(function (c) {
    var o = document.createElement('option');
    o.value = c; o.textContent = c;
    filter.appendChild(o);
  });
  filter.addEventListener('change', renderLedger);

  document.getElementById('btn-parse').addEventListener('click', doParse);
  document.getElementById('expense-input').addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter') doParse();
  });
  document.getElementById('btn-confirm').addEventListener('click', confirmAdd);
  document.getElementById('btn-discard').addEventListener('click', function () {
    document.getElementById('parse-result').classList.add('hidden');
    pendingParse = null;
    document.getElementById('parse-status').textContent = '';
  });
  document.getElementById('btn-insights').addEventListener('click', function () { refreshInsights(); });
  document.getElementById('btn-clear').addEventListener('click', function () {
    if (!confirm('Delete all expenses in this ledger?')) return;
    expenses = [];
    store.save(expenses);
    renderAll();
    refreshInsights();
  });
  document.getElementById('btn-restore').addEventListener('click', function () {
    expenses = seedExpenses();
    store.save(expenses);
    renderAll();
    scheduleInsights();
    var status = document.getElementById('parse-status');
    status.className = 'status ok';
    status.textContent = 'Demo data restored.';
  });
  document.querySelectorAll('.chip').forEach(function (chip) {
    chip.addEventListener('click', function () {
      document.getElementById('expense-input').value = chip.getAttribute('data-example');
      doParse();
    });
  });
  setupVoice();
  renderAll();
  refreshInsights();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parseLocally: parseLocally,
    detectCategory: detectCategory,
    detectCurrency: detectCurrency,
    normalizeParsed: normalizeParsed,
    extractJson: extractJson,
    computeStats: computeStats,
    buildInsightsLocal: buildInsightsLocal,
    seedExpenses: seedExpenses,
    byCategory: byCategory,
    CATEGORIES: CATEGORIES
  };
}
