
"use strict";

const KEY = "myfinance_v1";
const $ = s => document.querySelector(s);
const uid = () => crypto.randomUUID();
const today = () => new Date().toISOString().slice(0, 10);

const defaults = {
  currency: "PLN",
    shifts: [],
  calendarEvents: [],
  money: [],
  assets: [],
  restaurants: [],
  restaurantRates: {},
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

function loadDB() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    const data = { ...defaults, ...saved };

    data.accounts = Array.isArray(data.accounts) && data.accounts.length
      ? data.accounts.map(a => ({
          id: a.id || uid(),
          name: a.name || "Счёт",
          balance: Number(a.balance || 0)
        }))
      : defaults.accounts.map(a => ({ ...a }));

    data.calendarEvents = Array.isArray(data.calendarEvents)
  ? data.calendarEvents
  : [];
    data.money = Array.isArray(data.money) ? data.money : [];
    data.assets = Array.isArray(data.assets) ? data.assets : [];
    data.transfers = Array.isArray(data.transfers) ? data.transfers : [];
    data.restaurants = Array.isArray(data.restaurants) ? data.restaurants : [];
data.restaurantRates = data.restaurantRates && typeof data.restaurantRates === "object"
  ? data.restaurantRates
  : {};
    data.categories ||= structuredClone(defaults.categories);
    data.categories.income ||= [...defaults.categories.income];
    data.categories.expense ||= [...defaults.categories.expense];
    data.allocations ||= { ...defaults.allocations };

    // Сохраняем совместимость со старыми операциями.
    data.money = data.money.map(x => ({
      ...x,
      accountId: x.accountId || "mbank"
    }));

    // Старые активы не удаляются и не теряют цену.
    data.assets = data.assets.map(x => ({
      ...x,
      quantity: Number(x.quantity || 0),
      unit: x.unit || x.name || "",
      quote: Number(x.quote || x.price || 0),
      quoteCurrency: x.quoteCurrency || data.currency
    }));

    return data;
  } catch {
    return structuredClone(defaults);
  }
}

const isFirstLaunch = localStorage.getItem(KEY) === null;
let db = loadDB();
let editingMoneyId = null;
let quoteCache = {};
let quoteUpdatedAt = null;

const fmt = (n, currency = db.currency) =>
  `${Number(n || 0).toLocaleString("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })} ${currency}`;

const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
}[ch]));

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
    .reduce((sum, x) => sum + Number(x.amount || 0), 0);

  const expense = db.money
    .filter(x => x.type === "expense" && x.accountId === id)
    .reduce((sum, x) => sum + Number(x.amount || 0), 0);

  const incoming = db.transfers
    .filter(x => x.to === id)
    .reduce((sum, x) => sum + Number(x.amount || 0), 0);

  const outgoing = db.transfers
    .filter(x => x.from === id)
    .reduce((sum, x) => sum + Number(x.amount || 0), 0);

  return Number(account(id)?.balance || 0) +
    income - expense + incoming - outgoing;
}

function hours(shift) {
  if (!shift.start || !shift.end) return Number(shift.hours || 0);

  const toMinutes = value => {
    const [h, m] = value.split(":").map(Number);
    return h * 60 + m;
  };

  let difference = toMinutes(shift.end) - toMinutes(shift.start);
  if (difference < 0) difference += 1440;
  return difference / 60;
}

function monthItems(items, month = today().slice(0, 7)) {
  return items.filter(x => (x.date || "").slice(0, 7) === month);
}

function card(title, sub, right, actions = "") {
  return `
    <div class="item">
      <div class="item-content">
        <strong>${escapeHTML(title)}</strong>
        <small>${escapeHTML(sub)}</small>
      </div>
      <div style="text-align:right">
        <strong>${escapeHTML(right)}</strong>
        ${actions}
      </div>
    </div>`;
}

