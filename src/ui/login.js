import { appURL, WEB } from "../lib/links.js";
import { snapshot } from "./data.js";
import { h, icon, sr } from "./dom.js";
import { mode, openWeb, send } from "./runtime.js";

export function renderLogin() {
  if (mode === "embed") {
    return h("main", { class: "login" }, h("div", { class: "hero" },
      h("h1", {}, "Conecta tu Eminus"),
      h("a", { class: "btn dark", href: appURL({ tab: "1" }), target: "_blank", rel: "noopener noreferrer" }, "Abrir acceso de Eminus Avisos", icon("arrow"), sr(" (se abre en una pestaña nueva)")),
    ));
  }
  const error = h("p", { id: "login-error", class: "error", role: "alert", hidden: true });
  const user = h("input", { id: "user", type: "text", autocomplete: "username", autocapitalize: "off", spellcheck: "false", placeholder: "zS12345678", required: true });
  const pass = h("input", { id: "pass", type: "password", autocomplete: "current-password", required: true });
  const remember = h("input", { type: "checkbox", checked: true, "aria-labelledby": "remember-label", "aria-describedby": "remember-hint" });
  const submit = h("button", { class: "btn", type: "submit", style: { width: "100%" } }, "Entrar");
  const form = h(
    "form",
    {
      onsubmit: async (e) => {
        e.preventDefault();
        form.setAttribute("aria-busy", "true");
        submit.disabled = true;
        submit.textContent = "Entrando…";
        error.hidden = true;
        for (const field of [user, pass]) {
          field.removeAttribute("aria-invalid");
          field.removeAttribute("aria-describedby");
        }
        const res = await send({ type: "login", username: user.value, password: pass.value, remember: remember.checked });
        form.removeAttribute("aria-busy");
        if (!res?.ok) {
          error.textContent = res?.message || "No se pudo entrar.";
          error.hidden = false;
          for (const field of [user, pass]) {
            field.setAttribute("aria-invalid", "true");
            field.setAttribute("aria-describedby", "login-error");
          }
          submit.disabled = false;
          submit.textContent = "Entrar";
        }
      },
    },
    h("div", { class: "field" }, h("label", { for: "user" }, "Usuario"), user),
    h("div", { class: "field" }, h("label", { for: "pass" }, "Contraseña"), pass),
    h(
      "label",
      { class: "check" },
      remember,
      h("span", {}, h("span", { id: "remember-label" }, "Mantener sesión"), h("small", { id: "remember-hint" }, "Guarda tus datos cifrados en este navegador para avisarte aunque no abras Eminus.")),
    ),
    error,
    submit,
  );
  const expired = snapshot.status?.state === "signedOut" && snapshot.status.expired;
  return h(
    "main",
    { class: "login" },
    h(
      "div",
      { class: "hero" },
      h("span", { class: "app-mark", svg: "mark", "aria-hidden": "true" }),
      h("h1", {}, expired ? "Tu sesión venció" : "Conecta tu Eminus"),
      h("p", {}, expired ? "Abre Eminus o entra aquí para seguir recibiendo avisos." : "Inicia sesión en Eminus como siempre y la extensión se conecta sola."),
      h("button", { class: "btn dark", style: { width: "100%" }, onclick: () => openWeb(WEB) }, "Abrir Eminus", icon("arrow"), sr(" (se abre en una pestaña nueva)")),
    ),
    h("section", { class: "card", style: { "margin-top": "10px" } }, h("h2", {}, "O entra aquí"), h("p", {}, "Con tu usuario y contraseña de la UV."), form),
  );
}
