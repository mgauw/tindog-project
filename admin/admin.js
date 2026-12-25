import { configured, request, watchNotice } from "../js/notice.js";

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
  login.reset();
  editor.hidden = logout.hidden = true;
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
    logout.hidden = editor.hidden = false;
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
    await request("/rest/v1/rpc/tindog_set_notice", { body, minutes }, token);
    if (!token) return;
    editor.reset();
    status.textContent = body ? "Объявление опубликовано." : "Объявление снято.";
    await refresh();
  } catch (error) {
    if ([401, 403].includes(error.status)) signOut("Доступ истёк. Войдите снова.");
    else status.textContent = "Не удалось подтвердить изменение. Проверьте подключение.";
  } finally {
    publish.disabled = remove.disabled = logout.disabled = false;
  }
}
editor.onsubmit = event => {
  event.preventDefault();
  const message = editor.elements.message.value.trim();
  if (!message) { status.textContent = "Введите текст объявления."; return; }
  save(message, editor.elements.minutes.valueAsNumber);
};
remove.onclick = () => save(null, null);