function tab(name) {
  document.querySelectorAll(".view").forEach(el =>
    el.classList.toggle("active", el.id === name)
  );

  document.querySelectorAll(".tab").forEach(el =>
    el.classList.toggle("active", el.dataset.tab === name)
  );

  closeMenu();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
/* ПОДРОБНОСТИ СЧЁТА */

function openAccountDetail(id) {
  const selected = account(id);
  if (!selected) return;

  const month = today().slice(0, 7);

  const monthly = db.money.filter(x =>
    x.accountId === id &&
    (x.date || "").slice(0, 7) === month
  );

  const income = monthly
    .filter(x => x.type === "income")
    .reduce((sum, x) => sum + Number(x.amount || 0), 0);

  const expense = monthly
    .filter(x => x.type === "expense")
    .reduce((sum, x) => sum + Number(x.amount || 0), 0);

  $("#accountDetailTitle").textContent = selected.name;
  $("#accountDetailBalance").textContent = fmt(accountBalance(id));

  $("#accountDetailOpening").textContent =
    "Начальный баланс: " + fmt(selected.balance);

  $("#accountDetailIncome").textContent = fmt(income);
  $("#accountDetailExpense").textContent = fmt(expense);

  const entries = [
    ...db.money
      .filter(x => x.accountId === id)
      .map(x => ({
        date: x.date || "",
        title: (x.type === "income" ? "Доход" : "Расход") +
          " · " + (x.category || "Без категории"),
        description: x.memo || "Операция по счёту",
        amount: Number(x.amount || 0),
        currency: x.currency || db.currency,
        incoming: x.type === "income",
        id: x.id
      })),

    ...db.transfers
      .filter(x => x.from === id || x.to === id)
      .map(x => {
        const incoming = x.to === id;
        const other = incoming ? x.from : x.to;

        return {
          date: x.date || "",
          title: incoming ? "Входящий перевод" : "Исходящий перевод",
          description: account(other)?.name || "Другой счёт",
          amount: Number(x.amount || 0),
          currency: db.currency,
          incoming
        };
      })
  ].sort((a, b) => b.date.localeCompare(a.date));

  $("#accountDetailHistory").innerHTML = entries.length
    ? entries.map(x => `
      <div class="item">
        <div class="item-content">
          <strong>${escapeHTML(x.title)}</strong>
          <small>${escapeHTML(x.date)} · ${escapeHTML(x.description)}</small>
          ${x.id ? `
            <button type="button" class="secondary"
              onclick="openMoneyEditor('${escapeHTML(x.id)}')">
              Изменить операцию
            </button>
          ` : ""}
        </div>
        <strong>
          ${x.incoming ? "+" : "−"}${escapeHTML(
            fmt(Math.abs(x.amount), x.currency)
          )}
        </strong>
      </div>
    `).join("")
    : '<div class="empty">Операций пока нет.</div>';

  $("#accountActionIncome").onclick = () => {
    tab("money");
    $("#accountSelect").value = id;
    $("#moneyType").value = "income";
    $("#moneyType").dispatchEvent(new Event("change"));
    $("#moneyForm").scrollIntoView({ behavior: "smooth" });
  };

  $("#accountActionExpense").onclick = () => {
    tab("money");
    $("#accountSelect").value = id;
    $("#moneyType").value = "expense";
    $("#moneyType").dispatchEvent(new Event("change"));
    $("#moneyForm").scrollIntoView({ behavior: "smooth" });
  };

  $("#accountActionTransfer").onclick = () => {
    tab("money");
    $("#transferFrom").value = id;
    $("#transferAmount").focus();
  };

  tab("accountDetail");
}

$("#accountList")?.addEventListener("click", event => {
  const item = event.target.closest("[data-account-id]");
  if (item) openAccountDetail(item.dataset.accountId);
});

$("#backToHome")?.addEventListener("click", () => {
  tab("home");
});
/* МЕНЮ */

function openMenu() {
  $("#sideMenu")?.classList.add("open");
  $("#menuOverlay")?.classList.add("visible");
}

function closeMenu() {
  $("#sideMenu")?.classList.remove("open");
  $("#menuOverlay")?.classList.remove("visible");
}

$("#menuBtn")?.addEventListener("click", openMenu);
$("#closeMenuBtn")?.addEventListener("click", closeMenu);
$("#menuOverlay")?.addEventListener("click", closeMenu);

document.querySelectorAll(".tab").forEach(button => {
  button.addEventListener("click", () => tab(button.dataset.tab));
});

/* ДОПОЛНИТЕЛЬНЫЕ ЭЛЕМЕНТЫ СЧЕТОВ */

function addAccountInterface() {
  const moneyForm = $("#moneyForm");
  if (!moneyForm || $("#accountSelect")) return;

  const accountLabel = document.createElement("label");
  accountLabel.innerHTML =
    'Счёт<select name="accountId" id="accountSelect"></select>';

  moneyForm.insertBefore(accountLabel, moneyForm.querySelector("button"));

  const categoryLabel = $("#categoryInput")?.closest("label");
  if (categoryLabel) {
    categoryLabel.innerHTML =
      'Категория<select name="category" id="categorySelect" required></select>';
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
   <h2>Управление счетами и начальными балансами</h2>
<p class="note">Начальный баланс — это сумма, которая уже была на счёте до начала учёта. Она не считается доходом.</p>
<div id="financeAccountsList" class="list"></div>
<div class="panel">
  <h3>Добавить счёт</h3>
  <label>Название<input id="newAccountName" placeholder="Например, Revolut"></label>
  <label>Начальный баланс<input id="newAccountBalance" type="number" step="0.01" value="0" inputmode="decimal"></label>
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
      return alert("Проверь счета и сумму перевода.");
    }

    

    db.transfers.unshift({
      id: uid(),
      from,
      to,
      amount,
      date: $("#transferDate").value || today()
    });

    $("#transferAmount").value = "";
    save();
    alert("Перевод сохранён.");
  };

  $("#addAccountButton").onclick = () => {
  const name = $("#newAccountName").value.trim();
  const balance = Number($("#newAccountBalance").value || 0);

  if (!name) return alert("Введи название счёта.");
  if (!Number.isFinite(balance)) {
    return alert("Проверь начальный баланс.");
  }

  db.accounts.push({ id: uid(), name, balance });

  $("#newAccountName").value = "";
  $("#newAccountBalance").value = "0";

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
  const accountOptions = db.accounts.map(a =>
    `<option value="${escapeHTML(a.id)}">${escapeHTML(a.name)}</option>`
  ).join("");

 ["accountSelect", "transferFrom", "transferTo", "salaryAccount", "tipsAccount", "calendarAccountSelect"]
    .forEach(id => {
      const el = $("#" + id);
      if (!el) return;

      const previous = el.value;
      el.innerHTML = accountOptions;

      if ([...el.options].some(o => o.value === previous)) {
        el.value = previous;
      }
    });

  const type = $("#moneyType")?.value || "income";
  const category = $("#categorySelect");

  if (category) {
    const previous = category.value;
    category.innerHTML = (db.categories[type] || [])
      .map(value => `<option value="${escapeHTML(value)}">${escapeHTML(value)}</option>`)
      .join("");

    if ([...category.options].some(o => o.value === previous)) {
      category.value = previous;
    }
  }

  if ($("#salaryAccount")) $("#salaryAccount").value = db.allocations.salary;
  if ($("#tipsAccount")) $("#tipsAccount").value = db.allocations.tips;
}

/* РЕСТОРАНЫ */

function fillRestaurants() {
  const select = $("#shiftRestaurantSelect");
  const filter = $("#shiftRestaurantFilter");

  if (select) {
    const previous = select.value;
    select.innerHTML =
      '<option value="">Выбери ресторан</option>' +
      db.restaurants.map(name =>
        `<option value="${escapeHTML(name)}">${escapeHTML(name)}</option>`
      ).join("");

    if (db.restaurants.includes(previous)) select.value = previous;
  }

  if (filter) {
    const previous = filter.value || "all";
    filter.innerHTML =
      '<option value="all">Все рестораны</option>' +
      db.restaurants.map(name =>
        `<option value="${escapeHTML(name)}">${escapeHTML(name)}</option>`
      ).join("");

    if ([...filter.options].some(o => o.value === previous)) {
      filter.value = previous;
    }
  }

  const list = $("#restaurantList");
    if (list) {
    list.innerHTML = db.restaurants.length
      ? db.restaurants.map((name, index) => {
          const rate = Number(db.restaurantRates[name] || 0);

          return card(
            name,
            "Почасовая ставка",
            rate > 0 ? fmt(rate) : "Ставка не задана",
            `<label>
              Ставка за час
              <input
                type="number"
                min="0.01"
                step="0.01"
                data-restaurant-rate="${escapeHTML(name)}"
                value="${rate > 0 ? rate : ""}"
                placeholder="Например, 30">
            </label>
            <button type="button" data-delete-restaurant="${index}">
              Удалить
            </button>`
          );
        }).join("")
      : '<div class="empty">Добавь свой первый ресторан.</div>';
  }
}
$("#restaurantList")?.addEventListener("change", event => {
  const input = event.target.closest("[data-restaurant-rate]");
  if (!input) return;

  const name = input.dataset.restaurantRate;
  const rate = Number(input.value);

  if (!Number.isFinite(rate) || rate <= 0) {
    return alert("Укажи почасовую ставку больше нуля.");
  }

  db.restaurantRates[name] = Math.round(rate * 100) / 100;
  save();
});
$("#addRestaurantBtn")?.addEventListener("click", () => {
  const input = $("#newRestaurantName");
  const name = input.value.trim();

  if (!name) return alert("Введи название ресторана.");
  if (db.restaurants.includes(name)) return alert("Такой ресторан уже есть.");

  db.restaurants.push(name);
  input.value = "";
  save();
});

$("#restaurantList")?.addEventListener("click", event => {
  const button = event.target.closest("[data-delete-restaurant]");
  if (!button) return;

  const index = Number(button.dataset.deleteRestaurant);
  const name = db.restaurants[index];

  if (db.shifts.some(s => s.workplace === name)) {
    return alert("Нельзя удалить ресторан, к которому привязаны смены.");
  }

  if (!confirm(`Удалить ресторан «${name}»?`)) return;

  db.restaurants.splice(index, 1);
  save();
});

/* ФИЛЬТРЫ СМЕН */

function filteredShifts() {
  const month = $("#shiftMonthFilter")?.value || today().slice(0, 7);
  const restaurant = $("#shiftRestaurantFilter")?.value || "all";

  return db.shifts.filter(s =>
    (s.date || "").slice(0, 7) === month &&
    (restaurant === "all" || s.workplace === restaurant)
  );
}

$("#shiftMonthFilter")?.addEventListener("change", render);
$("#shiftRestaurantFilter")?.addEventListener("change", render);


/* ДОБАВЛЕНИЕ И РЕДАКТИРОВАНИЕ СМЕН */

let editingShiftId = null;

function editShift(id) {
  const shift = db.shifts.find(s => s.id === id);
  if (!shift) return;

  editingShiftId = shift.id;

  const form = $("#shiftForm");

  form.elements.date.value = shift.date || "";
  form.elements.workplace.value = shift.workplace || "";
  form.elements.start.value = shift.start || "";
  form.elements.end.value = shift.end || "";
  form.elements.turnover.value = shift.turnover || 0;
  form.elements.salary.value = shift.salary || 0;
  form.elements.cashTips.value = shift.cashTips || 0;
  form.elements.cardTips.value = shift.cardTips || 0;
  form.elements.bar.value = shift.bar || 0;
  form.elements.memo.value = shift.memo || "";

  $("#shiftFormWrap").hidden = false;
  tab("shifts");

  form.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

$("#addShiftBtn")?.addEventListener("click", () => {
  editingShiftId = null;
  const form = $("#shiftForm");
  form.reset();
  form.elements.date.value = today();
  $("#shiftFormWrap").hidden = false;
  form.scrollIntoView({ behavior: "smooth", block: "start" });
});

$("#cancelShiftBtn")?.addEventListener("click", () => {
  editingShiftId = null;
  $("#shiftFormWrap").hidden = true;
  $("#shiftForm").reset();
  $("#shiftForm").elements.date.value = today();
});

$("#shiftForm").elements.date.value = today();

$("#shiftForm").onsubmit = event => {
  event.preventDefault();

  const x = Object.fromEntries(new FormData(event.target));
  x.id = editingShiftId || uid();

  ["turnover", "salary", "cashTips", "cardTips", "bar"].forEach(key => {
    x[key] = Number(x[key] || 0);
  });

  x.hours = hours(x);

  const rate = Number(db.restaurantRates[x.workplace] || 0);

  if (rate <= 0) {
    return alert("Сначала укажи почасовую ставку для выбранного ресторана.");
  }

  x.hourlyRate = rate;
  x.salary = Math.round(x.hours * rate * 100) / 100;

  const shiftIndex = db.shifts.findIndex(s => s.id === x.id);

  if (shiftIndex >= 0) {
    Object.assign(db.shifts[shiftIndex], x);
  } else {
    db.shifts.unshift(x);
  }

  const tipsAccount = account(db.allocations.tips);
  const tips = x.cashTips + x.cardTips;
  const linkedTips = db.money.filter(op => op.shiftId === x.id);

  if (tips > 0 && tipsAccount) {
    const tipData = {
      type: "income",
      amount: tips,
      currency: db.currency,
      category: "Чаевые",
      date: x.date,
      accountId: tipsAccount.id,
      memo: "Чаевые за смену",
      shiftId: x.id
    };

    if (linkedTips.length) {
      Object.assign(linkedTips[0], tipData);
      db.money = db.money.filter(
        op => op.shiftId !== x.id || op.id === linkedTips[0].id
      );
    } else {
      db.money.unshift({
        id: uid(),
        ...tipData
      });
    }
  } else if (tips <= 0) {
    db.money = db.money.filter(op => op.shiftId !== x.id);
  }

  editingShiftId = null;
  event.target.reset();
  event.target.elements.date.value = today();
  $("#shiftFormWrap").hidden = true;

  save();
  tab("shifts");
  alert("Смена сохранена.");
};


/* ОПЕРАЦИИ: ДОХОДЫ И РАСХОДЫ */

$("#moneyType").addEventListener("change", fillSelects);
$("#moneyForm").elements.date.value = today();
$("#moneyForm").elements.currency.value = db.currency;


function openMoneyEditor(id) {
  const item = db.money.find(x => x.id === id);
  if (!item) return;

  document.getElementById("moneyEditorOverlay")?.remove();

  const overlay = document.createElement("div");
  overlay.id = "moneyEditorOverlay";

  const currencies = [
    "PLN", "EUR", "USD", "GBP", "CHF",
    "CZK", "BTC", "ETH", "XAU"
  ];

  const accounts = db.accounts.map(a =>
    `<option value="${escapeHTML(a.id)}"
      ${a.id === item.accountId ? "selected" : ""}>
      ${escapeHTML(a.name)}
    </option>`
  ).join("");

  overlay.innerHTML = `
    <div style="
      position:fixed; inset:0; z-index:99999;
      background:rgba(0,0,0,.7);
      display:flex; align-items:center;
      justify-content:center; padding:16px;
      overflow:auto;
    ">
      <div id="moneyEditorPanel" style="
        background:var(--card,#fff);
        color:var(--text,#17231d);
        width:100%; max-width:480px;
        max-height:90vh; overflow-y:auto;
        padding:22px; border-radius:20px;
        box-sizing:border-box;
      ">
        <h2 style="margin-top:0">Редактировать операцию</h2>

        <form id="moneyEditorForm">

          <label>Тип операции
            <select name="type" id="editorType">
              <option value="income"
                ${item.type === "income" ? "selected" : ""}>
                Доход
              </option>
              <option value="expense"
                ${item.type === "expense" ? "selected" : ""}>
                Расход
              </option>
            </select>
          </label>

          <label>Сумма
            <input name="amount" type="number"
              min="0.01" step="0.01" required
              value="${Number(item.amount)}">
          </label>

          <label>Валюта
            <select name="currency">
              ${currencies.map(c =>
                `<option value="${c}"
                  ${c === (item.currency || db.currency) ? "selected" : ""}>
                  ${c}
                </option>`
              ).join("")}
            </select>
          </label>

          <label>Категория
            <select name="category" id="editorCategory" required>
            </select>
          </label>

          <label>Счёт
            <select name="accountId" required>
              ${accounts}
            </select>
          </label>

          <label>Дата
            <input name="date" type="date" required
              value="${escapeHTML(item.date || today())}">
          </label>

          <label>Комментарий
            <textarea name="memo" rows="3"
              placeholder="Комментарий">${escapeHTML(item.memo || "")}</textarea>
          </label>

          <div style="
            display:flex; gap:10px;
            margin-top:22px;
          ">
            <button type="button" id="editorCancel"
              class="secondary" style="flex:1">
              Отмена
            </button>

            <button type="submit"
              class="primary" style="flex:1">
              Сохранить
            </button>
          </div>

          <button type="button" id="editorDelete"
            style="
              width:100%; margin-top:12px;
              background:#f8e5e2; color:#a83225;
            ">
            Удалить операцию
          </button>

        </form>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const form = overlay.querySelector("#moneyEditorForm");
  const typeSelect = overlay.querySelector("#editorType");
  const categorySelect = overlay.querySelector("#editorCategory");

  function updateCategories() {
    const categories = db.categories[typeSelect.value] || [];
    const current = item.category;

    categorySelect.innerHTML = [
      ...new Set([
        ...categories,
        ...(typeSelect.value === item.type && current ? [current] : [])
      ])
    ].map(c =>
      `<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`
    ).join("");

    if (typeSelect.value === item.type) {
      categorySelect.value = current;
    }
  }

  updateCategories();

  typeSelect.addEventListener("change", updateCategories);

  overlay.querySelector("#editorCancel").onclick = () => {
    overlay.remove();
  };

  form.onsubmit = event => {
    event.preventDefault();

    const data = Object.fromEntries(new FormData(form));
    const amount = Number(data.amount);

    if (!Number.isFinite(amount) || amount <= 0) {
      return alert("Укажи корректную сумму.");
    }

    if (!account(data.accountId)) {
      return alert("Выбери существующий счёт.");
    }

    Object.assign(item, {
      type: data.type,
      amount,
      currency: data.currency,
      category: data.category,
      accountId: data.accountId,
      date: data.date,
      memo: data.memo.trim()
    });

    overlay.remove();
    save();
  };

  overlay.querySelector("#editorDelete").onclick = () => {
    if (!confirm("Удалить эту операцию?")) return;
    overlay.remove();
    remove("money", id);
  };
}


$("#moneyForm").onsubmit = event => {
  event.preventDefault();

  const x = Object.fromEntries(new FormData(event.target));
  x.amount = Number(x.amount);
  x.currency = (x.currency || db.currency).toUpperCase();

  if (!x.accountId || !account(x.accountId)) {
    return alert("Выбери счёт.");
  }

  x.id = uid();
  db.money.unshift(x);

  event.target.reset();
  event.target.elements.date.value = today();
  event.target.elements.currency.value = db.currency;

  save();
  tab("money");
  alert("Операция сохранена.");
};

/* УДАЛЕНИЕ И РЕДАКТИРОВАНИЕ */

function remove(arr, id) {
  if (arr === "money") {
    const item = db.money.find(x => x.id === id);
    if (!item) return;

    if (!confirm("Удалить эту операцию?")) return;

    db.money = db.money.filter(x => x.id !== id);
    save();
    return;
  }

  if (arr === "shifts") {
    const shift = db.shifts.find(x => x.id === id);
    if (!shift) return;

    if (!confirm("Удалить смену и связанные с ней начисления зарплаты и чаевых?")) return;

    db.shifts = db.shifts.filter(x => x.id !== id);
    db.money = db.money.filter(x => x.shiftId !== id);
    save();
    return;
  }

  if (arr === "assets") {
    if (!confirm("Удалить этот актив?")) return;
    db.assets = db.assets.filter(x => x.id !== id);
    save();
  }
}

window.remove = remove;
window.openMoneyEditor = openMoneyEditor;

/* АКТИВЫ И КОТИРОВКИ */

const assetNames = {
  PLN: "Польский злотый",
  EUR: "Евро",
  USD: "Доллар США",
  BTC: "Bitcoin",
  ETH: "Ethereum",
  XAU: "Золото",
  XAG: "Серебро"
};

async function loadQuotes() {
  const status = $("#quoteStatus");
  if (status) status.textContent = "Обновление котировок…";

  try {
    const [ratesResponse, cryptoResponse] = await Promise.all([
      fetch("https://api.frankfurter.app/latest?from=PLN"),
      fetch("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=pln")
    ]);

    if (!ratesResponse.ok || !cryptoResponse.ok) {
      throw new Error("Quote service unavailable");
    }

    const ratesData = await ratesResponse.json();
    const cryptoData = await cryptoResponse.json();

    quoteCache = {
      PLN: 1,
      EUR: 1 / Number(ratesData.rates.EUR),
      USD: 1 / Number(ratesData.rates.USD),
      BTC: Number(cryptoData.bitcoin.pln),
      ETH: Number(cryptoData.ethereum.pln)
    };

    quoteUpdatedAt = new Date().toISOString();
    localStorage.setItem("myfinance_quotes", JSON.stringify({
      quotes: quoteCache,
      updatedAt: quoteUpdatedAt
    }));

    if (status) status.textContent = "Котировки обновлены.";
  } catch {
    try {
      const cached = JSON.parse(localStorage.getItem("myfinance_quotes") || "{}");
      quoteCache = cached.quotes || {};
      quoteUpdatedAt = cached.updatedAt || null;
      if (status) {
        status.textContent = quoteUpdatedAt
          ? "Нет соединения. Используются последние сохранённые котировки."
          : "Котировки недоступны. Проверь интернет и попробуй позже.";
      }
    } catch {
      if (status) status.textContent = "Котировки сейчас недоступны.";
    }
  }

  renderAssets();
}

function assetValue(asset) {
  const symbol = asset.name;
  const quantity = Number(asset.quantity || 0);

  if (symbol === "PLN") return quantity;

  if (quoteCache[symbol]) {
    return quantity * quoteCache[symbol];
  }

  // Старые активы сохраняют прежнюю оценку, если котировки нет.
  if (asset.quote && asset.quoteCurrency === db.currency) {
    return quantity * asset.quote;
  }

  return null;
}

function renderAssets() {
  const list = $("#assetList");
  const homeList = $("#homeAssets");

  const rows = db.assets.map(asset => {
    const value = assetValue(asset);
    const label = assetNames[asset.name] || asset.name;
    const quoteText = value === null
      ? "Котировка недоступна"
      : fmt(value);

    return card(
      `${label} (${asset.name})`,
      `Количество: ${asset.quantity}`,
      quoteText,
      `<button type="button" onclick="remove('assets','${asset.id}')">Удалить</button>`
    );
  });

  if (list) {
    list.innerHTML = rows.length
      ? rows.join("")
      : '<div class="empty">Активов пока нет.</div>';
  }

  if (homeList) {
    homeList.innerHTML = rows.length
      ? rows.join("")
      : '<div class="empty">Инвестиционных активов пока нет.</div>';
  }

  const status = $("#quoteStatus");
  if (status && quoteUpdatedAt) {
    status.textContent =
      "Последнее обновление котировок: " +
      new Date(quoteUpdatedAt).toLocaleString("ru-RU");
  }
}

$("#assetForm").onsubmit = event => {
  event.preventDefault();

  const x = Object.fromEntries(new FormData(event.target));
  x.id = uid();
  x.quantity = Number(x.quantity);
  x.unit = x.name;
  x.quote = 0;
  x.quoteCurrency = "PLN";

  const existing = db.assets.find(a => a.name === x.name);

  if (existing) {
    existing.quantity += x.quantity;
  } else {
    db.assets.unshift(x);
  }

  event.target.reset();
  save();
  tab("assets");
};

$("#assetForm").insertAdjacentHTML(
  "afterend",
  '<p id="quoteStatus" class="note">Котировки ещё не загружены.</p><button id="refreshQuotesBtn" class="secondary" type="button">Обновить котировки</button>'
);

$("#refreshQuotesBtn").addEventListener("click", loadQuotes);

/* ===== ЛОГИКА КАЛЕНДАРЯ ===== */

let calendarMode = "month";
let calendarCursor = new Date();
let selectedCalendarDate = today();
let editingCalendarId = null;

function calendarKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function calendarDate(value) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function calendarShift(date, amount) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}

function calendarWeekStart(date) {
  const result = new Date(date);
  result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
  return result;
}

function calendarOccurs(event, date) {
  const start = calendarDate(event.date);
  const days = Math.round((date - start) / 86400000);

  if (days < 0) return false;

  if (!event.repeat || event.repeat === "none") {
    return days === 0;
  }

  if (event.repeat === "weekly") return days % 7 === 0;

  if (event.repeat === "monthly") {
    return date.getDate() === start.getDate();
  }

  if (event.repeat === "yearly") {
    return date.getDate() === start.getDate() &&
      date.getMonth() === start.getMonth();
  }

  return false;
}

function calendarItems(date) {
  const key = calendarKey(date);

  const items = db.calendarEvents
    .filter(event => calendarOccurs(event, date))
    .map(event => ({
      ...event,
      paid: (event.paidDates || []).includes(key)
    }));

  db.shifts
    .filter(shift => shift.date === key)
    .forEach(shift => {
      items.push({
        id: shift.id,
        title: "Смена · " + (shift.workplace || "Ресторан"),
        kind: "shift",
        shift
      });
    });

  return items;
}

function renderCalendar() {
  const grid = $("#calendarGrid");
  if (!grid) return;

  const names = [
    "Январь", "Февраль", "Март", "Апрель",
    "Май", "Июнь", "Июль", "Август",
    "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"
  ];

  let dates = [];

  if (calendarMode === "month") {
    const first = new Date(
      calendarCursor.getFullYear(),
      calendarCursor.getMonth(),
      1
    );

    const start = calendarWeekStart(first);

    dates = Array.from(
      { length: 42 },
      (_, i) => calendarShift(start, i)
    );

    $("#calendarPeriod").textContent =
      names[calendarCursor.getMonth()] +
      " " + calendarCursor.getFullYear();

  } else if (calendarMode === "week") {
    const start = calendarWeekStart(calendarCursor);

    dates = Array.from(
      { length: 7 },
      (_, i) => calendarShift(start, i)
    );

    $("#calendarPeriod").textContent =
      calendarKey(dates[0]) + " — " + calendarKey(dates[6]);

  } else {
    dates = [calendarDate(selectedCalendarDate)];

    $("#calendarPeriod").textContent =
      dates[0].toLocaleDateString("ru-RU", {
        day: "numeric",
        month: "long",
        year: "numeric"
      });
  }

  grid.className = "calendar-grid " + calendarMode;

  grid.innerHTML = calendarMode === "day"
    ? ""
    : ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]
        .map(day => `<div class="calendar-weekday">${day}</div>`)
        .join("");

  dates.forEach(date => {
    const key = calendarKey(date);
    const items = calendarItems(date);

    const cell = document.createElement("button");
    cell.type = "button";
    cell.dataset.date = key;

    cell.className = "calendar-cell" +
      (calendarMode === "month" &&
       date.getMonth() !== calendarCursor.getMonth()
        ? " outside" : "") +
      (key === today() ? " today" : "") +
      (key === selectedCalendarDate ? " selected" : "");

    cell.innerHTML =
      `<span class="calendar-date">${date.getDate()}</span>` +
      items.slice(0, 3).map(item =>
        `<span class="calendar-chip ${
          item.kind === "shift" ? "shift-chip" :
          item.kind === "payment"
            ? (item.paid ? "paid-chip" : "payment-chip")
            : "event-chip"
        }">${escapeHTML(item.title)}</span>`
      ).join("") +
      (items.length > 3
        ? `<span class="calendar-more">+${items.length - 3}</span>`
        : "");

    grid.appendChild(cell);
  });

  const details = $("#calendarDayDetails");
  const items = calendarItems(calendarDate(selectedCalendarDate));

  details.innerHTML =
    `<h3>${calendarDate(selectedCalendarDate)
      .toLocaleDateString("ru-RU", {
        weekday: "long",
        day: "numeric",
        month: "long"
      })}</h3>` +

    (items.length
      ? items.map(item => {
          
          if (item.kind === "shift") {
            return `
              <div class="calendar-detail shift-detail">
                <strong>${escapeHTML(item.title)}</strong>
                <small>
                  ${item.shift.start || ""}–${item.shift.end || ""}
                </small>
                <div class="calendar-actions">
                  <button type="button"
                    data-edit-shift="${escapeHTML(item.id)}">
                    Изменить
                  </button>
                  <button type="button"
                    data-delete-shift="${escapeHTML(item.id)}">
                    Удалить
                  </button>
                </div>
              </div>`;
          }

          const overdue =
            item.kind === "payment" &&
            !item.paid &&
            selectedCalendarDate < today();

          return `
            <div class="calendar-detail ${
              item.kind === "payment"
                ? "payment-detail"
                : "event-detail"
            } ${overdue ? "overdue" : ""}">

              <div>
                <strong>${escapeHTML(item.title)}</strong>
                <small>
                  ${item.kind === "payment"
                    ? item.paid ? "Оплачено"
                    : overdue ? "Просрочено" : "Ожидает оплаты"
                    : "Запланированное событие"}
                  ${item.amount ? " · " + fmt(item.amount) : ""}
                </small>
              </div>

              ${item.kind === "payment" ? `
  <button type="button"
    data-toggle-paid="${escapeHTML(item.id)}">
    ${item.paid ? "Вернуть" : "Оплачено"}
  </button>
` : ""}

<div class="calendar-actions">
  <button type="button"
    data-edit-calendar="${escapeHTML(item.id)}">
    Изменить
  </button>

  <button type="button"
    data-delete-calendar="${escapeHTML(item.id)}">
    Удалить
  </button>
</div>

            </div>`;
        }).join("")
      : '<p class="empty">На эту дату ничего не запланировано.</p>');
}

