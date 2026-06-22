// 家計簿アプリ - シングルユーザー、localStorage 永続化
(function () {
'use strict';

const STORAGE_KEY = 'kakeibo_data_v1';

const DEFAULT_DATA = {
  transactions: [],
  categories: {
    income: ['給料', 'ボーナス', '副業', 'その他'],
    expense: ['食費', '日用品', '光熱費', '家賃', '通信費', '交通費', '医療費', '娯楽', '衣服', '育児', '手芸', 'その他']
  },
  budgets: {},      // { カテゴリ名: 月予算 }
  recurring: [],    // { id, label, day, type, category, amount, memo }
  subscriptions: [],// { id, name, category, amount, memo }
  annualFees: [],   // { id, name, category, amount, month, memo }
  templates: [],    // { id, label, type, category, amount, memo }
  prefs: { theme: 'light', savingsGoal: 0, currentBalance: 0, incomeOverride: 0 },
  nextId: 1
};

const PALETTE = ['#4f46e5','#10b981','#f59e0b','#ef4444','#06b6d4','#8b5cf6','#ec4899','#14b8a6','#f97316','#84cc16','#3b82f6','#a855f7'];

// ---------- state ----------
let data = loadData();
const state = {
  tab: 'dashboard',
  viewMonth: billingMonthOf(todayISO()),
  viewYear: new Date().getFullYear(),
  filters: { from: '', to: '', type: '', category: '', min: '', max: '', text: '', uncheckedOnly: false },
  sort: { key: 'date', dir: 'desc' },
  categoryTouchedByUser: false
};
const charts = {};

// ---------- persistence ----------
function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return clone(DEFAULT_DATA);
    const parsed = JSON.parse(raw);
    return { ...clone(DEFAULT_DATA), ...parsed,
      categories: { ...DEFAULT_DATA.categories, ...(parsed.categories || {}) } };
  } catch {
    return clone(DEFAULT_DATA);
  }
}
function saveData() { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
function clone(o) { return JSON.parse(JSON.stringify(o)); }

// ---------- utils ----------
function todayISO() {
  const d = new Date();
  const y = d.getFullYear(), m = String(d.getMonth()+1).padStart(2,'0'), day = String(d.getDate()).padStart(2,'0');
  return `${y}-${m}-${day}`;
}
function todayYM() { return todayISO().slice(0,7); }
function fmtYen(n) { return '¥' + Math.round(n).toLocaleString('ja-JP'); }
function shiftMonth(ym, delta) {
  const [y,m] = ym.split('-').map(Number);
  const d = new Date(y, m-1+delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
}
function newId() { return data.nextId++; }

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => t.classList.remove('show'), 2000);
}

// ---------- tab switching ----------
function setTab(name) {
  state.tab = name;
  document.querySelectorAll('.tab-btn').forEach(b => {
    const isActive = b.dataset.tab === name;
    b.classList.toggle('active', isActive);
    b.setAttribute('aria-selected', isActive ? 'true' : 'false');
  });
  document.querySelectorAll('.tab-content').forEach(s => s.classList.toggle('active', s.id === `tab-${name}`));
  render();
}

// ---------- render entry ----------
function render() {
  switch (state.tab) {
    case 'dashboard': renderDashboard(); break;
    case 'year': renderYear(); break;
    case 'transactions': renderTransactions(); break;
    case 'add': renderAddForm(); renderTemplates(); break;
    case 'budget': renderBudget(); break;
    case 'recurring': renderRecurring(); break;
    case 'subs': renderSubs(); break;
    case 'annual': renderAnnual(); break;
    case 'tax': renderTax(); break;
    case 'settings': renderSettings(); break;
  }
  updateDemoUI();
}

function chartTextColor() {
  return getComputedStyle(document.body).getPropertyValue('--text-muted').trim() || '#6b7280';
}
function chartGridColor() {
  return getComputedStyle(document.body).getPropertyValue('--border').trim() || '#e5e7eb';
}

function applyTheme() {
  const dark = (data.prefs && data.prefs.theme === 'dark');
  document.body.classList.toggle('dark', dark);
  const btn = document.getElementById('theme-toggle');
  if (btn) btn.textContent = dark ? '☀️' : '🌙';
}

// ---------- dashboard ----------
function txInMonth(tx, ym) { return tx.date.slice(0,7) === ym; }

// 締め月（前月21日〜当月20日）
function billingMonthOf(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (d <= 20) return `${y}-${String(m).padStart(2,'0')}`;
  const dt = new Date(y, m, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}`;
}
function billingMonthRange(ym) {
  const [y, m] = ym.split('-').map(Number);
  const start = new Date(y, m - 2, 21);
  const end = new Date(y, m - 1, 20);
  const fmt = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  return { start: fmt(start), end: fmt(end) };
}
function billingMonthLabel(ym) {
  const r = billingMonthRange(ym);
  return r.start.replace(/-/g,'/') + ' 〜 ' + r.end.replace(/-/g,'/');
}
function txInBillingMonth(tx, ym) { return billingMonthOf(tx.date) === ym; }

function renderDashboard() {
  document.getElementById('view-month').value = state.viewMonth;
  const rangeEl = document.getElementById('month-range');
  if (rangeEl) rangeEl.textContent = '(' + billingMonthLabel(state.viewMonth) + ')';

  const monthTx = data.transactions.filter(t => txInBillingMonth(t, state.viewMonth));
  const income = sumBy(monthTx, t => t.type === 'income' ? t.amount : 0);
  const expense = sumBy(monthTx, t => t.type === 'expense' ? t.amount : 0);
  const balance = income - expense;

  document.getElementById('sum-income').textContent = fmtYen(income);
  document.getElementById('sum-expense').textContent = fmtYen(expense);
  const balEl = document.getElementById('sum-balance');
  balEl.textContent = fmtYen(balance);
  balEl.classList.toggle('negative', balance < 0);

  renderPrediction(monthTx);
  renderSavingsGoal(monthTx);
  renderCategoryChart(monthTx);
  renderTrendChart();
  renderBudgetProgress(monthTx);
}

function renderSavingsGoal(monthTx) {
  const block = document.getElementById('savings-block');
  const targetDisp = document.getElementById('savings-target-display');
  const editArea = document.getElementById('savings-edit');
  const progress = document.getElementById('savings-progress');

  // Only show for current month
  if (state.viewMonth !== todayYM()) { block.hidden = true; return; }
  block.hidden = false;
  editArea.hidden = true;

  const goal = (data.prefs && data.prefs.savingsGoal) || 0;
  if (goal <= 0) {
    targetDisp.textContent = '未設定';
    progress.hidden = true;
    return;
  }
  targetDisp.textContent = fmtYen(goal);

  const income = sumBy(monthTx.filter(t => t.type === 'income'), t => t.amount);
  const expense = sumBy(monthTx.filter(t => t.type === 'expense'), t => t.amount);
  const saved = income - expense;
  const pct = (saved / goal) * 100;

  const fill = document.getElementById('savings-bar-fill');
  fill.style.width = Math.max(0, Math.min(100, pct)) + '%';
  fill.className = 'savings-bar-fill' + (saved >= goal ? ' achieved' : saved < 0 ? ' negative' : '');

  let meta = '';
  if (saved >= goal) meta = `🎉 目標達成（+${fmtYen(saved - goal)} 余裕）`;
  else if (saved < 0) meta = `今月は ${fmtYen(-saved)} 支出超過`;
  else meta = `現在 ${fmtYen(saved)} ／ 達成まで残り ${fmtYen(goal - saved)} (${pct.toFixed(0)}%)`;
  document.getElementById('savings-meta').textContent = meta;
  progress.hidden = false;
}

function renderPrediction(monthTx) {
  const strip = document.getElementById('prediction-strip');
  const currentBillingYM = billingMonthOf(todayISO());
  if (state.viewMonth !== currentBillingYM) { strip.hidden = true; return; }
  const range = billingMonthRange(state.viewMonth);
  const startDate = new Date(range.start);
  const endDate = new Date(range.end);
  const today = new Date(); today.setHours(0,0,0,0);
  const totalDays = Math.round((endDate - startDate) / 86400000) + 1;
  const daysPassed = Math.max(1, Math.min(totalDays, Math.round((today - startDate) / 86400000) + 1));
  const expense = sumBy(monthTx.filter(t => t.type === 'expense'), t => t.amount);
  if (expense === 0) { strip.hidden = true; return; }

  const predicted = Math.round((expense / daysPassed) * totalDays);
  const budgetTotal = Object.values(data.budgets).reduce((a, b) => a + (b || 0), 0);

  document.getElementById('prediction-value').textContent = fmtYen(predicted);
  let meta = `現在 ${fmtYen(expense)} ・ ${daysPassed}/${totalDays}日経過`;
  let over = false;
  if (budgetTotal > 0) {
    const diff = predicted - budgetTotal;
    if (diff > 0) { meta += ` ／ 予算合計 ${fmtYen(budgetTotal)} を ${fmtYen(diff)} 超過見込み`; over = true; }
    else { meta += ` ／ 予算合計 ${fmtYen(budgetTotal)} 以内`; }
  }
  document.getElementById('prediction-meta').textContent = meta;
  strip.classList.toggle('over', over);
  strip.hidden = false;
}

function sumBy(arr, fn) { return arr.reduce((s,x) => s + fn(x), 0); }

function renderCategoryChart(monthTx) {
  const byCat = {};
  monthTx.filter(t => t.type === 'expense').forEach(t => {
    byCat[t.category] = (byCat[t.category] || 0) + t.amount;
  });
  const entries = Object.entries(byCat).sort((a,b) => b[1] - a[1]);
  const canvas = document.getElementById('chart-category');
  const empty = document.getElementById('chart-category-empty');
  if (charts.category) { charts.category.destroy(); charts.category = null; }
  if (entries.length === 0) {
    canvas.style.display = 'none';
    empty.classList.add('show');
    return;
  }
  canvas.style.display = '';
  empty.classList.remove('show');
  charts.category = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: entries.map(e => e[0]),
      datasets: [{ data: entries.map(e => e[1]), backgroundColor: PALETTE, borderWidth: 0 }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { position: 'right', labels: { font: { size: 11 }, color: chartTextColor() } },
        tooltip: { callbacks: { label: ctx => `${ctx.label}: ${fmtYen(ctx.parsed)}` } }
      }
    }
  });
}

function renderTrendChart() {
  const months = [];
  for (let i = 5; i >= 0; i--) months.push(shiftMonth(state.viewMonth, -i));
  const incomeArr = months.map(ym => sumBy(data.transactions.filter(t => t.type === 'income' && txInBillingMonth(t, ym)), t => t.amount));
  const expenseArr = months.map(ym => sumBy(data.transactions.filter(t => t.type === 'expense' && txInBillingMonth(t, ym)), t => t.amount));
  const canvas = document.getElementById('chart-trend');
  if (charts.trend) { charts.trend.destroy(); charts.trend = null; }
  charts.trend = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: months.map(m => m.slice(5)+'月'),
      datasets: [
        { label: '収入', data: incomeArr, backgroundColor: '#10b981' },
        { label: '支出', data: expenseArr, backgroundColor: '#ef4444' }
      ]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { labels: { color: chartTextColor() } },
        tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: ${fmtYen(ctx.parsed.y)}` } }
      },
      scales: {
        x: { ticks: { color: chartTextColor() }, grid: { color: chartGridColor() } },
        y: { ticks: { color: chartTextColor(), callback: v => '¥' + v.toLocaleString() }, grid: { color: chartGridColor() } }
      }
    }
  });
}

