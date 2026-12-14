import { cycleFluids } from "./refrigeration-cycle.js";
import { calculateHumidAir } from "./humid-air.js";

const fluid = document.querySelector("#fluid");
for (const name of cycleFluids) {
  fluid.add(new Option(name === "Water" ? "水 (Water)" : name, name));
}

const navigationButtons = [...document.querySelectorAll(".input-nav button[aria-controls]")];
for (const button of navigationButtons) {
  button.addEventListener("click", () => {
    for (const item of navigationButtons) {
      const active = item === button;
      document.getElementById(item.getAttribute("aria-controls")).hidden = !active;
      if (active) item.setAttribute("aria-current", "true");
      else item.removeAttribute("aria-current");
    }
  });
}

const mode = document.querySelector("#inlet-mode");
const sections = ["pressure-temperature", "saturation-superheat"];
mode.addEventListener("change", () => {
  for (const id of sections) {
    const section = document.getElementById(id);
    const active = mode.value === id;
    section.hidden = !active;
    for (const input of section.querySelectorAll("input")) input.disabled = !active;
  }
});

const form = document.querySelector("#condenser-form");
const inputWorkspace = document.querySelector("#input-workspace");
const reportWorkspace = document.querySelector("#report-workspace");
const inputButton = document.querySelector("#show-input");
const reportButton = document.querySelector("#show-report");
const reportStatus = document.querySelector("#report-status");
const reportContent = document.querySelector("#report-content");
const validationMessage = document.querySelector("#validation-message");
const prepareButton = document.querySelector("#prepare-report");
const fields = [...form.querySelectorAll("input, select")];
const zeroAllowed = new Set(["air-temperature", "inlet-temperature", "inlet-saturation-temperature",
  "air-relative-humidity", "inlet-superheat"]);
let checked = false;
let revision = 0;
let cp;

for (const field of fields) field.required = true;

function showWorkspace(report) {
  inputWorkspace.hidden = report;
  reportWorkspace.hidden = !report;
  if (report) {
    reportButton.setAttribute("aria-current", "page");
    inputButton.removeAttribute("aria-current");
  } else {
    inputButton.setAttribute("aria-current", "page");
    reportButton.removeAttribute("aria-current");
  }
}
inputButton.addEventListener("click", () => showWorkspace(false));
reportButton.addEventListener("click", () => showWorkspace(true));

function validateFields() {
  let errors = 0;
  for (const field of fields) {
    const empty = !field.value.trim();
    const positive = field.type === "number" && !zeroAllowed.has(field.name);
    let invalid = !field.disabled && (empty || !field.checkValidity()
      || (positive && Number(field.value) <= 0));
    let reason = empty ? "請填寫此欄位。" : "請輸入符合限制的數值。";
    const other = (name) => form.elements.namedItem(name);
    if (!invalid && field.name === "tube-inner-diameter" && other("tube-outer-diameter").value
      && Number(field.value) >= Number(other("tube-outer-diameter").value)) {
      invalid = true;
      reason = "管內徑須小於管外徑。";
    }
    if (!invalid && field.name === "fin-thickness" && other("fin-pitch").value
      && Number(field.value) >= Number(other("fin-pitch").value)) {
      invalid = true;
      reason = "翅片厚度須小於翅片中心距。";
    }
    const errorId = `${field.name}-error`;
    let message = document.getElementById(errorId);
    if (invalid) {
      errors++;
      field.setAttribute("aria-invalid", "true");
      field.setAttribute("aria-errormessage", errorId);
      if (!message) {
        message = document.createElement("small");
        message.id = errorId;
        message.className = "field-error";
        field.closest("label").append(message);
      }
      message.textContent = reason;
    } else {
      field.removeAttribute("aria-invalid");
      field.removeAttribute("aria-errormessage");
      if (message) message.remove();
    }
  }
  for (const button of navigationButtons) {
    const panel = document.getElementById(button.getAttribute("aria-controls"));
    const count = panel.querySelectorAll('[aria-invalid="true"]').length;
    button.classList.toggle("has-errors", count > 0);
    if (count) button.setAttribute("aria-label", `${button.textContent.trim()}，${count} 項輸入需要修正`);
    else button.removeAttribute("aria-label");
  }
  validationMessage.textContent = errors ? `有 ${errors} 項輸入需要填寫或修正，請查看紅框。` : "";
  return errors === 0;
}