/* Выбор даты */

$("#calendarGrid")?.addEventListener("click", event => {
  const cell = event.target.closest("[data-date]");
  if (!cell) return;

  selectedCalendarDate = cell.dataset.date;
  calendarCursor = calendarDate(selectedCalendarDate);

  if (calendarMode === "month") {
    calendarMode = "day";
  }

  renderCalendar();
});

/* Смена режима */

document.querySelectorAll("[data-calendar-mode]")
  .forEach(button => {
    button.addEventListener("click", () => {
      calendarMode = button.dataset.calendarMode;

      document.querySelectorAll("[data-calendar-mode]")
        .forEach(item => {
          item.classList.toggle(
            "active",
            item.dataset.calendarMode === calendarMode
          );
        });

      renderCalendar();
    });
  });

/* Предыдущий период */

$("#calendarPrev")?.addEventListener("click", () => {
  calendarCursor = calendarMode === "month"
    ? new Date(
        calendarCursor.getFullYear(),
        calendarCursor.getMonth() - 1,
        1
      )
    : calendarShift(
        calendarCursor,
        calendarMode === "week" ? -7 : -1
      );

  selectedCalendarDate = calendarKey(calendarCursor);
  renderCalendar();
});

/* Следующий период */

$("#calendarNext")?.addEventListener("click", () => {
  calendarCursor = calendarMode === "month"
    ? new Date(
        calendarCursor.getFullYear(),
        calendarCursor.getMonth() + 1,
        1
      )
    : calendarShift(
        calendarCursor,
        calendarMode === "week" ? 7 : 1
      );

  selectedCalendarDate = calendarKey(calendarCursor);
  renderCalendar();
});

