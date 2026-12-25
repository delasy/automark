// @vitest-environment happy-dom
import { act, createElement, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ChipField } from "../../src/components/forms/ChipField";
import { ChoiceField } from "../../src/components/forms/ChoiceField";
import { ToggleField } from "../../src/components/forms/ToggleField";
import {
  afterTimers,
  buttonNamed,
  click,
  endPointer,
  inputNamed,
  mount,
  press,
  pressPointer,
  typeInto,
  unmountAll,
} from "../support/dom";

const PLACES = ["Cafe", "Bakery", "Bar"] as const;

interface FieldProps {
  start: readonly string[];
}

let text: string;
let values: readonly string[];

function Titles({ start }: Readonly<FieldProps>) {
  const [titles, setTitles] = useState<readonly string[]>(start);
  const [typed, setTyped] = useState("");
  text = typed;
  values = titles;

  return createElement(ChipField, {
    itemName: "job title",
    label: "Job titles",
    limits: { ITEM_MAX_LENGTH: 80, MAX_ITEMS: 3 },
    onChange: setTitles,
    onTextChange: setTyped,
    placeholder: "Add a job title",
    problem: null,
    text: typed,
    values: titles,
  });
}

function Places({ start }: Readonly<FieldProps>) {
  const [chosen, setChosen] = useState(PLACES.filter((place) => start.includes(place)));
  values = chosen;

  return createElement(ChoiceField<(typeof PLACES)[number]>, {
    addLabel: "Add place",
    allLabel: "All places",
    chosen,
    label: "Places",
    maxItems: 2,
    onChange: setChosen,
    options: PLACES,
    searchLabel: "Search places",
  });
}

function Switches({ start }: Readonly<FieldProps>) {
  const [chosen, setChosen] = useState(PLACES.filter((place) => start.includes(place)));
  values = chosen;

  return createElement(ToggleField<(typeof PLACES)[number]>, {
    allLabel: "All places",
    chosen,
    label: "Places",
    onChange: setChosen,
    options: PLACES,
  });
}

function statusText(): string | undefined {
  return document.querySelector('[role="status"]')?.textContent;
}

function activeOption(): string | undefined {
  const id = document.activeElement?.getAttribute("aria-activedescendant") ?? "";
  return document.getElementById(id)?.textContent;
}

afterEach(unmountAll);

describe("a field for typed values", () => {
  it("adds a value at a comma, on Enter and with its button, and says so", () => {
    mount(createElement(Titles, { start: [] }));
    const input = inputNamed("Add job title");

    typeInto(input, "Owner, Ch");
    expect(values).toEqual(["Owner"]);
    expect(text).toBe("Ch");
    expect(statusText()).toBe("Added Owner");

    press("Enter");
    expect(values).toEqual(["Owner", "Ch"]);
    expect(text).toBe("");

    typeInto(input, "Baker");
    click(buttonNamed("Add"));
    expect(values).toEqual(["Owner", "Ch", "Baker"]);
  });

  it("keeps what was typed when the field loses the focus", () => {
    mount(createElement(Titles, { start: ["Owner"] }));

    typeInto(inputNamed("Add job title"), "Chef");
    act(() => buttonNamed("Remove Owner").focus());

    expect(values).toEqual(["Owner", "Chef"]);
    expect(text).toBe("");
  });

  it("says when a value is already there", () => {
    mount(createElement(Titles, { start: ["Owner"] }));

    typeInto(inputNamed("Add job title"), "OWNER");
    press("Enter");

    expect(values).toEqual(["Owner"]);
    expect(statusText()).toBe('You already have "OWNER".');
  });

  it("closes at the limit, and opens again after a removal", () => {
    mount(createElement(Titles, { start: ["Owner", "Chef"] }));

    typeInto(inputNamed("Add job title"), "Baker,");
    expect(values).toEqual(["Owner", "Chef", "Baker"]);
    expect(document.querySelector("input")).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.body.textContent).toContain("3 is the most you can add.");

    click(buttonNamed("Remove Chef"));
    expect(values).toEqual(["Owner", "Baker"]);
    expect(inputNamed("Add job title").value).toBe("");
  });

  it("keeps in the field what is over the limit, until there is room again", () => {
    mount(createElement(Titles, { start: ["Owner"] }));
    const input = inputNamed("Add job title");

    typeInto(input, "Chef, Baker, Lawyer, Judge");
    expect(values).toEqual(["Owner", "Chef", "Baker"]);
    expect(input.value).toBe("Lawyer, Judge");
    expect(document.activeElement).toBe(input);
    expect(document.body.textContent).toContain("3 is the most you can add.");

    click(buttonNamed("Remove Chef"));
    act(() => input.focus());
    press("Enter");
    expect(values).toEqual(["Owner", "Baker", "Lawyer"]);
    expect(input.value).toBe("Judge");
  });

  it("keeps the focus next to a removed value", () => {
    mount(createElement(Titles, { start: ["Owner", "Chef"] }));

    click(buttonNamed("Remove Chef"));
    expect(document.activeElement).toBe(buttonNamed("Remove Owner"));

    click(buttonNamed("Remove Owner"));
    expect(document.activeElement).toBe(inputNamed("Add job title"));
  });
});