function renderBudgetProgress(monthTx) {
  const list = document.getElementById('budget-progress-list');
  const budgetCats = Object.keys(data.budgets).filter(c => data.budgets[c] > 0);
  if (budgetCats.length === 0) {
    list.innerHTML = '<div class="hint" style="margin:0">予算は未設定です。「予算」タブから設定できます。</div>';
    return;
  }
  list.innerHTML = '';
  budgetCats.forEach(cat => {
    const spent = sumBy(monthTx.filter(t => t.type === 'expense' && t.category === cat), t => t.amount);
    const budget = data.budgets[cat];
    const pct = Math.min(100, (spent / budget) * 100);
    const cls = spent > budget ? 'over' : (pct >= 80 ? 'warn' : '');
    const row = document.createElement('div');
    row.className = 'bp-row';
    row.innerHTML = `
      <div>${escapeHtml(cat)}</div>
      <div class="bp-bar"><div class="bp-bar-fill ${cls}" style="width:${pct}%"></div></div>
      <div class="bp-num">${fmtYen(spent)} / ${fmtYen(budget)}</div>
    `;
    list.appendChild(row);
  });
}

// ---------- transactions ----------
function renderTransactions() {
  populateFilterCategorySelect();
  const filtered = applyFilters(data.transactions);
  const sorted = applySort(filtered);

  // summary
  const inc = sumBy(filtered.filter(t => t.type === 'income'), t => t.amount);
  const exp = sumBy(filtered.filter(t => t.type === 'expense'), t => t.amount);
  const checked = filtered.filter(t => t.checked).length;
  document.getElementById('tx-summary').textContent =
    `${filtered.length}件（確認済 ${checked}）  ／  収入 ${fmtYen(inc)}  支出 ${fmtYen(exp)}  収支 ${fmtYen(inc-exp)}`;

  const tbody = document.getElementById('tx-tbody');
  tbody.innerHTML = '';
  document.getElementById('tx-empty').classList.toggle('show', sorted.length === 0);

  sorted.forEach(t => {
    const tr = document.createElement('tr');
    if (t.checked) tr.classList.add('row-checked');
    tr.innerHTML = `
      <td class="col-check"><input type="checkbox" data-check="${t.id}" ${t.checked ? 'checked' : ''}></td>
      <td>${t.date}</td>
      <td class="type-${t.type}">${t.type === 'income' ? '収入' : '支出'}</td>
      <td>${escapeHtml(t.category)}</td>
      <td class="num">${fmtYen(t.amount)}</td>
      <td>${escapeHtml(t.memo || '')}</td>
      <td>
        <button class="icon-btn" data-edit="${t.id}">編集</button>
        <button class="icon-btn" data-del="${t.id}">削除</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function applyFilters(txs) {
  const f = state.filters;
  return txs.filter(t => {
    if (f.from && t.date < f.from) return false;
    if (f.to && t.date > f.to) return false;
    if (f.type && t.type !== f.type) return false;
    if (f.category && t.category !== f.category) return false;
    if (f.min !== '' && t.amount < Number(f.min)) return false;
    if (f.max !== '' && t.amount > Number(f.max)) return false;
    if (f.text && !(t.memo || '').toLowerCase().includes(f.text.toLowerCase())) return false;
    if (f.uncheckedOnly && t.checked) return false;
    return true;
  });
}
function applySort(txs) {
  const { key, dir } = state.sort;
  const mult = dir === 'asc' ? 1 : -1;
  return [...txs].sort((a,b) => {
    if (a[key] < b[key]) return -1*mult;
    if (a[key] > b[key]) return 1*mult;
    return 0;
  });
}

function populateFilterCategorySelect() {
  const sel = document.getElementById('filter-category');
  const current = sel.value;
  const all = [...data.categories.income, ...data.categories.expense];
  const unique = [...new Set(all)];
  sel.innerHTML = '<option value="">すべて</option>' + unique.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  sel.value = current;
}

// ---------- add / edit form ----------
function renderAddForm() {
  const id = document.getElementById('edit-id').value;
  if (!id) {
    document.getElementById('form-title').textContent = '取引を追加';
    document.getElementById('in-date').value = todayISO();
    document.getElementById('in-type').value = 'expense';
    document.getElementById('in-amount').value = '';
    document.getElementById('in-memo').value = '';
  }
  document.getElementById('amount-eval').textContent = '';
  refreshCategorySelect(document.getElementById('in-category'), document.getElementById('in-type').value);
}

function refreshCategorySelect(sel, type, selected) {
  const cats = data.categories[type] || [];
  const cur = selected !== undefined ? selected : sel.value;
  sel.innerHTML = cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  if (cats.includes(cur)) sel.value = cur;
}

function startEdit(id) {
  const t = data.transactions.find(x => x.id === id);
  if (!t) return;
  setTab('add');
  document.getElementById('edit-id').value = String(t.id);
  document.getElementById('form-title').textContent = '取引を編集';
  document.getElementById('in-date').value = t.date;
  document.getElementById('in-type').value = t.type;
  refreshCategorySelect(document.getElementById('in-category'), t.type, t.category);
  document.getElementById('in-amount').value = t.amount;
  document.getElementById('in-memo').value = t.memo || '';
  state.categoryTouchedByUser = true;  // editing existing: don't auto-change
}

function resetAddForm() {
  document.getElementById('edit-id').value = '';
  state.categoryTouchedByUser = false;
  renderAddForm();
}

// ---------- budget ----------
function renderBudget() {
  const list = document.getElementById('budget-list');
  list.innerHTML = '';
  data.categories.expense.forEach(cat => {
    const row = document.createElement('div');
    row.className = 'budget-row';
    const val = data.budgets[cat] || '';
    row.innerHTML = `
      <div>${escapeHtml(cat)}</div>
      <input type="number" min="0" step="100" data-budget-cat="${escapeHtml(cat)}" value="${val}" placeholder="月予算" />
    `;
    list.appendChild(row);
  });
}

// ---------- recurring ----------
function renderRecurring() {
  refreshCategorySelect(document.getElementById('r-category'), document.getElementById('r-type').value);

  const tbody = document.getElementById('recurring-tbody');
  tbody.innerHTML = '';
  document.getElementById('recurring-empty').classList.toggle('show', data.recurring.length === 0);

  data.recurring.forEach(r => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHtml(r.label)}</td>
      <td>${r.day}日</td>
      <td class="type-${r.type}">${r.type === 'income' ? '収入' : '支出'}</td>
      <td>${escapeHtml(r.category)}</td>
      <td class="num">${fmtYen(r.amount)}</td>
      <td>
        <button class="icon-btn" data-edit-r="${r.id}">編集</button>
        <button class="icon-btn" data-del-r="${r.id}">削除</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function resetRecurringForm() {
  document.getElementById('recurring-edit-id').value = '';
  document.getElementById('recurring-form-title').textContent = '固定費を追加';
  document.getElementById('recurring-form').reset();
  document.getElementById('r-day').value = 1;
  refreshCategorySelect(document.getElementById('r-category'), document.getElementById('r-type').value);
}

function applyRecurringForCurrentMonth() {
  if (data.recurring.length === 0) {
    showToast('固定費が登録されていません');
    return;
  }
  const ym = todayYM();
  let added = 0, skipped = 0;
  data.recurring.forEach(r => {
    const lastDay = new Date(Number(ym.slice(0,4)), Number(ym.slice(5,7)), 0).getDate();
    const day = Math.min(r.day, lastDay);
    const dateStr = `${ym}-${String(day).padStart(2,'0')}`;
    const dup = data.transactions.some(t =>
      t.date === dateStr && t.type === r.type && t.category === r.category &&
      t.amount === r.amount && (t.memo || '') === (r.memo || '') && t._recurringId === r.id
    );
    if (dup) { skipped++; return; }
    data.transactions.push({
      id: newId(),
      date: dateStr,
      type: r.type,
      category: r.category,
      amount: r.amount,
      memo: r.memo || '',
      _recurringId: r.id
    });
    added++;
  });
  saveData();
  render();
  showToast(`${added}件追加${skipped ? `（${skipped}件は登録済み）` : ''}`);
}

// ---------- subscriptions ----------
function renderSubs() {
  refreshCategorySelect(document.getElementById('s-category'), 'expense');

  const subs = data.subscriptions;
  const total = sumBy(subs, s => s.amount);

  const ym = todayYM();
  const monthExp = sumBy(
    data.transactions.filter(t => txInMonth(t, ym) && t.type === 'expense'),
    t => t.amount
  );
  const pct = monthExp > 0 ? (total / monthExp) * 100 : null;

  document.getElementById('sub-total').textContent = fmtYen(total);
  document.getElementById('sub-percent').textContent = pct === null ? '—' : pct.toFixed(1) + '%';
  document.getElementById('sub-count').textContent = subs.length + '件';

  const byCat = {};
  subs.forEach(s => { byCat[s.category] = (byCat[s.category] || 0) + s.amount; });
  renderSubChart(byCat);

  const tbody = document.getElementById('sub-tbody');
  tbody.innerHTML = '';
  document.getElementById('sub-empty').classList.toggle('show', subs.length === 0);

  const sorted = [...subs].sort((a, b) => b.amount - a.amount);
  sorted.forEach(s => {
    const share = total > 0 ? ((s.amount / total) * 100).toFixed(1) + '%' : '—';
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHtml(s.name)}</td>
      <td>${escapeHtml(s.category)}</td>
      <td class="num">${fmtYen(s.amount)}</td>
      <td class="num">${share}</td>
      <td>${escapeHtml(s.memo || '')}</td>
      <td>
        <button class="icon-btn" data-edit-sub="${s.id}">編集</button>
        <button class="icon-btn" data-del-sub="${s.id}">削除</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function resetSubForm() {
  document.getElementById('sub-edit-id').value = '';
  document.getElementById('sub-form-title').textContent = 'サブスクを追加';
  document.getElementById('sub-form').reset();
  refreshCategorySelect(document.getElementById('s-category'), 'expense');
}

function renderSubChart(byCat) {
  const entries = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const canvas = document.getElementById('chart-sub-category');
  const empty = document.getElementById('chart-sub-empty');
  if (charts.subCat) { charts.subCat.destroy(); charts.subCat = null; }
  if (entries.length === 0) {
    canvas.style.display = 'none';
    empty.classList.add('show');
    return;
  }
  canvas.style.display = '';
  empty.classList.remove('show');
  charts.subCat = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: entries.map(e => e[0]),
      datasets: [{ data: entries.map(e => e[1]), backgroundColor: PALETTE, borderWidth: 0 }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { position: 'right', labels: { font: { size: 11 }, color: chartTextColor() } },
        tooltip: { callbacks: { label: ctx => `${ctx.label}: ${fmtYen(ctx.parsed)}` } }
      }
    }
  });
}

// ---------- year report ----------
function renderYear() {
  const year = state.viewYear;
  document.getElementById('view-year').value = year;

  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const incomeArr = months.map(ym => sumBy(data.transactions.filter(t => t.type === 'income' && txInMonth(t, ym)), t => t.amount));
  const expenseArr = months.map(ym => sumBy(data.transactions.filter(t => t.type === 'expense' && txInMonth(t, ym)), t => t.amount));

  const totalIncome = incomeArr.reduce((a, b) => a + b, 0);
  const totalExpense = expenseArr.reduce((a, b) => a + b, 0);
  const expMonths = expenseArr.filter(v => v > 0).length || 1;

  document.getElementById('year-income').textContent = fmtYen(totalIncome);
  document.getElementById('year-expense').textContent = fmtYen(totalExpense);
  document.getElementById('year-balance').textContent = fmtYen(totalIncome - totalExpense);
  document.getElementById('year-avg').textContent = fmtYen(totalExpense / expMonths);
  document.getElementById('year-sub-total').textContent = fmtYen(sumBy(data.subscriptions, s => s.amount) * 12);

  renderYearMonthlyChart(months, incomeArr, expenseArr);

  const byCat = {};
  data.transactions.filter(t => t.type === 'expense' && t.date.startsWith(year + '-')).forEach(t => {
    byCat[t.category] = (byCat[t.category] || 0) + t.amount;
  });
  renderYearCategoryChart(byCat);

  renderCashflow();
}

function renderCashflow() {
  const currentBalance = (data.prefs && data.prefs.currentBalance) || 0;
  document.getElementById('cashflow-balance-input').value = currentBalance || '';

  const past = [];
  for (let i = 1; i <= 3; i++) past.push(shiftMonth(todayYM(), -i));
  const recentIncome = past.map(ym => sumBy(data.transactions.filter(t => t.type === 'income' && txInMonth(t, ym)), t => t.amount));
  const recentExpense = past.map(ym => sumBy(data.transactions.filter(t => t.type === 'expense' && txInMonth(t, ym)), t => t.amount));
  const avgIncome = recentIncome.reduce((a, b) => a + b, 0) / 3;
  const avgExpense = recentExpense.reduce((a, b) => a + b, 0) / 3;

  const subMonthly = sumBy(data.subscriptions, s => s.amount);
  const recurIncome = sumBy(data.recurring.filter(r => r.type === 'income'), r => r.amount);
  const recurExpense = sumBy(data.recurring.filter(r => r.type === 'expense'), r => r.amount);

  const predIncome = Math.max(avgIncome, recurIncome);
  const predExpense = Math.max(avgExpense, subMonthly + recurExpense);
  const monthlyDelta = Math.round(predIncome - predExpense);

  const labels = ['現在'];
  const balances = [currentBalance];
  let bal = currentBalance;
  for (let i = 1; i <= 6; i++) {
    bal += monthlyDelta;
    labels.push(shiftMonth(todayYM(), i).slice(5) + '月');
    balances.push(bal);
  }

  if (charts.cashflow) { charts.cashflow.destroy(); charts.cashflow = null; }
  const canvas = document.getElementById('chart-cashflow');
  const positive = monthlyDelta >= 0;
  charts.cashflow = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: '残高予測',
        data: balances,
        borderColor: positive ? '#10b981' : '#ef4444',
        backgroundColor: positive ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)',
        fill: true,
        tension: 0.3,
        pointRadius: 4
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: ctx => fmtYen(ctx.parsed.y) } }
      },
      scales: {
        x: { ticks: { color: chartTextColor() }, grid: { color: chartGridColor() } },
        y: { ticks: { color: chartTextColor(), callback: v => '¥' + v.toLocaleString() }, grid: { color: chartGridColor() } }
      }
    }
  });

  const sign = monthlyDelta >= 0 ? '+' : '';
  let summary = `見込み月収支: ${sign}${fmtYen(monthlyDelta)}（直近3ヶ月平均と固定費・サブスクから算出）`;
  if (currentBalance > 0) {
    summary += `  ／  現在 ${fmtYen(currentBalance)} → 6ヶ月後 ${fmtYen(bal)}`;
  } else {
    summary += '  ／  現在残高を入れると6ヶ月後の残高予測も表示';
  }
  document.getElementById('cashflow-summary').textContent = summary;
}

function renderYearMonthlyChart(months, incomeArr, expenseArr) {
  const canvas = document.getElementById('chart-year-monthly');
  if (charts.yearMonthly) { charts.yearMonthly.destroy(); charts.yearMonthly = null; }
  charts.yearMonthly = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: months.map(m => Number(m.slice(5)) + '月'),
      datasets: [
        { label: '収入', data: incomeArr, backgroundColor: '#10b981' },
        { label: '支出', data: expenseArr, backgroundColor: '#ef4444' }
      ]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { labels: { color: chartTextColor() } },
        tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: ${fmtYen(ctx.parsed.y)}` } }
      },
      scales: {
        x: { ticks: { color: chartTextColor() }, grid: { color: chartGridColor() } },
        y: { ticks: { color: chartTextColor(), callback: v => '¥' + v.toLocaleString() }, grid: { color: chartGridColor() } }
      }
    }
  });
}

