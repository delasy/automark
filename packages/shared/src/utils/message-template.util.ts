import {
  type TemplateVariable,
  templateVariables,
} from "../constants/template-variable.constant.js";

interface TemplateSlot {
  fallback: string | null;
  variable: TemplateVariable;
}

const BRACED = /\{([^{}]*)\}/g;
const MARKED = /[{[]+[^{}[\]]*[}\]]+/g;
const BRACE_OR_BRACKET = /[{}[\]]/;
const FALLBACK_MARK = "|";

const KNOWN_VARIABLES: ReadonlySet<string> = new Set(templateVariables);

function isTemplateVariable(name: string): name is TemplateVariable {
  return KNOWN_VARIABLES.has(name);
}

function slotOf(token: string): TemplateSlot | null {
  const [variable = "", ...fallbacks] = token.slice(1, -1).split(FALLBACK_MARK);

  if (!token.startsWith("{") || !token.endsWith("}") || !isTemplateVariable(variable)) {
    return null;
  }

  const [fallback = null] = fallbacks.map((words) => words.trim());
  return fallbacks.length > 1 || fallback === "" ? null : { fallback, variable };
}

export function templateToken(variable: TemplateVariable): string {
  return `{${variable}}`;
}

export function fillTemplate(
  text: string,
  valueOf: (variable: TemplateVariable, fallback: string | null) => string,
): string {
  return text.replace(BRACED, (token) => {
    const slot = slotOf(token);
    return slot === null ? token : valueOf(slot.variable, slot.fallback);
  });
}

export function templateVariablesIn(text: string): TemplateVariable[] {
  const used = new Set(text.match(BRACED)?.map((token) => slotOf(token)?.variable));
  return templateVariables.filter((variable) => used.has(variable));
}

export function templateProblem(text: string): string | null {
  const unknown = text.match(MARKED)?.find((token) => slotOf(token) === null);

  if (unknown !== undefined) {
    return unknown.includes(FALLBACK_MARK)
      ? `${unknown} can't be filled in. Write a variable from the list, one | and the words to use instead, such as {first_name|there}.`
      : `${unknown} is not a variable. Choose one from the list.`;
  }

  return BRACE_OR_BRACKET.test(text.replace(MARKED, ""))
    ? "Use { } and [ ] only for variables from the list."
    : null;
}