/* Сегодня */

$("#calendarToday")?.addEventListener("click", () => {
  calendarCursor = new Date();
  selectedCalendarDate = today();
  renderCalendar();
});

/* Создание события */


$("#calendarEventForm")?.addEventListener("submit", event => {
  event.preventDefault();

  const data = Object.fromEntries(new FormData(event.target));
  const title = String(data.title || "").trim();

  if (editingCalendarId) {
    const item = db.calendarEvents.find(
      event => event.id === editingCalendarId
    );

    if (item) {
      item.title = title;
      item.date = data.date;
      item.kind = data.kind;
      item.amount = Number(data.amount || 0);
      item.accountId = data.accountId || db.accounts[0]?.id || "mbank";
      item.repeat = data.repeat || "none";
    }

    editingCalendarId = null;
  } else {
    db.calendarEvents.unshift({
      id: uid(),
      title,
      date: data.date,
      kind: data.kind,
      amount: Number(data.amount || 0),
      accountId: data.accountId || db.accounts[0]?.id || "mbank",
      repeat: data.repeat || "none",
      paidDates: []
    });
  }

  selectedCalendarDate = data.date;
  calendarCursor = calendarDate(data.date);

  event.target.reset();
  event.target.elements.date.value = selectedCalendarDate;

  save();
  tab("calendar");
});