function renderYearCategoryChart(byCat) {
  const entries = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const canvas = document.getElementById('chart-year-category');
  const empty = document.getElementById('chart-year-empty');
  if (charts.yearCat) { charts.yearCat.destroy(); charts.yearCat = null; }
  if (entries.length === 0) {
    canvas.style.display = 'none';
    empty.classList.add('show');
    return;
  }
  canvas.style.display = '';
  empty.classList.remove('show');
  charts.yearCat = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: entries.map(e => e[0]),
      datasets: [{ label: '年間支出', data: entries.map(e => e[1]), backgroundColor: PALETTE }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: ctx => fmtYen(ctx.parsed.x) } }
      },
      scales: {
        x: { ticks: { color: chartTextColor(), callback: v => '¥' + v.toLocaleString() }, grid: { color: chartGridColor() } },
        y: { ticks: { color: chartTextColor() }, grid: { color: chartGridColor() } }
      }
    }
  });
}

// ---------- annual fees ----------
function renderAnnual() {
  refreshCategorySelect(document.getElementById('a-category'), 'expense');

  const items = data.annualFees || [];
  const total = sumBy(items, a => a.amount);
  const monthlyAvg = items.length ? total / 12 : 0;

  document.getElementById('annual-total').textContent = fmtYen(total);
  document.getElementById('annual-monthly-avg').textContent = fmtYen(Math.round(monthlyAvg));
  document.getElementById('annual-count').textContent = items.length + '件';

  const byMonth = Array(12).fill(0);
  items.forEach(a => { byMonth[(Number(a.month) || 1) - 1] += a.amount; });
  renderAnnualChart(byMonth);

  const tbody = document.getElementById('annual-tbody');
  tbody.innerHTML = '';
  document.getElementById('annual-empty').classList.toggle('show', items.length === 0);

  const sorted = [...items].sort((a, b) => (a.month - b.month) || (b.amount - a.amount));
  sorted.forEach(a => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHtml(a.name)}</td>
      <td>${escapeHtml(a.category)}</td>
      <td>${a.month}月</td>
      <td class="num">${fmtYen(a.amount)}</td>
      <td class="num">${fmtYen(Math.round(a.amount / 12))}</td>
      <td>${escapeHtml(a.memo || '')}</td>
      <td>
        <button class="icon-btn" data-edit-annual="${a.id}">編集</button>
        <button class="icon-btn" data-del-annual="${a.id}">削除</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function resetAnnualForm() {
  document.getElementById('annual-edit-id').value = '';
  document.getElementById('annual-form-title').textContent = '年会費を追加';
  document.getElementById('annual-form').reset();
  document.getElementById('a-month').value = String(new Date().getMonth() + 1);
  refreshCategorySelect(document.getElementById('a-category'), 'expense');
}

function renderAnnualChart(byMonth) {
  const canvas = document.getElementById('chart-annual-monthly');
  const empty = document.getElementById('chart-annual-empty');
  if (charts.annual) { charts.annual.destroy(); charts.annual = null; }
  if (byMonth.every(v => v === 0)) {
    canvas.style.display = 'none';
    empty.classList.add('show');
    return;
  }
  canvas.style.display = '';
  empty.classList.remove('show');
  charts.annual = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: Array.from({ length: 12 }, (_, i) => (i + 1) + '月'),
      datasets: [{ label: '年会費', data: byMonth, backgroundColor: '#4f46e5' }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: ctx => fmtYen(ctx.parsed.y) } }
      },
      scales: {
        x: { ticks: { color: chartTextColor() }, grid: { color: chartGridColor() } },
        y: { ticks: { color: chartTextColor(), callback: v => '¥' + v.toLocaleString() }, grid: { color: chartGridColor() } }
      }
    }
  });
}