function invalidateReport() {
  revision++;
  reportContent.hidden = true;
  reportStatus.textContent = "輸入已變更，請重新檢查以產生摘要。";
  if (checked) validateFields();
}
form.addEventListener("input", invalidateReport);
form.addEventListener("change", invalidateReport);
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  checked = true;
  if (!validateFields()) {
    reportContent.hidden = true;
    reportStatus.textContent = "輸入需要修正，請返回輸入區。";
    return;
  }
  const submittedRevision = revision;
  prepareButton.disabled = true;
  validationMessage.textContent = "正在載入物性模組並計算入口狀態…";
  try {
    if (!cp) {
      const { default: initCoolProp } = await import("./coolprop/coolprop.js");
      cp = await initCoolProp();
    }
    if (revision !== submittedRevision) return;
    const num = (name) => Number(form.elements.namedItem(name).value);
    const property = (output, key1, value1, key2, value2) => {
      const value = cp.PropsSI(output, key1, value1, key2, value2, fluid.value);
      if (!Number.isFinite(value) || Math.abs(value) > 1e100) throw new RangeError(`無法取得冷媒 ${output} 物性。`);
      return value;
    };
    const saturationInput = mode.value === "saturation-superheat";
    const pressure = saturationInput
      ? property("P", "T", num("inlet-saturation-temperature") + 273.15, "Q", 1)
      : num("inlet-pressure") * 1000;
    const temperature = saturationInput
      ? num("inlet-saturation-temperature") + num("inlet-superheat") + 273.15
      : num("inlet-temperature") + 273.15;
    const enthalpy = saturationInput && num("inlet-superheat") === 0
      ? property("H", "P", pressure, "Q", 1)
      : property("H", "P", pressure, "T", temperature);
    const air = calculateHumidAir(cp, {
      pressure: num("air-pressure"), key1: "T", value1: num("air-temperature"),
      key2: "R", value2: num("air-relative-humidity"),
    });
    const count = num("rows") * num("tubes-per-row");
    const length = count * num("tube-length") / 1000;
    const area = Math.PI * num("tube-inner-diameter") / 1000 * length;
    if (![pressure, temperature, enthalpy, count, length, area].every(Number.isFinite)) {
      throw new RangeError("輸入超出可計算的數值範圍。");
    }
    const format = (value) => Number(value.toPrecision(6)).toString();
    const outputs = [
      ["冷媒入口壓力", `${format(pressure / 1000)} kPa（絕對壓力）`],
      ["冷媒入口溫度", `${format(temperature - 273.15)} °C`],
      ["冷媒入口比焓", `${format(enthalpy / 1000)} kJ/kg`],
      ["空氣入口比焓", `${format(air.values.H / 1000)} kJ/kg 乾空氣`],
      ["空氣入口比容", `${format(air.values.V)} m³/kg 乾空氣`],
      ["管總數", `${format(count)} 支`],
      ["直管總長度", `${format(length)} m`],
      ["管內面積", `${format(area)} m²`],
    ];
    const renderEntry = (label, text) => {
      const entry = document.createElement("div");
      const title = document.createElement("dt");
      const value = document.createElement("dd");
      title.textContent = label;
      value.textContent = text;
      entry.append(title, value);
      return entry;
    };
    const reportFields = navigationButtons.flatMap((button) =>
      [...document.getElementById(button.getAttribute("aria-controls")).querySelectorAll("input, select")]);
    const list = document.querySelector("#report-inputs");
    list.replaceChildren(...reportFields.filter((field) => !field.disabled).map((field) => renderEntry(
      field.closest("label").firstChild.textContent.trim(),
      field.tagName === "SELECT" ? field.selectedOptions[0].textContent : field.value,
    )));
    document.querySelector("#report-outputs").replaceChildren(...outputs.map(([label, value]) => renderEntry(label, value)));
    reportContent.hidden = false;
    reportStatus.textContent = "入口物性與基本幾何已計算；性能模型與驗證仍待完成。";
    validationMessage.textContent = "";
    showWorkspace(true);
  } catch (error) {
    if (revision === submittedRevision) {
      validationMessage.textContent = `基本資料計算失敗：${error instanceof Error ? error.message : String(error)}`;
    }
  } finally {
    prepareButton.disabled = false;
  }
});
