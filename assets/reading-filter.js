const filter = document.querySelector(".reading-filter");
const buttons = [...filter.querySelectorAll("button[data-filter]")];
const cards = [...document.querySelectorAll(".reading-cards .column-card")];
const status = filter.querySelector(".reading-filter-status");
const categories = new Set(["other", ...buttons.filter((button) => button.dataset.filter !== "all").map((button) => button.dataset.filter)]);

if (cards.some((card) => !card.dataset.publication || !categories.has(card.dataset.publication))) {
  throw new Error("文章缺少有效的出版形式分類");
}

function selectFilter(selected) {
  let visible = 0;
  for (const card of cards) {
    card.hidden = selected !== "all" && card.dataset.publication !== selected;
    if (!card.hidden) visible += 1;
  }
  for (const button of buttons) {
    button.setAttribute("aria-pressed", String(button.dataset.filter === selected));
  }
  status.textContent = visible ? `顯示 ${visible} 篇文章` : "此分類目前沒有文章。";
}

for (const button of buttons) {
  button.addEventListener("click", () => selectFilter(button.dataset.filter));
}
selectFilter("all");
filter.hidden = false;