/* Отметка платежа */


$("#calendarDayDetails")?.addEventListener("click", event => {
  const button = event.target.closest("[data-toggle-paid]");
  if (!button) return;

  const item = db.calendarEvents.find(
    x => x.id === button.dataset.togglePaid
  );

  if (!item || item.kind !== "payment") return;

  item.paidDates ||= [];

  const alreadyPaid = item.paidDates.includes(selectedCalendarDate);

  const linkedExpense = db.money.find(
    x =>
      x.calendarEventId === item.id &&
      x.calendarDate === selectedCalendarDate
  );

  if (alreadyPaid) {
    item.paidDates = item.paidDates.filter(
      date => date !== selectedCalendarDate
    );

    if (linkedExpense) {
      db.money = db.money.filter(
        x => x.id !== linkedExpense.id
      );
    }
  } else {
    const amount = Number(item.amount || 0);
    const accountId = item.accountId || db.accounts[0]?.id;

    if (!Number.isFinite(amount) || amount <= 0) {
      return alert("Укажи сумму платежа больше нуля.");
    }

    if (!account(accountId)) {
      return alert("Выбери существующий счёт для оплаты.");
    }

    if (!linkedExpense) {
      db.money.unshift({
        id: uid(),
        type: "expense",
        amount,
        currency: db.currency,
        category: db.categories.expense.includes("Жильё")
          ? "Жильё"
          : "Другое",
        date: selectedCalendarDate,
        accountId,
        memo: "Оплата: " + item.title,
        calendarEventId: item.id,
        calendarDate: selectedCalendarDate
      });
    }

    item.paidDates.push(selectedCalendarDate);
  }

  save();
});