// ---------- tax suggestions ----------
function renderTax() {
  const year = state.viewYear;
  document.getElementById('tax-year').value = year;
  const override = (data.prefs && data.prefs.incomeOverride) || 0;
  document.getElementById('tax-income-override').value = override || '';

  const yearTx = data.transactions.filter(t => t.date.startsWith(year + '-'));
  const salaryFromTx = sumBy(yearTx.filter(t => t.type === 'income' && t.category === '給料'), t => t.amount);
  const annualIncome = override > 0 ? override : salaryFromTx;

  const items = [];

  // 医療費控除
  const medical = sumBy(yearTx.filter(t => t.type === 'expense' && t.category === '医療費'), t => t.amount);
  const medThreshold = annualIncome >= 2000000 || annualIncome === 0 ? 100000 : Math.round(annualIncome * 0.05);
  if (medical > medThreshold) {
    const deductable = medical - medThreshold;
    items.push({
      title: '医療費控除',
      status: 'eligible',
      detail: `今年の医療費: ${fmtYen(medical)}\nしきい値: ${fmtYen(medThreshold)}\n控除対象額: ${fmtYen(deductable)}\n節税見込み: 約 ${fmtYen(Math.round(deductable * 0.2))}（税率20%想定）`,
      action: '確定申告で「医療費控除」。領収書・明細を保管し、医療費控除の明細書を作成。'
    });
  } else if (medical >= 12000) {
    items.push({
      title: 'セルフメディケーション税制',
      status: 'maybe',
      detail: `医療費 ${fmtYen(medical)} はしきい値未満ですが、OTC医薬品（ドラッグストア購入の対象品）が ¥12,000超 あれば、上限¥88,000まで控除可能。`,
      action: '医療費控除との選択制。レシートに対象マーク有無を確認。健康診断などの取り組み実施が条件。'
    });
  }

  // ふるさと納税
  if (annualIncome >= 2000000) {
    const rate = annualIncome < 3000000 ? 0.008
              : annualIncome < 5000000 ? 0.012
              : annualIncome < 7000000 ? 0.014
              : annualIncome < 10000000 ? 0.016
              : 0.019;
    const limit = Math.round(annualIncome * rate / 1000) * 1000;
    items.push({
      title: 'ふるさと納税',
      status: 'recommended',
      detail: `想定年収: ${fmtYen(annualIncome)}${override ? '（手入力）' : '（給料合計から）'}\n寄付上限の目安: 約 ${fmtYen(limit)}\n自己負担 ¥2,000 で実質 ${fmtYen(Math.max(0, limit - 2000))} 分の住民税・所得税が減額。`,
      action: '上限は家族構成や他控除で変動。各サイトのシミュレータで正確な金額を確認してから寄付。'
    });
  } else if (annualIncome === 0) {
    items.push({
      title: 'ふるさと納税',
      status: 'check',
      detail: '年収が未入力です。上の「概算年収」を入れると、寄付上限の目安が出せます。',
      action: '給料を家計簿に入力しない場合は、給与明細の源泉徴収票などから手入力。'
    });
  }

  // 保険料控除
  const insurance = sumBy(
    yearTx.filter(t => t.type === 'expense' && /保険|生命|医療保険|地震/.test((t.memo || '') + t.category)),
    t => t.amount
  );
  if (insurance > 0) {
    items.push({
      title: '生命保険料控除 / 地震保険料控除',
      status: 'check',
      detail: `保険関連の支出: ${fmtYen(insurance)} / 年\n生命保険料は最大¥120,000、地震保険料は最大¥50,000まで所得控除（種類・契約時期で変動）。`,
      action: '会社員は年末調整、その他は確定申告。保険会社から届く「控除証明書」を提出。'
    });
  }

  // サブスク見直し
  const subMonthly = sumBy(data.subscriptions, s => s.amount);
  if (subMonthly > 0) {
    const subAnnual = subMonthly * 12;
    const monthExp = (yearTx.length > 0)
      ? sumBy(yearTx.filter(t => t.type === 'expense'), t => t.amount) / Math.max(1, new Set(yearTx.filter(t => t.type === 'expense').map(t => t.date.slice(0,7))).size)
      : 0;
    const ratio = monthExp > 0 ? subMonthly / monthExp * 100 : 0;
    if (subAnnual >= 30000 || ratio >= 5) {
      items.push({
        title: 'サブスク見直し',
        status: ratio >= 10 ? 'attention' : 'note',
        detail: `月額合計: ${fmtYen(subMonthly)} / 年間: ${fmtYen(subAnnual)}${ratio > 0 ? `\n月支出に占める割合: ${ratio.toFixed(1)}%` : ''}`,
        action: '「サブスク」タブで一覧確認。3ヶ月以上使っていないものは解約を検討。'
      });
    }
  }

  // 通信費見直し
  const commsByMonth = {};
  yearTx.filter(t => t.type === 'expense' && t.category === '通信費').forEach(t => {
    const ym = t.date.slice(0,7);
    commsByMonth[ym] = (commsByMonth[ym] || 0) + t.amount;
  });
  const commsMonths = Object.values(commsByMonth);
  const commsAvg = commsMonths.length ? commsMonths.reduce((a,b) => a+b, 0) / commsMonths.length : 0;
  if (commsAvg > 10000) {
    items.push({
      title: '通信費の見直し',
      status: 'attention',
      detail: `通信費の月平均: ${fmtYen(Math.round(commsAvg))}\n格安SIM（楽天モバイル、povo、ahamo、LINEMO等）への変更で、月¥3,000前後まで下がる例も。\n年間 ${fmtYen(Math.round((commsAvg - 3000) * 12))} 程度の削減余地。`,
      action: '現在のプランとデータ使用量を確認してから検討。家族割・光回線とのセットも比較。'
    });
  }

  // 副業収入 → 確定申告
  const sideJob = sumBy(yearTx.filter(t => t.type === 'income' && t.category === '副業'), t => t.amount);
  if (sideJob > 200000) {
    items.push({
      title: '確定申告（副業収入）',
      status: 'required',
      detail: `副業収入: ${fmtYen(sideJob)} / 年\n給与所得者は副業所得が年20万円超で確定申告が必要。経費を計上して節税できます。`,
      action: '青色申告は最大65万円控除。事業所得 or 雑所得の判定にも注意。'
    });
  } else if (sideJob > 0) {
    items.push({
      title: '副業収入の扱い',
      status: 'check',
      detail: `副業収入: ${fmtYen(sideJob)} / 年\n20万円以下でも住民税申告は必要。経費を引いた所得で判定。`,
      action: '念のため記帳と領収書保管。年末調整の対象外。'
    });
  }

  // 寄付金控除
  const donation = sumBy(yearTx.filter(t => t.type === 'expense' && /寄付|寄附|ふるさと/.test((t.memo || '') + t.category)), t => t.amount);
  if (donation > 0) {
    items.push({
      title: '寄付金控除',
      status: 'eligible',
      detail: `寄付関連の支出: ${fmtYen(donation)} / 年\nふるさと納税は寄付金控除の一種。NPO・認定団体への寄付も同様に控除対象。`,
      action: '寄付先からの「受領証明書」を保管。確定申告またはワンストップ特例（ふるさと納税のみ）。'
    });
  }

  // 高額家電・教育系（住宅ローン・教育訓練給付金の参考表示）
  const learning = sumBy(yearTx.filter(t => t.type === 'expense' && /教育|学費|塾|スクール|講座|研修|資格/.test((t.memo || '') + t.category)), t => t.amount);
  if (learning > 50000) {
    items.push({
      title: '教育訓練給付金 / 学資保険',
      status: 'maybe',
      detail: `教育・学習関連の支出: ${fmtYen(learning)} / 年\n厚労省指定講座なら受講料の20〜70%が給付対象（教育訓練給付金）。`,
      action: 'ハローワークで対象講座か確認。学資保険は契約者貸付や控除の活用も。'
    });
  }

  // iDeCo / 新NISA (always show as info)
  items.push({
    title: 'iDeCo / 新NISA の活用',
    status: 'info',
    detail: 'iDeCo: 掛金が全額所得控除（年14.4万〜81.6万円、職業で上限変動）。\n新NISA: 年最大360万円まで運用益が非課税。\n両方併用可。長期の資産形成と節税を両立。',
    action: '銀行・証券会社で口座開設。iDeCoは60歳まで引き出し不可な点に注意。'
  });

  // 給与所得者の特定支出控除
  if (annualIncome > 0 && annualIncome < 10000000) {
    items.push({
      title: '特定支出控除（給与所得者向け）',
      status: 'info',
      detail: '通勤費、転勤の引越し費用、研修費、資格取得費、図書費、衣服費（制服等）が一定額（給与所得控除額の1/2）を超えると控除対象。',
      action: '勤務先の「給与の支払者の証明書」が必要。レシート保管を習慣化。'
    });
  }

  // summary
  const eligibleCount = items.filter(i => i.status === 'eligible' || i.status === 'required').length;
  const summary = `${items.length}件の候補（うち該当・要対応: ${eligibleCount}件）`;
  document.getElementById('tax-summary').textContent = summary;

  renderTaxList(items);
}

