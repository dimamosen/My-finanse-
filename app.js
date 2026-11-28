
const KEY = "myfinance_v1";
const today = () => new Date().toISOString().slice(0, 10);
const $ = s => document.querySelector(s);
const uid = () => crypto.randomUUID();

const defaults = {
  currency: "PLN",
  shifts: [],
  money: [],
  assets: [],
  accounts: [
    { id: "mbank", name: "mBank", balance: 0 },
    { id: "wallet", name: "Портфель", balance: 0 },
    { id: "cash", name: "Наличные", balance: 0 }
  ],
  transfers: [],
  categories: {
    income: ["Зарплата", "Чаевые", "Подарок", "Другое"],
    expense: ["Еда", "Транспорт", "Жильё", "Покупки", "Развлечения", "Другое"]
  },
  allocations: { salary: "mbank", tips: "wallet" }
};

let oldData = {};
try {
  oldData = JSON.parse(localStorage.getItem(KEY) || "{}");
} catch {
  oldData = {};
}

let db = { ...defaults, ...oldData };
db.accounts ||= defaults.accounts;
db.transfers ||= [];
db.categories ||= defaults.categories;
db.allocations ||= defaults.allocations;

db.accounts = db.accounts.map(a => ({
  id: a.id || uid(),
  name: a.name || "Счёт",
  balance: Number(a.balance || 0)
}));

// Миграция старых операций: сохраняем суммы и назначаем первый счёт.
db.money = (db.money || []).map(x => ({
  ...x,
  accountId: x.accountId || "mbank"
}));

db.shifts ||= [];
db.assets ||= [];

const fmt = (n, c = db.currency) =>
  `${Number(n || 0).toLocaleString("ru-RU", { maximumFractionDigits: 2 })} ${c}`;

function save() {
  localStorage.setItem(KEY, JSON.stringify(db));
  render();
}

function account(id) {
  return db.accounts.find(a => a.id === id);
}

function accountBalance(id) {
  const income = db.money
    .filter(x => x.type === "income" && x.accountId === id)
    .reduce((s, x) => s + Number(x.amount), 0);

  const expense = db.money
    .filter(x => x.type === "expense" && x.accountId === id)
    .reduce((s, x) => s + Number(x.amount), 0);

  const incoming = db.transfers
    .filter(x => x.to === id)
    .reduce((s, x) => s + Number(x.amount), 0);

  const outgoing = db.transfers
    .filter(x => x.from === id)
    .reduce((s, x) => s + Number(x.amount), 0);

  return Number(account(id)?.balance || 0) + income - expense + incoming - outgoing;
}

function hours(s) {
  const [a, b] = [s.start, s.end].map(x => {
    const [h, m] = x.split(":").map(Number);
    return h * 60 + m;
  });
  let d = b - a;
  if (d < 0) d += 1440;
  return d / 60;
}

function monthItems(arr) {
  return arr.filter(x => (x.date || "").slice(0, 7) === today().slice(0, 7));
}