/* Редактирование и удаление событий календаря */

$("#calendarDayDetails")?.addEventListener("click", event => {
    const editShiftButton = event.target.closest("[data-edit-shift]");
  const deleteShiftButton = event.target.closest("[data-delete-shift]");

  if (editShiftButton) {
    editShift(editShiftButton.dataset.editShift);
    return;
  }

  if (deleteShiftButton) {
    remove("shifts", deleteShiftButton.dataset.deleteShift);
    return;
  }
  const editButton = event.target.closest("[data-edit-calendar]");
  const deleteButton = event.target.closest("[data-delete-calendar]");

  if (editButton) {
    const item = db.calendarEvents.find(
      x => x.id === editButton.dataset.editCalendar
    );

    if (!item) return;

    const form = $("#calendarEventForm");
    if (!form) return;

    editingCalendarId = item.id;
    form.elements.title.value = item.title || "";
    form.elements.date.value = item.date || "";
    form.elements.kind.value = item.kind || "event";
    form.elements.amount.value = item.amount || "";
    form.elements.accountId.value = item.accountId || "";
    form.elements.repeat.value = item.repeat || "none";

    form.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }

  if (deleteButton) {
    const item = db.calendarEvents.find(
      x => x.id === deleteButton.dataset.deleteCalendar
    );

    if (!item) return;

    if (!confirm("Удалить это событие? Уже созданные расходы останутся в истории.")) {
      return;
    }

    db.money.forEach(operation => {
      if (operation.calendarEventId === item.id) {
        delete operation.calendarEventId;
        delete operation.calendarDate;
      }
    });

    db.calendarEvents = db.calendarEvents.filter(
      x => x.id !== item.id
    );

    save();
  }
});