function renderTaxList(items) {
  const list = document.getElementById('tax-list');
  list.innerHTML = '';
  if (items.length === 0) {
    list.innerHTML = '<div class="empty show">該当しそうな項目はありませんでした。データが増えると候補が出てきます。</div>';
    return;
  }
  const labelMap = {
    eligible: '該当', recommended: '推奨', attention: '注意',
    required: '要対応', maybe: '可能性あり', check: '要確認',
    info: '参考', note: 'メモ'
  };
  items.forEach(it => {
    const card = document.createElement('div');
    card.className = `tax-card status-${it.status}`;
    card.innerHTML = `
      <div class="tax-header">
        <h3>${escapeHtml(it.title)}</h3>
        <span class="tax-status">${labelMap[it.status] || it.status}</span>
      </div>
      <div class="tax-detail">${escapeHtml(it.detail)}</div>
      <div class="tax-action">${escapeHtml(it.action)}</div>
    `;
    list.appendChild(card);
  });
}

// ---------- category auto-suggest ----------
function suggestCategory(memo, type) {
  if (!memo || memo.length < 1) return null;
  const lower = memo.toLowerCase();
  const matches = data.transactions
    .filter(t => t.type === type && t.memo)
    .filter(t => {
      const m = t.memo.toLowerCase();
      return m === lower || m.includes(lower) || lower.includes(m);
    });
  if (matches.length === 0) return null;
  const counts = {};
  matches.forEach(t => { counts[t.category] = (counts[t.category] || 0) + 1; });
  let best = null, bestN = 0;
  for (const [cat, n] of Object.entries(counts)) {
    if (n > bestN) { best = cat; bestN = n; }
  }
  return best;
}

// ---------- calculator ----------
function evalAmount(expr) {
  if (expr === '' || expr == null) return null;
  const s = String(expr).replace(/[,，\s]/g, '');
  if (!s) return null;
  if (!/^[\d+\-*/().]+$/.test(s)) return null;
  try {
    const v = Function(`"use strict"; return (${s})`)();
    if (typeof v !== 'number' || !isFinite(v) || v < 0) return null;
    return Math.round(v);
  } catch { return null; }
}

// ---------- templates ----------
function renderTemplates() {
  const strip = document.getElementById('templates-strip');
  strip.innerHTML = '';
  if (data.templates.length === 0) {
    strip.innerHTML = '<div class="hint" style="margin:0">よく使う取引を「💾 テンプレに保存」で登録するとここからワンクリック入力できます</div>';
    return;
  }
  data.templates.forEach(t => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'template-btn';
    btn.dataset.tplId = String(t.id);
    btn.innerHTML = `
      <span class="template-label">${escapeHtml(t.label)}</span>
      <span class="template-amount">${fmtYen(t.amount)}</span>
      <span class="template-del" data-del-tpl="${t.id}" title="削除">×</span>
    `;
    strip.appendChild(btn);
  });
}

// ---------- settings: categories ----------
function renderSettings() {
  renderCatList('expense');
  renderCatList('income');
}

function renderCatList(type) {
  const ul = document.getElementById(`cat-${type}-list`);
  ul.innerHTML = '';
  data.categories[type].forEach(cat => {
    const li = document.createElement('li');
    li.innerHTML = `<span>${escapeHtml(cat)}</span><button data-cat-del="${type}|${escapeHtml(cat)}">削除</button>`;
    ul.appendChild(li);
  });
}

// ---------- CSV ----------
function exportCSV() {
  const header = ['date','type','category','amount','memo'];
  const rows = data.transactions.map(t => [t.date, t.type, t.category, t.amount, t.memo || '']);
  const csv = [header, ...rows].map(r => r.map(csvEscape).join(',')).join('\n');
  download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `kakeibo_${todayISO()}.csv`);
}
function csvEscape(v) {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g,'""')}"` : s;
}
function importCSV(text) {
  const lines = parseCSV(text);
  if (lines.length < 2) { showToast('CSVが空です'); return; }
  const header = lines[0].map(h => h.toLowerCase().trim());
  const idx = {
    date: header.indexOf('date'),
    type: header.indexOf('type'),
    category: header.indexOf('category'),
    amount: header.indexOf('amount'),
    memo: header.indexOf('memo')
  };
  if (idx.date < 0 || idx.type < 0 || idx.category < 0 || idx.amount < 0) {
    showToast('CSV形式が不正です(date,type,category,amount,memo)');
    return;
  }
  // 重複判定: 既存データに 日付 + 金額 が一致するものがあればスキップ。
  // 収支区分・カテゴリ・メモは無視（再分類して再インポートしても弾けるように）。
  // 同一CSV内の同日同額は別取引として通す（同じ日に同額の別買いがあり得るため）。
  // existingCounts は既存トランザクションのスナップショットのみで、CSV内の追加は加算しない。
  // 既存側に同日同額が複数ある場合に CSV の複数行を弾きすぎないよう、カウント方式にする。
  const existingCounts = new Map();
  for (const t of data.transactions) {
    const k = `${t.date}|${t.amount}`;
    existingCounts.set(k, (existingCounts.get(k) || 0) + 1);
  }
  let added = 0, dup = 0;
  for (let i = 1; i < lines.length; i++) {
    const row = lines[i];
    if (row.length === 1 && row[0] === '') continue;
    const type = row[idx.type] === 'income' ? 'income' : 'expense';
    const category = row[idx.category] || 'その他';
    const amount = Number(row[idx.amount]) || 0;
    const memo = idx.memo >= 0 ? (row[idx.memo] || '') : '';
    if (!row[idx.date] || amount <= 0) continue;

    const key = `${row[idx.date]}|${amount}`;
    const remaining = existingCounts.get(key) || 0;
    if (remaining > 0) {
      // 既存側にまだ未消費の一致がある → スキップしつつカウンタを減らす
      existingCounts.set(key, remaining - 1);
      dup++;
      continue;
    }

    if (!data.categories[type].includes(category)) data.categories[type].push(category);
    data.transactions.push({ id: newId(), date: row[idx.date], type, category, amount, memo });
    added++;
  }
  saveData();
  render();
  showToast(`${added}件インポート${dup > 0 ? `（${dup}件は既存と日付・金額が一致のためスキップ）` : ''}`);
}
function parseCSV(text) {
  const out = [];
  let row = [], cur = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"' && text[i+1] === '"') { cur += '"'; i++; }
      else if (c === '"') inQ = false;
      else cur += c;
    } else {
      if (c === '"') inQ = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n') { row.push(cur); out.push(row); row = []; cur = ''; }
      else if (c === '\r') { /* skip */ }
      else cur += c;
    }
  }
  if (cur !== '' || row.length) { row.push(cur); out.push(row); }
  return out;
}
function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 100);
}

