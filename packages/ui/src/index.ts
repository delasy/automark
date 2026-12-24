export { cn, touchTarget } from "./utils.js";

export { prefersReducedMotion } from "./motion.js";

export { Button } from "./components/Button.js";
export type { ButtonProps, ButtonStatus } from "./components/Button.js";

export { ButtonIcon } from "./components/ButtonIcon.js";
export type { ButtonIconProps } from "./components/ButtonIcon.js";

export { GoogleLogo } from "./components/GoogleLogo.js";
export { Logo } from "./components/Logo.js";
export type { LogoProps } from "./components/Logo.js";
export { Peaks } from "./components/Peaks.js";
export type { PeaksProps, PeaksVariant } from "./components/Peaks.js";
export { SidebarIcon } from "./components/SidebarIcon.js";
export type { SidebarIconProps } from "./components/SidebarIcon.js";
export { Wordmark } from "./components/Wordmark.js";
export type { WordmarkProps } from "./components/Wordmark.js";

export {
  Description,
  ErrorMessage,
  Field,
  FieldGroup,
  Fieldset,
  Label,
  Legend,
} from "./components/Field.js";

export { Input, InputGroup } from "./components/Input.js";
export type { InputGroupProps, InputProps } from "./components/Input.js";

export { PlainInput } from "./components/PlainInput.js";
export type { PlainInputProps } from "./components/PlainInput.js";

export { Textarea } from "./components/Textarea.js";
export type { TextareaProps } from "./components/Textarea.js";

export {
  Select,
  SelectIcon,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectPopup,
  SelectPortal,
  SelectPositioner,
  SelectRoot,
  SelectTrigger,
  SelectValue,
} from "./components/Select.js";
export type { SelectOption, SelectProps } from "./components/Select.js";

export { Heading, Subheading } from "./components/Heading.js";
export type { HeadingProps } from "./components/Heading.js";

export { MonoLabel } from "./components/MonoLabel.js";
export type { MonoLabelElement, MonoLabelProps } from "./components/MonoLabel.js";

export { Code, Strong, Text, TextLink } from "./components/Text.js";
export type { TextElement, TextLinkProps, TextProps } from "./components/Text.js";

export { Link } from "./components/Link.js";
export type { LinkProps } from "./components/Link.js";

export { CloseButton, Modal } from "./components/Modal.js";

export { UiScopeProvider, useUiScope } from "./components/UiScope.js";
export type { UiScope } from "./components/UiScope.js";

export { ActionHint } from "./components/ActionHint.js";

export { LabeledField } from "./components/LabeledField.js";

export { Presence, usePresence } from "./components/Presence.js";

export { Chip } from "./components/Chip.js";
export type { ChipProps } from "./components/Chip.js";

export { MenuItem, MenuPanel } from "./components/Menu.js";
export type { MenuItemProps, MenuPanelProps, MenuPanelSide } from "./components/Menu.js";

export { SegmentedControl } from "./components/SegmentedControl.js";
export type {
  SegmentedControlOption,
  SegmentedControlProps,
} from "./components/SegmentedControl.js";

export { Switch } from "./components/Switch.js";
export type { SwitchProps } from "./components/Switch.js";

export { Checkbox } from "./components/Checkbox.js";
export type { CheckboxProps } from "./components/Checkbox.js";

export { Tabs, TabsList, TabsPanel, TabsTab } from "./components/Tabs.js";
export type { TabsProps } from "./components/Tabs.js";

export { useDismissable } from "./hooks/useDismissable.js";

export { useSlidingIndicator } from "./hooks/useSlidingIndicator.js";

export { focusEdge, trapTab } from "./focus-trap.js";

export { isTopmostOverlay, lockBodyScroll, registerOverlay } from "./overlay-stack.js";