/* РЕНДЕР */

function render() {
  fillSelects();
  fillRestaurants();

  const month = today().slice(0, 7);
  const currentMoney = monthItems(db.money, month).filter(
    x => (x.currency || db.currency).toUpperCase() === db.currency.toUpperCase()
  );

  const income = currentMoney
    .filter(x => x.type === "income")
    .reduce((sum, x) => sum + Number(x.amount || 0), 0);

  const expense = currentMoney
    .filter(x => x.type === "expense")
    .reduce((sum, x) => sum + Number(x.amount || 0), 0);

  const currentShifts = monthItems(db.shifts, month);
  const totalHours = currentShifts.reduce((sum, x) => sum + hours(x), 0);
  const tips = currentShifts.reduce((sum, x) =>
    sum + Number(x.cashTips || 0) +
    Number(x.cardTips || 0) -
    Number(x.bar || 0), 0);

  $("#sumIncome").textContent = fmt(income);
  $("#sumExpense").textContent = fmt(expense);
  $("#sumHours").textContent = totalHours.toFixed(1) + " ч";
  $("#sumTips").textContent = fmt(tips);
  $("#homeCurrency").textContent = "Основная валюта: " + db.currency;

  const cashTotal = db.accounts.reduce(
    (sum, a) => sum + accountBalance(a.id), 0
  );

  const assetsTotal = db.assets.reduce(
    (sum, a) => sum + Number(assetValue(a) || 0), 0
  );

  $("#totalBalance").textContent = fmt(cashTotal + assetsTotal);

    const accountRows = db.accounts.map(a => `
    <button type="button"
      class="item account-card"
  data-account-id="${escapeHTML(a.id)}"

      <span class="item-content">
        <strong>${escapeHTML(a.name)}</strong>
        <small>Баланс счёта</small>
      </span>
      <span class="account-card-value">
        <strong>${escapeHTML(fmt(accountBalance(a.id)))}</strong>
        <small>Подробнее →</small>
      </span>
    </button>
  `).join("");

  if ($("#accountList")) {
    $("#accountList").innerHTML = accountRows || "Счетов пока нет.";
  }

  if ($("#financeAccountsList")) {
  $("#financeAccountsList").innerHTML = db.accounts.map(a =>
    card(
      a.name,
      "Начальный баланс: " + fmt(a.balance),
      "Текущий: " + fmt(accountBalance(a.id)),
      `<button type="button" onclick="editOpeningBalance('${a.id}')">Изменить начальный баланс</button>
       <button type="button" onclick="removeAccount('${a.id}')">Удалить</button>`
    )
  ).join("");
}

  const shiftRows = filteredShifts();

  $("#monthShifts").textContent = shiftRows.length;

  $("#monthHours").textContent = shiftRows
    .reduce((sum, x) => sum + hours(x), 0).toFixed(1);

  $("#monthTurnover").textContent = fmt(
    shiftRows.reduce((sum, x) => sum + Number(x.turnover || 0), 0)
  );

  const turnover = shiftRows.reduce(
    (sum, x) => sum + Number(x.turnover || 0), 0
  );

  const allTips = shiftRows.reduce(
    (sum, x) => sum + Number(x.cashTips || 0) + Number(x.cardTips || 0), 0
  );

  const afterBar = shiftRows.reduce(
    (sum, x) => sum + Number(x.cashTips || 0) +
      Number(x.cardTips || 0) - Number(x.bar || 0), 0
  );

  $("#monthTipRate").textContent = turnover
    ? (allTips / turnover * 100).toFixed(2) + "%"
    : "—";

  $("#monthNetRate").textContent = turnover
    ? (afterBar / turnover * 100).toFixed(2) + "%"
    : "—";

  $("#monthBar").textContent = fmt(
    shiftRows.reduce((sum, x) => sum + Number(x.bar || 0), 0)
  );

  $("#shiftList").innerHTML = db.shifts.length
    ? db.shifts.map(x => card(
        `${x.date} · ${x.workplace || "Смена"}`,
        `${x.start || ""}–${x.end || ""} · ${hours(x).toFixed(2)} ч`,
        `Чаевые ${fmt(Number(x.cashTips || 0) + Number(x.cardTips || 0))}`,
        `<button type="button" onclick="remove('shifts','${x.id}')">Удалить</button>`
      )).join("")
    : '<div class="empty">Смен пока нет.</div>';

  
  $("#moneyList").innerHTML = db.money.length
    ? db.money.map(x => card(
        `${x.type === "income" ? "Доход" : "Расход"} · ${x.category || "Без категории"}`,
        `${x.date} · ${account(x.accountId)?.name || "Счёт не указан"}`,
        fmt(x.amount, x.currency),
        `<button type="button" class="icon-button"
          title="Изменить" aria-label="Изменить"
          onclick="openMoneyEditor('${x.id}')">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 20h9"/>
            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>
          </svg>
        </button>
        <button type="button" class="icon-button danger"
          title="Удалить" aria-label="Удалить"
          onclick="remove('money','${x.id}')">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 6h18"/>
            <path d="M8 6V4h8v2"/>
            <path d="m19 6-1 14H6L5 6"/>
            <path d="M10 11v5M14 11v5"/>
          </svg>
        </button>`
      )).join("")
    : '<div class="empty">Операций пока нет.</div>';

  const recent = [...db.money].sort((a, b) =>
    (b.date || "").localeCompare(a.date || "")
  ).slice(0, 6);

  $("#recent").innerHTML = recent.length
    ? recent.map(x => card(
        `${x.type === "income" ? "Доход" : "Расход"} · ${x.category || ""}`,
        x.date,
        fmt(x.amount, x.currency),
        `<button type="button" class="icon-button"
          title="Изменить" aria-label="Изменить"
          onclick="openMoneyEditor('${x.id}')">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 20h9"/>
            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>
          </svg>
        </button>
        <button type="button" class="icon-button danger"
          title="Удалить" aria-label="Удалить"
          onclick="remove('money','${x.id}')">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 6h18"/>
            <path d="M8 6V4h8v2"/>
            <path d="m19 6-1 14H6L5 6"/>
            <path d="M10 11v5M14 11v5"/>
          </svg>
        </button>`
      )).join("")
    : '<div class="empty">Пока нет операций.</div>';


  renderAssets();
  renderCalendar();
}
function editOpeningBalance(id) {
  const item = account(id);
  if (!item) return;

  const answer = prompt(
    "Укажи новый начальный баланс счёта «" + item.name + "».",
    String(item.balance ?? 0)
  );

  if (answer === null) return;

  const value = Number(answer.trim().replace(",", "."));

  if (!Number.isFinite(value)) {
    return alert("Введи корректную сумму.");
  }

  item.balance = value;
  save();
}