function tab(name) {
  document.querySelectorAll(".view").forEach(x =>
    x.classList.toggle("active", x.id === name)
  );
  document.querySelectorAll(".tab").forEach(x =>
    x.classList.toggle("active", x.dataset.tab === name)
  );
  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.querySelectorAll(".tab").forEach(b =>
  b.addEventListener("click", () => tab(b.dataset.tab))
);

function addAccountInterface() {
  const moneyForm = $("#moneyForm");
  if (!moneyForm || $("#accountSelect")) return;

  const accountLabel = document.createElement("label");
  accountLabel.innerHTML = `Счёт<select name="accountId" id="accountSelect"></select>`;
  moneyForm.insertBefore(accountLabel, moneyForm.querySelector("button"));

  const categoryInput = moneyForm.querySelector('[name="category"]');
  if (categoryInput) {
    const label = categoryInput.closest("label");
    label.innerHTML = `Категория<select name="category" id="categorySelect"></select>`;
  }

  const transferPanel = document.createElement("div");
  transferPanel.className = "panel";
  transferPanel.innerHTML = `
    <h3>Перевод между счетами</h3>
    <label>Откуда<select id="transferFrom"></select></label>
    <label>Куда<select id="transferTo"></select></label>
    <label>Сумма<input id="transferAmount" type="number" min="0.01" step="0.01"></label>
    <label>Дата<input id="transferDate" type="date" value="${today()}"></label>
    <button type="button" class="primary" id="transferButton">Перевести</button>
  `;
  moneyForm.after(transferPanel);

  const accountPanel = document.createElement("div");
  accountPanel.innerHTML = `
    <h2>Мои счета</h2>
    <div id="accountList" class="list"></div>
    <div class="panel">
      <h3>Добавить счёт</h3>
      <label>Название<input id="newAccountName" placeholder="Например, Revolut"></label>
      <button type="button" class="secondary" id="addAccountButton">Добавить счёт</button>
    </div>
    <div class="panel">
      <h3>Распределение доходов со смены</h3>
      <label>Зарплата<select id="salaryAccount"></select></label>
      <label>Чаевые<select id="tipsAccount"></select></label>
      <button type="button" class="secondary" id="allocationButton">Сохранить распределение</button>
    </div>
  `;
  $("#money").append(accountPanel);

  $("#transferButton").onclick = () => {
    const from = $("#transferFrom").value;
    const to = $("#transferTo").value;
    const amount = Number($("#transferAmount").value);

    if (!from || !to || from === to || amount <= 0) {
      alert("Проверь счета и сумму перевода.");
      return;
    }
    if (accountBalance(from) < amount) {
      alert("Недостаточно денег на счёте.");
      return;
    }

    db.transfers.unshift({
      id: uid(), from, to, amount,
      date: $("#transferDate").value || today()
    });
    save();
    $("#transferAmount").value = "";
    alert("Перевод сохранён.");
  };

  $("#addAccountButton").onclick = () => {
    const name = $("#newAccountName").value.trim();
    if (!name) return alert("Введи название счёта.");
    db.accounts.push({ id: uid(), name, balance: 0 });
    $("#newAccountName").value = "";
    save();
  };

  $("#allocationButton").onclick = () => {
    db.allocations.salary = $("#salaryAccount").value;
    db.allocations.tips = $("#tipsAccount").value;
    save();
    alert("Распределение сохранено.");
  };
}

function fillSelects() {
  const options = db.accounts.map(a =>
    `<option value="${a.id}">${a.name}</option>`
  ).join("");

  ["accountSelect", "transferFrom", "transferTo", "salaryAccount", "tipsAccount"]
    .forEach(id => {
      const el = $("#" + id);
      if (!el) return;
      const previous = el.value;
      el.innerHTML = options;
      if ([...el.options].some(o => o.value === previous)) el.value = previous;
    });

  const type = $("#moneyForm")?.elements.type?.value || "income";
  const category = $("#categorySelect");
  if (category) {
    category.innerHTML = (db.categories[type] || [])
      .map(c => `<option>${c}</option>`).join("");
  }

  if ($("#salaryAccount")) $("#salaryAccount").value = db.allocations.salary;
  if ($("#tipsAccount")) $("#tipsAccount").value = db.allocations.tips;
}

function remove(arr, id) {
  db[arr] = db[arr].filter(x => x.id !== id);
  save();
}

function card(title, sub, right, del = "") {
  return `<div class="item"><div><strong>${title}</strong><small>${sub}</small></div><div style="text-align:right"><strong>${right}</strong>${del}</div></div>`;
}

function render() {
  fillSelects();

  const mi = monthItems(db.money).filter(
    x => (x.currency || db.currency).toUpperCase() === db.currency.toUpperCase()
  );
  const inc = mi.filter(x => x.type === "income").reduce((s, x) => s + Number(x.amount), 0);
  const exp = mi.filter(x => x.type === "expense").reduce((s, x) => s + Number(x.amount), 0);

  const ms = monthItems(db.shifts);
  const hrs = ms.reduce((s, x) => s + Number(x.hours || 0), 0);
  const tips = ms.reduce((s, x) =>
    s + Number(x.cashTips || 0) + Number(x.cardTips || 0) - Number(x.bar || 0), 0);

  if ($("#sumIncome")) $("#sumIncome").textContent = fmt(inc);
  if ($("#sumExpense")) $("#sumExpense").textContent = fmt(exp);
  if ($("#sumHours")) $("#sumHours").textContent = hrs.toFixed(1) + " ч";
  if ($("#sumTips")) $("#sumTips").textContent = fmt(tips);
  if ($("#homeCurrency")) $("#homeCurrency").textContent = "Основная валюта: " + db.currency;

  const total = db.accounts.reduce((s, a) => s + accountBalance(a.id), 0);
  if ($("#totalBalance")) $("#totalBalance").textContent = fmt(total);

  if ($("#accountList")) {
    $("#accountList").innerHTML = db.accounts.map(a =>
      card(a.name, "Баланс счёта", fmt(accountBalance(a.id)))
    ).join("");
  }

  if ($("#shiftList")) {
    $("#shiftList").innerHTML = db.shifts.length
      ? db.shifts.map(x => card(
          `${x.date} · ${x.workplace || "Смена"}`,
          `${x.start}–${x.end} · ${Number(x.hours || 0).toFixed(2)} ч`,
          `Чаевые ${fmt(Number(x.cashTips || 0) + Number(x.cardTips || 0))}`,
          `<button onclick="remove('shifts','${x.id}')">Удалить</button>`
        )).join("")
      : "Смен пока нет.";
  }

  if ($("#moneyList")) {
    $("#moneyList").innerHTML = db.money.length
      ? db.money.map(x => card(
          `${x.type === "income" ? "Доход" : "Расход"} · ${x.category || "Без категории"}`,
          `${x.date} · ${account(x.accountId)?.name || "Счёт не указан"}`,
          fmt(x.amount, x.currency),
          `<button onclick="remove('money','${x.id}')">Удалить</button>`
        )).join("")
      : "Операций пока нет.";
  }

  if ($("#assetList")) {
    $("#assetList").innerHTML = db.assets.length
      ? db.assets.map(x => card(
          x.name, `${x.quantity} ${x.unit}`,
          x.price ? fmt(x.quantity * x.price) : "Цена не указана",
          `<button onclick="remove('assets','${x.id}')">Удалить</button>`
        )).join("")
      : "Активов пока нет.";
  }

  const all = [
    ...db.money.map(x => ({
      date: x.date,
      title: `${x.type === "income" ? "Доход" : "Расход"}: ${x.category || ""}`,
      amount: fmt(x.amount, x.currency)
    })),
    ...db.shifts.map(x => ({
      date: x.date, title: "Рабочая смена",
      amount: fmt(x.salary || 0)
    }))
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);

  if ($("#recent")) {
    $("#recent").innerHTML = all.length
      ? all.map(x => card(x.title, x.date, x.amount)).join("")
      : "Пока нет операций.";
  }
}

function downloadBackup(data = db, filename = "my-finance-backup.json") {
  const blob = new Blob([JSON.stringify({
    app: "MY FINANCE", version: 2,
    createdAt: new Date().toISOString(), data
  }, null, 2)], { type: "application/json" });

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$("#shiftForm").date.value = today();
$("#moneyForm").date.value = today();
$("#moneyForm").currency.value = db.currency;

addAccountInterface();

$("#moneyForm").elements.type.addEventListener("change", fillSelects);

$("#shiftForm").onsubmit = e => {
  e.preventDefault();
  const x = Object.fromEntries(new FormData(e.target));
  x.id = uid();
  ["turnover", "salary", "cashTips", "cardTips", "bar"].forEach(k => x[k] = Number(x[k] || 0));
  x.hours = hours(x);

  const salary = x.salary;
  const tips = x.cashTips + x.cardTips;
  const salaryAccount = account(db.allocations.salary);
  const tipsAccount = account(db.allocations.tips);

  if (salary > 0 && salaryAccount) {
    db.money.unshift({
      id: uid(), type: "income", amount: salary,
      currency: db.currency, category: "Зарплата",
      date: x.date, accountId: salaryAccount.id,
      memo: "Зарплата за смену " + x.id, shiftId: x.id
    });
  }

  if (tips > 0 && tipsAccount) {
    db.money.unshift({
      id: uid(), type: "income", amount: tips,
      currency: db.currency, category: "Чаевые",
      date: x.date, accountId: tipsAccount.id,
      memo: "Чаевые за смену " + x.id, shiftId: x.id
    });
  }

  db.shifts.unshift(x);
  e.target.reset();
  e.target.date.value = today();
  save();
  tab("home");
  alert("Смена сохранена.");
};

$("#moneyForm").onsubmit = e => {
  e.preventDefault();
  const x = Object.fromEntries(new FormData(e.target));
  x.id = uid();
  x.amount = Number(x.amount);
  x.currency = (x.currency || db.currency).toUpperCase();
  if (!x.accountId) return alert("Выбери счёт.");
  db.money.unshift(x);
  e.target.reset();
  e.target.date.value = today();
  e.target.currency.value = db.currency;
  save();
  tab("home");
  alert("Операция сохранена.");
};

$("#assetForm").onsubmit = e => {
  e.preventDefault();
  const x = Object.fromEntries(new FormData(e.target));
  x.id = uid();
  x.quantity = Number(x.quantity);
  x.price = Number(x.price || 0);
  db.assets.unshift(x);
  e.target.reset();
  save();
  tab("home");
  alert("Актив сохранён.");
};

$("#settingsForm").currency.value = db.currency;
$("#settingsForm").onsubmit = e => {
  e.preventDefault();
  db.currency = new FormData(e.target).get("currency").trim().toUpperCase();
  save();
};

$("#backupBtn").onclick = () => downloadBackup();
$("#exportBtn").onclick = () => downloadBackup();
$("#restoreBtn").onclick = () => $("#restoreFile").click();

$("#restoreFile").onchange = async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const data = parsed.data || parsed;
    if (!data || !Array.isArray(data.shifts) ||
        !Array.isArray(data.money) || !Array.isArray(data.assets) ||
        typeof data.currency !== "string") {
      throw new Error("Invalid backup");
    }
    if (!confirm("Восстановить копию? Текущие данные будут заменены.")) return;
    downloadBackup(db, "my-finance-before-restore.json");
    db = { ...defaults, ...data };
    db.accounts ||= defaults.accounts;
    db.transfers ||= [];
    db.categories ||= defaults.categories;
    db.allocations ||= defaults.allocations;
    db.money = db.money.map(x => ({ ...x, accountId: x.accountId || "mbank" }));
    $("#settingsForm").currency.value = db.currency;
    $("#moneyForm").currency.value = db.currency;
    save();
    alert("Резервная копия восстановлена.");
  } catch {
    alert("Файл повреждён или имеет неправильный формат.");
  } finally {
    e.target.value = "";
  }
};

$("#clearBtn").onclick = () => {
  if (confirm("Удалить все данные с этого устройства? Сначала сделай экспорт.")) {
    db = { ...defaults, accounts: defaults.accounts.map(a => ({ ...a })) };
    save();
  }
};

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("./sw.js").catch(() => {})
  );
}

render();