// ---------- 重複検出 ----------
// 日付 + 金額 が一致するものをグループ化。
// 各グループの先頭1件（最も古いID）を残して残りを削除対象とする。
function findDuplicates() {
  const groups = new Map(); // key -> tx[]
  for (const t of data.transactions) {
    const k = `${t.date}|${t.amount}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  const dupGroups = [];
  const removeIds = [];
  for (const [k, arr] of groups) {
    if (arr.length < 2) continue;
    // ID 昇順（先に入力したものを先頭に）
    arr.sort((a, b) => a.id - b.id);
    dupGroups.push(arr);
    for (let i = 1; i < arr.length; i++) removeIds.push(arr[i].id);
  }
  // 日付昇順で並べ替え（表示用）
  dupGroups.sort((a, b) => a[0].date.localeCompare(b[0].date));
  return { dupGroups, removeIds };
}

function showDedupResult({ dupGroups, removeIds }, didApply) {
  const el = document.getElementById('dedup-result');
  if (!el) return;
  if (dupGroups.length === 0) {
    el.innerHTML = `<p class="hint">重複は見つかりませんでした。</p>`;
    return;
  }
  const typeLabel = t => t.type === 'income' ? '収入' : '支出';
  const rows = dupGroups.map(g => {
    const keep = g[0];
    const dups = g.slice(1);
    const dupList = dups.map(t =>
      `<div class="dedup-dup">削除: ${typeLabel(t)} / ${t.category} / ${escapeHtml(t.memo || '')}</div>`
    ).join('');
    return `<div class="dedup-group">
      <div class="dedup-head">${keep.date} ・ ¥${keep.amount.toLocaleString()}（${dups.length + 1}件）</div>
      <div class="dedup-keep">残す: ${typeLabel(keep)} / ${keep.category} / ${escapeHtml(keep.memo || '')}</div>
      ${dupList}
    </div>`;
  }).join('');
  el.innerHTML = `
    <p class="dedup-summary">${dupGroups.length}グループ・${removeIds.length}件が重複として検出されました。</p>
    ${rows}
  `;
}

// ---------- demo data ----------
// ポートフォリオ公開用: 取引が空のときだけ「デモデータを試す」ボタンを表示し、
// 約3ヶ月分の架空データを投入する。投入前のデータは別キーに退避し、
// 「リセット」で投入前の状態へ完全に戻す（実データとの混同防止）。
const DEMO_BACKUP_KEY = 'kakeibo_demo_backup_v1';

function isDemoMode() { return localStorage.getItem(DEMO_BACKUP_KEY) !== null; }

function demoRand(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function demoPick(arr) { return arr[demoRand(0, arr.length - 1)]; }
function demoLastDay(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

// 架空の家計データを生成（店名・メモはすべて架空 or 一般チェーン名のみ）
function buildDemoData() {
  const d = clone(DEFAULT_DATA);
  d.prefs.theme = (data.prefs && data.prefs.theme) || 'light'; // テーマは現在の設定を引き継ぐ
  d.prefs.savingsGoal = 50000;
  d.prefs.currentBalance = 1250000;

  let id = 1;
  const today = todayISO();
  const push = (date, type, category, amount, memo) => {
    if (date > today) return; // 未来日はスキップ
    d.transactions.push({ id: id++, date, type, category, amount, memo });
  };
  const dayOf = (ym, dd) => `${ym}-${String(Math.min(dd, demoLastDay(ym))).padStart(2, '0')}`;
  const randDay = ym => dayOf(ym, demoRand(1, demoLastDay(ym)));

  const months = [];
  for (let i = 3; i >= 0; i--) months.push(shiftMonth(todayYM(), -i));

  months.forEach((ym, mi) => {
    // 収入（月2件: 給料 + 副業）
    push(dayOf(ym, 25), 'income', '給料', 285000, '給与振込');
    push(dayOf(ym, demoRand(26, 28)), 'income', '副業', demoRand(15, 45) * 1000, demoPick(['フリマアプリ売上', 'ハンドメイド販売', 'ライティング報酬']));

    // 固定費系
    push(dayOf(ym, 27), 'expense', '家賃', 85000, '家賃');
    push(dayOf(ym, demoRand(3, 6)), 'expense', '光熱費', demoRand(45, 95) * 100, '電気代');
    push(dayOf(ym, demoRand(10, 14)), 'expense', '光熱費', demoRand(28, 60) * 100, '都市ガス');
    if (mi % 2 === 0) push(dayOf(ym, demoRand(15, 20)), 'expense', '光熱費', demoRand(38, 52) * 100, '水道代（2ヶ月分）');
    push(dayOf(ym, 10), 'expense', '通信費', 2970, 'スマホ料金');
    push(dayOf(ym, 5), 'expense', '通信費', 4950, '光回線');

    // サブスク（取引としても計上）
    push(dayOf(ym, 2), 'expense', '娯楽', 1490, 'Netflix');
    push(dayOf(ym, 15), 'expense', '娯楽', 980, 'Spotify');
    push(dayOf(ym, 8), 'expense', '娯楽', 600, 'Amazonプライム');

    // 食費（スーパー / コンビニ / 外食）
    for (let i = 0, n = demoRand(14, 17); i < n; i++)
      push(randDay(ym), 'expense', '食費', demoRand(15, 48) * 100, demoPick(['ライフ', 'イオン', '業務スーパー', 'まいばすけっと', 'OKストア']));
    for (let i = 0, n = demoRand(12, 16); i < n; i++)
      push(randDay(ym), 'expense', '食費', demoRand(3, 12) * 100, demoPick(['セブン-イレブン', 'ファミリーマート', 'ローソン']));
    for (let i = 0, n = demoRand(7, 10); i < n; i++)
      push(randDay(ym), 'expense', '食費', demoRand(8, 30) * 100, demoPick(['サイゼリヤ', '丸亀製麺', 'マクドナルド', 'スシロー', '大戸屋']));

    // 日用品
    for (let i = 0, n = demoRand(5, 7); i < n; i++)
      push(randDay(ym), 'expense', '日用品', demoRand(4, 28) * 100, demoPick(['マツモトキヨシ', 'ウエルシア', 'ダイソー', 'セリア', 'ニトリ']));

    // 交通費
    for (let i = 0; i < 3; i++)
      push(randDay(ym), 'expense', '交通費', demoPick([1000, 2000, 3000, 5000]), 'Suicaチャージ');

    // 医療費（出ない月もある）
    if (demoRand(0, 1) === 1)
      push(randDay(ym), 'expense', '医療費', demoRand(8, 32) * 100, demoPick(['内科 診察', '調剤薬局', '歯科 定期検診']));

    // 娯楽・衣服・育児・手芸
    for (let i = 0, n = demoRand(2, 4); i < n; i++)
      push(randDay(ym), 'expense', '娯楽', demoRand(8, 35) * 100, demoPick(['映画館', '書店', 'ゲームソフト', 'カラオケ']));
    for (let i = 0, n = demoRand(1, 2); i < n; i++)
      push(randDay(ym), 'expense', '衣服', demoRand(15, 60) * 100, demoPick(['ユニクロ', 'GU', 'しまむら']));
    for (let i = 0, n = demoRand(3, 5); i < n; i++)
      push(randDay(ym), 'expense', '育児', demoRand(10, 40) * 100, demoPick(['西松屋', 'アカチャンホンポ', 'おむつ・ミルク']));
    for (let i = 0, n = demoRand(0, 2); i < n; i++)
      push(randDay(ym), 'expense', '手芸', demoRand(5, 25) * 100, demoPick(['ユザワヤ', '手芸センター', '毛糸・生地']));
  });

  // 予算（達成 / 警告 / 超過 が混ざるように設定）
  d.budgets = { '食費': 70000, '日用品': 10000, '光熱費': 15000, '通信費': 8000, '交通費': 8000, '娯楽': 15000, '衣服': 10000, '育児': 15000 };

  // 固定費・サブスク・年会費・テンプレ
  d.recurring = [
    { id: id++, label: '家賃', day: 27, type: 'expense', category: '家賃', amount: 85000, memo: '家賃' },
    { id: id++, label: '給料', day: 25, type: 'income', category: '給料', amount: 285000, memo: '給与振込' },
    { id: id++, label: '光回線', day: 5, type: 'expense', category: '通信費', amount: 4950, memo: '光回線' },
    { id: id++, label: 'スマホ', day: 10, type: 'expense', category: '通信費', amount: 2970, memo: 'スマホ料金' }
  ];
  d.subscriptions = [
    { id: id++, name: 'Netflix', category: '娯楽', amount: 1490, memo: 'スタンダードプラン' },
    { id: id++, name: 'Spotify', category: '娯楽', amount: 980, memo: '' },
    { id: id++, name: 'Amazonプライム', category: '娯楽', amount: 600, memo: '年払いの月割り' },
    { id: id++, name: 'iCloud+', category: '通信費', amount: 130, memo: '50GB' }
  ];
  d.annualFees = [
    { id: id++, name: 'クレジットカード年会費', category: 'その他', amount: 11000, month: 4, memo: '' },
    { id: id++, name: '火災保険（年払い）', category: '家賃', amount: 12000, month: 9, memo: '賃貸契約の更新' },
    { id: id++, name: '自転車保険（年払い）', category: 'その他', amount: 4500, month: 7, memo: '' }
  ];
  d.templates = [
    { id: id++, label: 'スーパー', type: 'expense', category: '食費', amount: 3000, memo: 'ライフ' },
    { id: id++, label: 'コンビニ', type: 'expense', category: '食費', amount: 500, memo: 'セブン-イレブン' },
    { id: id++, label: 'Suicaチャージ', type: 'expense', category: '交通費', amount: 3000, memo: 'Suicaチャージ' }
  ];
  d.nextId = id;
  return d;
}

function startDemo() {
  if (isDemoMode()) return;
  if (data.transactions.length > 0) { showToast('取引データがあるためデモは開始できません'); return; }
  localStorage.setItem(DEMO_BACKUP_KEY, JSON.stringify(data)); // 投入前の状態を退避
  data = buildDemoData();
  saveData();
  state.viewMonth = billingMonthOf(todayISO());
  state.viewYear = new Date().getFullYear();
  applyTheme();
  render();
  showToast('デモデータを投入しました（すべて架空のデータです）');
}

function resetDemo() {
  const backup = localStorage.getItem(DEMO_BACKUP_KEY);
  if (backup === null) return;
  if (!confirm('デモデータをすべて削除して、デモ前の状態に戻します。よろしいですか？')) return;
  try {
    const parsed = JSON.parse(backup);
    data = { ...clone(DEFAULT_DATA), ...parsed,
      categories: { ...DEFAULT_DATA.categories, ...(parsed.categories || {}) } };
  } catch {
    data = clone(DEFAULT_DATA);
  }
  localStorage.removeItem(DEMO_BACKUP_KEY);
  saveData();
  applyTheme();
  render();
  showToast('デモデータを削除しました');
}

function updateDemoUI() {
  const banner = document.getElementById('demo-banner');
  const cta = document.getElementById('demo-cta');
  const demo = isDemoMode();
  if (banner) banner.hidden = !demo;
  if (cta) cta.hidden = demo || data.transactions.length > 0;
}

// ---------- escaping ----------
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ---------- wiring ----------
function init() {
  // tabs
  document.querySelectorAll('.tab-btn').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));

  // dashboard month nav
  document.getElementById('prev-month').addEventListener('click', () => { state.viewMonth = shiftMonth(state.viewMonth, -1); renderDashboard(); });
  document.getElementById('next-month').addEventListener('click', () => { state.viewMonth = shiftMonth(state.viewMonth, 1); renderDashboard(); });
  document.getElementById('this-month').addEventListener('click', () => { state.viewMonth = billingMonthOf(todayISO()); renderDashboard(); });
  document.getElementById('view-month').addEventListener('change', e => { state.viewMonth = e.target.value || billingMonthOf(todayISO()); renderDashboard(); });

  // savings goal
  document.getElementById('edit-savings-goal').addEventListener('click', () => {
    const editArea = document.getElementById('savings-edit');
    editArea.hidden = false;
    const input = document.getElementById('savings-goal-input');
    input.value = (data.prefs && data.prefs.savingsGoal) || '';
    input.focus();
  });
  document.getElementById('save-savings-goal').addEventListener('click', () => {
    const v = Math.max(0, Number(document.getElementById('savings-goal-input').value) || 0);
    data.prefs = data.prefs || {};
    data.prefs.savingsGoal = v;
    saveData();
    renderDashboard();
    showToast(v > 0 ? `目標 ${fmtYen(v)} を保存しました` : '目標をクリアしました');
  });
  document.getElementById('cancel-savings-goal').addEventListener('click', () => {
    document.getElementById('savings-edit').hidden = true;
  });

  // cashflow balance
  document.getElementById('cashflow-balance-input').addEventListener('input', e => {
    const v = Math.max(0, Number(e.target.value) || 0);
    data.prefs = data.prefs || {};
    data.prefs.currentBalance = v;
    saveData();
    renderCashflow();
  });

  // year nav
  document.getElementById('prev-year').addEventListener('click', () => { state.viewYear--; renderYear(); });
  document.getElementById('next-year').addEventListener('click', () => { state.viewYear++; renderYear(); });
  document.getElementById('this-year').addEventListener('click', () => { state.viewYear = new Date().getFullYear(); renderYear(); });
  document.getElementById('view-year').addEventListener('change', e => {
    const y = Number(e.target.value);
    if (y >= 2000 && y <= 2099) { state.viewYear = y; renderYear(); }
  });

  // annual fees
  document.getElementById('annual-form').addEventListener('submit', e => {
    e.preventDefault();
    const editId = document.getElementById('annual-edit-id').value;
    const a = {
      name: document.getElementById('a-name').value.trim(),
      category: document.getElementById('a-category').value,
      amount: Number(document.getElementById('a-amount').value),
      month: Number(document.getElementById('a-month').value),
      memo: document.getElementById('a-memo').value.trim()
    };
    if (!a.name || !a.category || a.amount <= 0 || !a.month) { showToast('入力を確認してください'); return; }
    data.annualFees = data.annualFees || [];
    if (editId) {
      const existing = data.annualFees.find(x => x.id === Number(editId));
      if (existing) Object.assign(existing, a);
      showToast('更新しました');
    } else {
      a.id = newId();
      data.annualFees.push(a);
      showToast('追加しました');
    }
    saveData();
    resetAnnualForm();
    renderAnnual();
  });
  document.getElementById('annual-tbody').addEventListener('click', e => {
    const editId = e.target.dataset.editAnnual;
    const delId = e.target.dataset.delAnnual;
    if (editId) {
      const a = (data.annualFees || []).find(x => x.id === Number(editId));
      if (!a) return;
      document.getElementById('annual-edit-id').value = String(a.id);
      document.getElementById('annual-form-title').textContent = '年会費を編集';
      document.getElementById('a-name').value = a.name;
      refreshCategorySelect(document.getElementById('a-category'), 'expense', a.category);
      document.getElementById('a-amount').value = a.amount;
      document.getElementById('a-month').value = String(a.month);
      document.getElementById('a-memo').value = a.memo || '';
      document.getElementById('annual-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (delId) {
      if (confirm('この年会費を削除しますか？')) {
        data.annualFees = data.annualFees.filter(a => a.id !== Number(delId));
        saveData(); renderAnnual(); showToast('削除しました');
      }
    }
  });
  document.getElementById('annual-cancel').addEventListener('click', resetAnnualForm);

  // tax tab
  document.getElementById('tax-prev-year').addEventListener('click', () => { state.viewYear--; renderTax(); });
  document.getElementById('tax-next-year').addEventListener('click', () => { state.viewYear++; renderTax(); });
  document.getElementById('tax-this-year').addEventListener('click', () => { state.viewYear = new Date().getFullYear(); renderTax(); });
  document.getElementById('tax-year').addEventListener('change', e => {
    const y = Number(e.target.value);
    if (y >= 2000 && y <= 2099) { state.viewYear = y; renderTax(); }
  });
  document.getElementById('tax-income-override').addEventListener('input', e => {
    const v = Number(e.target.value) || 0;
    data.prefs = data.prefs || {};
    data.prefs.incomeOverride = v;
    saveData();
    renderTax();
  });

  // theme toggle
  document.getElementById('theme-toggle').addEventListener('click', () => {
    data.prefs = data.prefs || {};
    data.prefs.theme = data.prefs.theme === 'dark' ? 'light' : 'dark';
    saveData();
    applyTheme();
    render();
  });

  // transactions filters
  ['filter-from','filter-to','filter-type','filter-category','filter-min','filter-max','filter-text'].forEach(id => {
    document.getElementById(id).addEventListener('input', e => {
      const key = id.replace('filter-','');
      state.filters[key] = e.target.value;
      renderTransactions();
    });
  });
  document.getElementById('filter-unchecked-only').addEventListener('change', e => {
    state.filters.uncheckedOnly = e.target.checked;
    renderTransactions();
  });
  document.getElementById('filter-clear').addEventListener('click', () => {
    state.filters = { from:'', to:'', type:'', category:'', min:'', max:'', text:'', uncheckedOnly: false };
    ['filter-from','filter-to','filter-type','filter-category','filter-min','filter-max','filter-text'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('filter-unchecked-only').checked = false;
    renderTransactions();
  });

  // sort
  document.querySelectorAll('.tx-table th[data-sort]').forEach(th => {
    th.addEventListener('click', () => {
      const key = th.dataset.sort;
      if (state.sort.key === key) state.sort.dir = state.sort.dir === 'asc' ? 'desc' : 'asc';
      else { state.sort.key = key; state.sort.dir = 'desc'; }
      renderTransactions();
    });
  });

  // edit / delete in tx table
  document.getElementById('tx-tbody').addEventListener('click', e => {
    const editId = e.target.dataset.edit;
    const delId = e.target.dataset.del;
    if (editId) startEdit(Number(editId));
    if (delId) {
      if (confirm('この取引を削除しますか？')) {
        data.transactions = data.transactions.filter(t => t.id !== Number(delId));
        saveData(); render(); showToast('削除しました');
      }
    }
  });
  // checkbox toggle
  document.getElementById('tx-tbody').addEventListener('change', e => {
    const id = e.target.dataset.check;
    if (!id) return;
    const tx = data.transactions.find(t => t.id === Number(id));
    if (!tx) return;
    tx.checked = e.target.checked;
    saveData();
    renderTransactions();
  });

  // add form
  document.getElementById('in-type').addEventListener('change', e => {
    refreshCategorySelect(document.getElementById('in-category'), e.target.value);
  });
  document.getElementById('add-form').addEventListener('submit', e => {
    e.preventDefault();
    const id = document.getElementById('edit-id').value;
    const amt = evalAmount(document.getElementById('in-amount').value);
    const tx = {
      date: document.getElementById('in-date').value,
      type: document.getElementById('in-type').value,
      category: document.getElementById('in-category').value,
      amount: amt,
      memo: document.getElementById('in-memo').value.trim()
    };
    if (!tx.date || !tx.category || !tx.amount || tx.amount <= 0) { showToast('入力を確認してください'); return; }
    if (id) {
      const existing = data.transactions.find(t => t.id === Number(id));
      if (existing) Object.assign(existing, tx);
      showToast('更新しました');
    } else {
      data.transactions.push({ id: newId(), ...tx });
      showToast('追加しました');
    }
    saveData();
    resetAddForm();
    setTab('transactions');
  });
  document.getElementById('add-cancel').addEventListener('click', () => { resetAddForm(); setTab('dashboard'); });

  // calculator preview
  document.getElementById('in-amount').addEventListener('input', e => {
    const v = evalAmount(e.target.value);
    const hint = document.getElementById('amount-eval');
    if (v !== null && /[+\-*/()]/.test(e.target.value)) hint.textContent = '= ' + fmtYen(v);
    else hint.textContent = '';
  });

  // memo → auto category suggestion
  document.getElementById('in-memo').addEventListener('input', e => {
    if (state.categoryTouchedByUser) return;
    const memo = e.target.value.trim();
    if (!memo) return;
    const type = document.getElementById('in-type').value;
    const cat = suggestCategory(memo, type);
    if (!cat) return;
    const sel = document.getElementById('in-category');
    if ([...sel.options].some(o => o.value === cat)) sel.value = cat;
  });

  // mark category as user-touched on manual change
  document.getElementById('in-category').addEventListener('change', () => {
    state.categoryTouchedByUser = true;
  });

  // templates: click to fill / delete
  document.getElementById('templates-strip').addEventListener('click', e => {
    const delId = e.target.dataset.delTpl;
    if (delId) {
      e.stopPropagation();
      if (confirm('テンプレートを削除しますか？')) {
        data.templates = data.templates.filter(t => t.id !== Number(delId));
        saveData(); renderTemplates();
      }
      return;
    }
    const btn = e.target.closest('.template-btn');
    if (!btn) return;
    const t = data.templates.find(tp => tp.id === Number(btn.dataset.tplId));
    if (!t) return;
    document.getElementById('edit-id').value = '';
    document.getElementById('form-title').textContent = '取引を追加';
    document.getElementById('in-date').value = todayISO();
    document.getElementById('in-type').value = t.type;
    refreshCategorySelect(document.getElementById('in-category'), t.type, t.category);
    document.getElementById('in-amount').value = t.amount;
    document.getElementById('in-memo').value = t.memo || '';
    document.getElementById('amount-eval').textContent = '';
  });

  // save current input as template
  document.getElementById('save-as-template').addEventListener('click', () => {
    const type = document.getElementById('in-type').value;
    const category = document.getElementById('in-category').value;
    const amount = evalAmount(document.getElementById('in-amount').value);
    const memo = document.getElementById('in-memo').value.trim();
    if (!category || !amount || amount <= 0) { showToast('カテゴリと金額を入力してください'); return; }
    const defaultLabel = `${category}${memo ? '・' + memo : ''}`;
    const label = prompt('テンプレート名:', defaultLabel);
    if (!label) return;
    data.templates.push({ id: newId(), label: label.trim(), type, category, amount, memo });
    saveData();
    renderTemplates();
    showToast('テンプレートを保存しました');
  });

  // budget
  document.getElementById('budget-list').addEventListener('input', e => {
    const cat = e.target.dataset.budgetCat;
    if (!cat) return;
    const v = Number(e.target.value);
    if (v > 0) data.budgets[cat] = v;
    else delete data.budgets[cat];
    saveData();
  });

  // recurring
  document.getElementById('r-type').addEventListener('change', e => {
    refreshCategorySelect(document.getElementById('r-category'), e.target.value);
  });
  document.getElementById('recurring-form').addEventListener('submit', e => {
    e.preventDefault();
    const editId = document.getElementById('recurring-edit-id').value;
    const r = {
      label: document.getElementById('r-label').value.trim(),
      day: Math.max(1, Math.min(31, Number(document.getElementById('r-day').value))),
      type: document.getElementById('r-type').value,
      category: document.getElementById('r-category').value,
      amount: Number(document.getElementById('r-amount').value),
      memo: document.getElementById('r-memo').value.trim()
    };
    if (!r.label || !r.category || r.amount <= 0) { showToast('入力を確認してください'); return; }
    if (editId) {
      const existing = data.recurring.find(x => x.id === Number(editId));
      if (existing) Object.assign(existing, r);
      showToast('更新しました');
    } else {
      r.id = newId();
      data.recurring.push(r);
      showToast('固定費を追加しました');
    }
    saveData();
    resetRecurringForm();
    renderRecurring();
  });
  document.getElementById('recurring-tbody').addEventListener('click', e => {
    const editId = e.target.dataset.editR;
    const delId = e.target.dataset.delR;
    if (editId) {
      const r = data.recurring.find(x => x.id === Number(editId));
      if (!r) return;
      document.getElementById('recurring-edit-id').value = String(r.id);
      document.getElementById('recurring-form-title').textContent = '固定費を編集';
      document.getElementById('r-label').value = r.label;
      document.getElementById('r-day').value = r.day;
      document.getElementById('r-type').value = r.type;
      refreshCategorySelect(document.getElementById('r-category'), r.type, r.category);
      document.getElementById('r-amount').value = r.amount;
      document.getElementById('r-memo').value = r.memo || '';
      document.getElementById('recurring-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (delId) {
      if (confirm('この固定費を削除しますか？')) {
        data.recurring = data.recurring.filter(r => r.id !== Number(delId));
        saveData(); renderRecurring(); showToast('削除しました');
      }
    }
  });
  document.getElementById('recurring-cancel').addEventListener('click', resetRecurringForm);
  document.getElementById('apply-recurring').addEventListener('click', applyRecurringForCurrentMonth);

  // subscriptions
  document.getElementById('sub-form').addEventListener('submit', e => {
    e.preventDefault();
    const editId = document.getElementById('sub-edit-id').value;
    const s = {
      name: document.getElementById('s-name').value.trim(),
      category: document.getElementById('s-category').value,
      amount: Number(document.getElementById('s-amount').value),
      memo: document.getElementById('s-memo').value.trim()
    };
    if (!s.name || !s.category || s.amount <= 0) { showToast('入力を確認してください'); return; }
    if (editId) {
      const existing = data.subscriptions.find(x => x.id === Number(editId));
      if (existing) Object.assign(existing, s);
      showToast('更新しました');
    } else {
      s.id = newId();
      data.subscriptions.push(s);
      showToast('追加しました');
    }
    saveData();
    resetSubForm();
    renderSubs();
  });
  document.getElementById('sub-tbody').addEventListener('click', e => {
    const editId = e.target.dataset.editSub;
    const delId = e.target.dataset.delSub;
    if (editId) {
      const s = data.subscriptions.find(x => x.id === Number(editId));
      if (!s) return;
      document.getElementById('sub-edit-id').value = String(s.id);
      document.getElementById('sub-form-title').textContent = 'サブスクを編集';
      document.getElementById('s-name').value = s.name;
      refreshCategorySelect(document.getElementById('s-category'), 'expense', s.category);
      document.getElementById('s-amount').value = s.amount;
      document.getElementById('s-memo').value = s.memo || '';
      document.getElementById('sub-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (delId) {
      if (confirm('このサブスクを削除しますか？')) {
        data.subscriptions = data.subscriptions.filter(s => s.id !== Number(delId));
        saveData(); renderSubs(); showToast('削除しました');
      }
    }
  });
  document.getElementById('sub-cancel').addEventListener('click', resetSubForm);

  // categories
  ['expense','income'].forEach(type => {
    document.getElementById(`cat-${type}-form`).addEventListener('submit', e => {
      e.preventDefault();
      const input = document.getElementById(`cat-${type}-input`);
      const name = input.value.trim();
      if (!name) return;
      if (data.categories[type].includes(name)) { showToast('既に存在します'); return; }
      data.categories[type].push(name);
      saveData();
      input.value = '';
      renderCatList(type);
      showToast('追加しました');
    });
  });
  document.querySelectorAll('#cat-expense-list, #cat-income-list').forEach(ul => {
    ul.addEventListener('click', e => {
      const v = e.target.dataset.catDel;
      if (!v) return;
      const [type, name] = v.split('|');
      const used = data.transactions.some(t => t.type === type && t.category === name);
      if (used && !confirm(`「${name}」は取引で使われています。削除してもよろしいですか？（既存の取引はそのまま残ります）`)) return;
      data.categories[type] = data.categories[type].filter(c => c !== name);
      delete data.budgets[name];
      saveData();
      renderCatList(type);
      showToast('削除しました');
    });
  });

  // export / import
  document.getElementById('export-csv').addEventListener('click', exportCSV);
  document.getElementById('export-json').addEventListener('click', () => {
    download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `kakeibo_${todayISO()}.json`);
  });
  document.getElementById('import-csv').addEventListener('change', async e => {
    const file = e.target.files[0]; if (!file) return;
    const text = await file.text();
    importCSV(text);
    e.target.value = '';
  });
  document.getElementById('import-json').addEventListener('change', async e => {
    const file = e.target.files[0]; if (!file) return;
    if (!confirm('現在のデータをすべて置き換えます。よろしいですか？')) { e.target.value = ''; return; }
    try {
      const parsed = JSON.parse(await file.text());
      data = { ...clone(DEFAULT_DATA), ...parsed, categories: { ...DEFAULT_DATA.categories, ...(parsed.categories || {}) } };
      saveData(); render(); showToast('インポートしました');
    } catch { showToast('JSONを読み込めませんでした'); }
    e.target.value = '';
  });

  // dedup (重複取引の検出・削除)
  document.getElementById('dedup-preview').addEventListener('click', () => {
    showDedupResult(findDuplicates(), false);
  });
  document.getElementById('dedup-apply').addEventListener('click', () => {
    const dups = findDuplicates();
    if (dups.removeIds.length === 0) {
      showDedupResult(dups, false);
      showToast('重複は見つかりませんでした');
      return;
    }
    if (!confirm(`${dups.removeIds.length}件の重複取引を削除します。よろしいですか？`)) return;
    const removeSet = new Set(dups.removeIds);
    const removedCount = dups.removeIds.length;
    data.transactions = data.transactions.filter(t => !removeSet.has(t.id));
    saveData();
    render();
    // 設定タブに戻り、削除後の状態（重複なし）を再表示
    setTab('settings');
    showDedupResult(findDuplicates(), true);
    showToast(`${removedCount}件の重複を削除しました`);
  });

  // demo data
  document.getElementById('demo-start').addEventListener('click', startDemo);
  document.getElementById('demo-reset').addEventListener('click', resetDemo);

  // reset (取引のみ)
  document.getElementById('reset-transactions').addEventListener('click', () => {
    const n = data.transactions.length;
    if (n === 0) { showToast('取引データはありません'); return; }
    if (!confirm(`取引データ ${n}件 をすべて削除します。カテゴリ・予算・固定費などは残ります。よろしいですか？`)) return;
    data.transactions = [];
    saveData(); render(); showToast(`${n}件の取引を削除しました`);
  });

  // reset (全データ)
  document.getElementById('reset-all').addEventListener('click', () => {
    if (!confirm('本当にすべてのデータを削除しますか？')) return;
    if (!confirm('もう一度確認します。元に戻せません。続行しますか？')) return;
    data = clone(DEFAULT_DATA);
    saveData(); render(); showToast('初期化しました');
  });

  applyTheme();
  render();
}

document.addEventListener('DOMContentLoaded', init);
})();
