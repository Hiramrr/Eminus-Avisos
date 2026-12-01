import { fold } from "../lib/util.js";
import { h, icon } from "./dom.js";

export function createSearch(onChange) {
  let query = "";
  return {
    get query() {
      return query;
    },
    clear() {
      query = "";
    },
    matches(...texts) {
      if (!query.trim()) return true;
      const hay = fold(texts.join(" "));
      return fold(query).split(/\s+/).filter(Boolean).every((word) => hay.includes(word));
    },
    box(placeholder) {
      return h(
        "label",
        { class: "search" },
        icon("search"),
        h("input", {
          id: "q",
          type: "search",
          placeholder,
          value: query,
          autocomplete: "off",
          "aria-label": placeholder,
          oninput: (event) => {
            query = event.target.value;
            onChange();
          },
        }),
      );
    },
  };
}
