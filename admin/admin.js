import { configured, request, watchNotice, photoURL } from "../js/notice.js?v=4";

const byId = id => document.getElementById(id);
const login = byId("login"), editor = byId("editor"), logout = byId("logout");
const status = byId("status"), remove = byId("remove"), publish = byId("publish");
let token, refresh, sessionTimer;

login.hidden = !configured;
status.textContent = configured ? "Войдите в аккаунт администратора." : "База данных ещё не подключена.";

function signOut(message) {
  clearTimeout(sessionTimer);
  const previous = token;
  token = null;
  if (previous) request("/auth/v1/logout?scope=local", {}, previous).catch(() => {});
  editor.reset();
  clearPicture();
  archive.close();
  records.replaceChildren();
  login.reset();
  historyButton.hidden = editor.hidden = logout.hidden = true;
  login.hidden = false;
  status.textContent = message;
}
logout.onclick = () => signOut("Вы вышли из панели.");
window.addEventListener("pagehide", () => { if (token) signOut("Войдите снова."); });

function render(notice) {
  remove.hidden = !notice;
  publish.textContent = notice ? "Заменить объявление" : "Опубликовать";
  byId("current").textContent = notice
    ? "До " + new Date(notice.expires_at).toLocaleString("ru-RU") + " · " + notice.message
    : "Сейчас нет активного объявления.";
}

login.onsubmit = async event => {
  event.preventDefault();
  const button = login.querySelector("button");
  button.disabled = true;
  status.textContent = "Проверяем доступ…";
  try {
    const username = login.elements.username.value.trim().toLowerCase();
    const password = login.elements.password.value;
    login.elements.password.value = "";
    if (!/^[a-z0-9_-]{1,40}$/.test(username)) {
      status.textContent = "Неверный логин или пароль.";
      return;
    }
    const session = await request("/auth/v1/token?grant_type=password", {
      email: username + "@tindog.invalid", password
    });
    token = session.access_token;
    if (await request("/rest/v1/rpc/tindog_admin", {}, token) !== true) {
      signOut("У этой учётной записи нет прав администратора.");
      return;
    }
    sessionTimer = setTimeout(() => signOut("Сессия истекла. Войдите снова."), session.expires_in * 1000);
    login.hidden = true;
    historyButton.hidden = logout.hidden = editor.hidden = false;
    status.textContent = "Объявление увидят все посетители сайта.";
    if (refresh) refresh();
    else refresh = watchNotice(render, () => {
      if (token) status.textContent = "Не удалось проверить текущее объявление.";
    });
  } catch (error) {
    if (!token && [400, 403].includes(error.status)) {
      status.textContent = "Неверный логин или пароль.";
    } else signOut("Не удалось войти. Проверьте подключение.");
  } finally {
    button.disabled = false;
  }
};

async function save(body, minutes) {
  publish.disabled = remove.disabled = logout.disabled = true;
  try {
    picture.disabled = clearButton.disabled = true;
    await request("/rest/v1/rpc/tindog_publish", {
      body, minutes, image_data: body ? imageData : null
    }, token);
    if (!token) return;
    editor.reset();
    clearPicture();
    status.textContent = body ? "Объявление опубликовано." : "Объявление снято.";
    await refresh();
  } catch (error) {
    if ([401, 403].includes(error.status)) signOut("Доступ истёк. Войдите снова.");
    else status.textContent = "Не удалось подтвердить изменение. Проверьте подключение.";
  } finally {
    picture.disabled = clearButton.disabled = false;
    publish.disabled = remove.disabled = logout.disabled = false;
  }
}
editor.onsubmit = event => {
  event.preventDefault();
  const message = editor.elements.message.value.trim();
  if (!message) { status.textContent = "Введите текст объявления."; return; }
  if (picture.files.length && !imageData) return;
  save(message, editor.elements.minutes.valueAsNumber);
};
remove.onclick = () => save(null, null);

const picture = byId("picture"), preview = byId("preview"), clearButton = byId("clear-photo");
let imageData = null;
function clearPicture() {
  picture.value = "";
  imageData = null;
  preview.removeAttribute("src");
  preview.hidden = clearButton.hidden = true;
}
clearButton.onclick = clearPicture;

async function compress(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10 * 1024 ** 2) {
    throw new Error("Выберите JPG, PNG или WebP размером до 10 МБ.");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    for (const size of [1024, 768, 512, 384]) {
      const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const encoded = canvas.toDataURL("image/jpeg", .82).split(",")[1];
      if (encoded && encoded.length <= 273064) return encoded;
    }
    throw new Error("Не удалось уменьшить изображение.");
  } finally {
    bitmap.close();
  }
}

picture.onchange = async () => {
  const file = picture.files[0];
  if (!file) return clearPicture();
  imageData = null;
  publish.disabled = picture.disabled = remove.disabled = clearButton.disabled = true;
  status.textContent = "Подготавливаем картинку…";
  try {
    const data = await compress(file);
    if (!token || picture.files[0] !== file) return;
    imageData = data;
    preview.src = "data:image/jpeg;base64," + data;
    preview.hidden = clearButton.hidden = false;
    status.textContent = "Картинка готова к публикации.";
  } catch (error) {
    clearPicture();
    status.textContent = error.name === "Error" ? error.message : "Не удалось открыть картинку.";
  } finally {
    publish.disabled = picture.disabled = remove.disabled = clearButton.disabled = false;
  }
};

const historyButton = byId("open-history"), archive = byId("archive"), records = byId("records");
const info = byId("archive-status"), more = byId("more");
const states = { active: "Активно", replaced: "Заменено", removed: "Снято", expired: "Истекло" };
const date = value => value ? new Date(value).toLocaleString("ru-RU", {
  dateStyle: "short", timeStyle: "short"
}) : "Неизвестно";
let cursor, generation = 0;

function addRow(item) {
  const row = records.insertRow();
  const message = row.insertCell();
  message.textContent = item.message;
  if (item.has_photo) {
    const button = document.createElement("button");
    button.textContent = "Показать фото";
    button.onclick = async () => {
      button.disabled = true;
      try {
        const src = await photoURL(item.id, token);
        if (!src) throw new Error();
        const image = new Image();
        image.alt = "Картинка объявления";
        image.src = src;
        button.replaceWith(image);
      } catch {
        button.disabled = false;
        button.textContent = "Загрузить фото ещё раз";
      }
    };
    message.append(button);
  }
  const state = row.insertCell();
  state.dataset.state = item.state;
  state.textContent = states[item.state];
  row.insertCell().textContent = date(item.published_at);
  row.insertCell().textContent = date(item.end_time);
}

async function loadHistory() {
  const version = ++generation;
  info.textContent = "Загрузка…";
  more.hidden = true;
  try {
    const items = await request("/rest/v1/rpc/tindog_history", { before_id: cursor }, token);
    if (!token || generation !== version || !archive.open) return;
    const page = items.slice(0, 20);
    page.forEach(addRow);
    cursor = page.at(-1)?.id;
    more.hidden = items.length <= 20;
    info.textContent = records.rows.length ? "Время указано в вашем часовом поясе." : "Публикаций пока нет.";
  } catch {
    info.textContent = "Не удалось загрузить историю. Откройте её повторно.";
  }
}
historyButton.onclick = () => {
  records.replaceChildren();
  cursor = null;
  archive.showModal();
  loadHistory();
};
more.onclick = loadHistory;
byId("close-history").onclick = () => archive.close();