window.editOpeningBalance = editOpeningBalance;
function removeAccount(id) {
  if (db.money.some(x => x.accountId === id) ||
      db.transfers.some(x => x.from === id || x.to === id)) {
    return alert("На этом счёте есть операции или переводы. Сначала перенеси их.");
  }

  if (db.accounts.length <= 1) {
    return alert("Нельзя удалить последний счёт.");
  }

  if (!confirm("Удалить этот счёт?")) return;

  db.accounts = db.accounts.filter(a => a.id !== id);
  save();
}

window.removeAccount = removeAccount;

/* РЕЗЕРВНОЕ КОПИРОВАНИЕ */

function downloadBackup(data = db, filename = "my-finance-backup.json") {
  const blob = new Blob([JSON.stringify({
    app: "MY FINANCE",
    version: 3,
    createdAt: new Date().toISOString(),
    data
  }, null, 2)], { type: "application/json" });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$("#backupBtn").onclick = () => downloadBackup();
$("#exportBtn").onclick = () => downloadBackup();
$("#restoreBtn").onclick = () => $("#restoreFile").click();

$("#restoreFile").onchange = async event => {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    const parsed = JSON.parse(await file.text());
    const data = parsed.data || parsed;

    if (!data || !Array.isArray(data.shifts) ||
        !Array.isArray(data.money) || !Array.isArray(data.assets) ||
        typeof data.currency !== "string") {
      throw new Error("Invalid backup");
    }

    if (!confirm("Восстановить копию? Текущие данные будут заменены.")) {
      return;
    }

    downloadBackup(db, "my-finance-before-restore.json");

    db = {
      ...defaults,
      ...data,
      accounts: data.accounts || defaults.accounts,
      transfers: data.transfers || [],
      restaurants: data.restaurants || [],
      categories: data.categories || defaults.categories,
      allocations: data.allocations || defaults.allocations
    };

    db.money = db.money.map(x => ({
      ...x,
      accountId: x.accountId || "mbank"
    }));

    $("#settingsForm").elements.currency.value = db.currency;
    save();
    alert("Резервная копия восстановлена.");
  } catch {
    alert("Файл повреждён или имеет неправильный формат.");
  } finally {
    event.target.value = "";
  }
};

/* НАСТРОЙКИ */

$("#settingsForm").elements.currency.value = db.currency;

$("#settingsForm").onsubmit = event => {
  event.preventDefault();
  db.currency = new FormData(event.target)
    .get("currency").trim().toUpperCase();

  $("#moneyForm").elements.currency.value = db.currency;
  save();
  alert("Настройки сохранены.");
};

$("#clearBtn").onclick = () => {
  if (!confirm("Удалить все данные с этого устройства? Сначала сделай экспорт.")) {
    return;
  }

  db = structuredClone(defaults);
  save();
};
 function showInitialBalances() {
  if (!isFirstLaunch) return;

  const overlay = document.createElement("div");
  overlay.id = "initialBalanceOverlay";

  overlay.style.cssText = `
    position:fixed;
    inset:0;
    z-index:9999;
    display:flex;
    align-items:center;
    justify-content:center;
    padding:20px;
    background:rgba(0,0,0,.85);
    overflow-y:auto;
  `;

  const fields = db.accounts.map(a => `
    <label style="display:block;margin:16px 0">
      <strong>${escapeHTML(a.name)}</strong>
      <input
        type="number"
        step="0.01"
        inputmode="decimal"
        data-opening="${escapeHTML(a.id)}"
        value="${Number(a.balance || 0)}"
        style="display:block;width:100%;box-sizing:border-box;padding:14px;margin-top:8px;border-radius:10px"
      >
    </label>
  `).join("");

  overlay.innerHTML = `
    <div style="background:#181818;color:white;padding:24px;border-radius:18px;width:100%;max-width:420px;max-height:90vh;overflow:auto">
      <small>MY FINANCE</small>
      <h2>Начальный капитал</h2>
      <p>Укажи, сколько денег уже есть на каждом счёте.</p>
      <p style="color:#aaa">
        Эти суммы не будут считаться доходами.
      </p>

      <form id="openingBalanceForm">
        ${fields}
        <button type="submit"
          style="width:100%;padding:15px;border:0;border-radius:10px;font-weight:bold">
          Сохранить и начать
        </button>
      </form>
    </div>
  `;

  document.body.appendChild(overlay);

  $("#openingBalanceForm").onsubmit = event => {
    event.preventDefault();

    const inputs = overlay.querySelectorAll("[data-opening]");

    for (const input of inputs) {
      const value = Number(input.value.replace(",", "."));

      if (!Number.isFinite(value)) {
        return alert("Проверь введённые суммы.");
      }

      const item = account(input.dataset.opening);
      if (item) item.balance = value;
    }

    save();
    overlay.remove();
  };
}
/* СТАРТ */

addAccountInterface();

$("#shiftMonthFilter").value = today().slice(0, 7);

render();
showInitialBalances();
loadQuotes();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