describe("a typed value while a button is being pressed", () => {
  function pressWhileTyping(start: readonly string[], button?: number): HTMLButtonElement {
    mount(createElement(Titles, { start }));
    typeInto(inputNamed("Add job title"), "Chef");
    const target = buttonNamed("Remove Owner");
    pressPointer(target, button);

    return target;
  }

  it("is added after the click, so that nothing moves away under the pointer", async () => {
    const target = pressWhileTyping(["Owner", "Baker"]);
    expect(values).toEqual(["Owner", "Baker"]);
    expect(text).toBe("Chef");

    endPointer(target, "mouseup");
    expect(values).toEqual(["Owner", "Baker"]);
    click(target);
    expect(text).toBe("Chef");
    await afterTimers();

    expect(values).toEqual(["Baker", "Chef"]);
    expect(text).toBe("");
  });

  it("stays typed when the click brings the focus back to the field", async () => {
    const target = pressWhileTyping(["Owner"]);

    endPointer(target, "mouseup");
    click(target);
    await afterTimers();

    expect(values).toEqual([]);
    expect(inputNamed("Add job title").value).toBe("Chef");
  });

  it("is added once when the button itself adds it", async () => {
    mount(createElement(Titles, { start: ["Owner"] }));
    typeInto(inputNamed("Add job title"), "Chef");
    const target = buttonNamed("Add");

    pressPointer(target);
    endPointer(target, "mouseup");
    click(target);
    await afterTimers();

    expect(values).toEqual(["Owner", "Chef"]);
    expect(statusText()).toBe("Added Chef");
    expect(document.activeElement).toBe(inputNamed("Add job title"));
  });

  it.each(["mouseup", "pointercancel"] as const)(
    "is added when the press ends elsewhere with %s",
    async (type) => {
      pressWhileTyping(["Owner"]);

      endPointer(document.body, type);
      await afterTimers();

      expect(values).toEqual(["Owner", "Chef"]);
      expect(text).toBe("");
    },
  );

  it("stays typed while the press never ends, and is added with the next one", async () => {
    const target = pressWhileTyping(["Owner"]);
    await afterTimers();
    expect(text).toBe("Chef");

    pressPointer(target);
    endPointer(target, "mouseup");
    await afterTimers();

    expect(values).toEqual(["Owner", "Chef"]);
  });

  it("is added at once by a button that clicks nothing", () => {
    pressWhileTyping(["Owner"], 2);

    expect(values).toEqual(["Owner", "Chef"]);
  });
});

describe("a field for choices from a list", () => {
  it("is searched and chosen from with the keyboard, and gives the focus back", () => {
    mount(createElement(Places, { start: [] }));

    click(buttonNamed("Add place"));
    expect(document.activeElement).toBe(inputNamed("Search places"));
    expect(activeOption()).toBe("Cafe");

    typeInto(inputNamed("Search places"), "ba");
    expect(activeOption()).toBe("Bakery");
    press("ArrowDown");
    expect(activeOption()).toBe("Bar");
    press("ArrowDown");
    expect(activeOption()).toBe("Bar");
    press("Enter");

    expect(values).toEqual(["Bar"]);
    expect(statusText()).toBe("Added Bar");
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    expect(document.activeElement).toBe(buttonNamed("Add place"));
  });

  it.each(["Escape", "Tab"])("closes on %s without a choice, and gives the focus back", (key) => {
    mount(createElement(Places, { start: [] }));
    click(buttonNamed("Add place"));

    press(key);

    expect(values).toEqual([]);
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    expect(document.activeElement).toBe(buttonNamed("Add place"));
  });

  it("offers only what is not chosen yet, and nothing more at the limit", () => {
    mount(createElement(Places, { start: ["Bakery"] }));

    click(buttonNamed("Add place"));
    const offered = [...document.querySelectorAll('[role="option"]')].map(
      (option) => option.textContent,
    );
    expect(offered).toEqual(["Cafe", "Bar"]);
    press("Enter");
    expect(values).toEqual(["Cafe", "Bakery"]);

    click(buttonNamed("Add place"));
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    expect(document.body.textContent).toContain("2 is the most you can add.");
  });

  it("goes back to all, one by one or at once", () => {
    mount(createElement(Places, { start: ["Cafe", "Bar"] }));

    click(buttonNamed("Remove Bar"));
    click(buttonNamed("Remove Cafe"));
    expect(values).toEqual([]);
    expect(document.activeElement).toBe(buttonNamed("All places"));
    expect(buttonNamed("All places").getAttribute("aria-pressed")).toBe("true");

    click(buttonNamed("Add place"));
    press("Enter");
    expect(buttonNamed("All places").getAttribute("aria-pressed")).toBe("false");
    click(buttonNamed("All places"));
    expect(values).toEqual([]);
  });
});

describe("a field for a few choices", () => {
  it("shows which ones are on, and All when none or every one is", () => {
    mount(createElement(Switches, { start: [] }));
    const pressed = () =>
      [...document.querySelectorAll('[aria-pressed="true"]')].map((button) => button.textContent);

    expect(pressed()).toEqual(["All places"]);
    click(buttonNamed("Cafe"));
    click(buttonNamed("Bar"));
    expect(pressed()).toEqual(["Cafe", "Bar"]);
    click(buttonNamed("Bakery"));
    expect(pressed()).toEqual(["All places"]);
    expect(values).toEqual([]);
  });
});
