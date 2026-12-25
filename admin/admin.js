import { configured, request, watchNotice } from "../js/notice.js";

const byId = id => document.getElementById(id);
const login = byId("login"), editor = byId("editor"), logout = byId("logout");
const status = byId("status"), remove = byId("remove"), publish = byId("publish");
const verify = byId("verify"), back = byId("back");
let token, refresh, sessionTimer, email;

login.hidden = !configured;
status.textContent = configured ? "Войдите в аккаунт администратора." : "База данных ещё не подключена.";

function signOut(message) {
  clearTimeout(sessionTimer);
  const previous = token;
  token = null;
  if (previous) request("/auth/v1/logout?scope=local", {}, previous).catch(() => {});
  editor.reset();
  verify.reset();
  verify.hidden = back.hidden = editor.hidden = logout.hidden = true;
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
  email = login.elements.email.value.trim();
  status.textContent = "Отправляем код…";
  try {
    await request("/auth/v1/otp", { email, create_user: true });
    login.hidden = true;
    verify.hidden = back.hidden = false;
    status.textContent = "Введите одноразовый код из письма Supabase.";
    verify.elements.code.focus();
  } catch (error) {
    status.textContent = error.status === 429
      ? "Лимит отправки исчерпан. Попробуйте позже."
      : "Не удалось отправить код. Проверьте адрес и подключение.";
  } finally {
    button.disabled = false;
  }
};
back.onclick = () => signOut("Войдите в аккаунт администратора.");

verify.onsubmit = async event => {
  event.preventDefault();
  const button = verify.querySelector("button");
  button.disabled = back.disabled = true;
  status.textContent = "Проверяем доступ…";
  try {
    const session = await request("/auth/v1/verify", {
      email, token: verify.elements.code.value, type: "email"
    });
    verify.reset();
    verify.hidden = back.hidden = true;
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
      status.textContent = "Код неверный или просрочен. Попробуйте ещё раз.";
    } else signOut("Не удалось войти. Проверьте подключение.");
  } finally {
    button.disabled = back.disabled = false;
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
