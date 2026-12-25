type FieldValue = string | readonly string[];

function writtenText(value: FieldValue): string {
  return typeof value === "string"
    ? value.trim()
    : JSON.stringify(value.map((item) => item.trim()).filter((item) => item !== ""));
}

function isSameValue(left: FieldValue, right: FieldValue): boolean {
  return writtenText(left) === writtenText(right);
}

export function pickFields<Values extends Record<keyof Values, FieldValue>>(
  values: Values,
  isPicked: (name: Extract<keyof Values, string>) => boolean,
): Partial<Values> {
  const picked: Partial<Values> = {};

  for (const name in values) {
    if (isPicked(name)) {
      picked[name] = values[name];
    }
  }

  return picked;
}

export function changedFields<Values extends Record<keyof Values, FieldValue>>(
  saved: Values,
  typed: Values,
): Partial<Values> {
  return pickFields(typed, (name) => !isSameValue(saved[name], typed[name]));
}

export function refreshedFields<Values extends Record<keyof Values, FieldValue>>(
  shown: Values,
  typed: Values,
  saved: Values,
): Partial<Values> {
  return pickFields(
    saved,
    (name) => isSameValue(typed[name], shown[name]) && !isSameValue(shown[name], saved[name]),
  );
}
