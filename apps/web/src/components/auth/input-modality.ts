let keyboardLast = false;
let watching = false;

export function watchInputModality(doc: Document): void {
  if (watching) {
    return;
  }

  watching = true;
  doc.addEventListener(
    "keydown",
    () => {
      keyboardLast = true;
    },
    true,
  );
  doc.addEventListener(
    "pointerdown",
    () => {
      keyboardLast = false;
    },
    true,
  );
}

export function focusQuietly(input: HTMLInputElement): void {
  if (keyboardLast) {
    input.focus();
    return;
  }

  const wake = () => {
    delete input.dataset.quietFocus;
    input.removeEventListener("keydown", wake);
    input.removeEventListener("pointerdown", wake);
    input.removeEventListener("blur", wake);
  };

  input.dataset.quietFocus = "";
  input.addEventListener("keydown", wake);
  input.addEventListener("pointerdown", wake);
  input.addEventListener("blur", wake);
  input.focus();
}
