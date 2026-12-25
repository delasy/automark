# UI craft

Craft rules for product UI: the implementer builds to them, the reviewer checks them.

## Brand

- The look lives in code: semantic color, type, radius and shadow tokens in `apps/web/src/app/globals.css` (`@theme`) and the shared components in `packages/ui/src/components/`. Use them; never invent a color, font, radius or shadow, and never redraw a shared control. The product is light only: write no dark overrides.
- Blue (`accent`) marks actions, focus and selection; links and icons on white use `accent`, text on light blue uses `accent-ink`. Green (`success`) marks done, live and verified, never an action.
- Content sits in white panels with a hairline and a soft shadow, on the pale sky that `body` draws; a page frame never paints its own background over it. Text straight on the sky is `fg` or `fg-soft`, never `fg-muted`.
- One font, Geist, at 400, 500 and 600. Labels, chips and titles are in sentence case, never capitals or a mono font.
- The landing page (`/`) follows its own approved design. There, and on no other page, these differ from the rules above: Geist 300 for headlines and big numbers, its own `landing-*` tokens (`apps/web/src/app/landing.css`) for color, radius, shadow and type, section backgrounds, glass panels, and a dark closing section and footer.
- Never invent a logo, and never type the product's name as one: it is `Wordmark` or `Logo` in `@huglead/ui`. Another product's is its real logo or a plain wordmark.

## Restraint

- One focal object per screen, named in the spec's `Screens` block: the heaviest marks and the room go to it.
- Hold the screen's real strings to the block's word budget.
- Simplify before polishing: the fewest surfaces and strings that explain the screen, then borders and badges only where earned.
- Compose objects, not an inventory of cards: hierarchy from proportion, space and surface, not more boxes.
- Say it once. One number per surface is big; the rest are lines. In a popover, card or tile, a row is one line.
- Dots, halos, badges and focus rings sit fully inside the content edge.

## Type

- Fit the text before fixing the box: a control's border-box holds content, padding and border.
- Give every text slot clearance on every side, and center single-line labels on their letters.
- Keep only the text a user needs to recognize the screen and act.
- Sentence case; hierarchy from spacing and one weight step.

## Spacing

- Carry the inset round the bottom; a floating surface pads evenly all round, measured to its controls' edges.
- A title and its subtitle read as one item; a title sits closer to its metadata than to the next record.
- Content clears the bar above it by at least the content's side inset.
- Align the reading edge, then the visible ink; a small icon aligns with its title's first line.
- A popup under a field lines its sides up with the field's.
- A control hugs its content; never `flex: 1` with its contents at one end.
- Fix overflow by fitting the content, not by widening the container.
- Rows share one grid, and optional content keeps its track empty.
- No near-tangents: edges line up exactly or part by at least 8px.
- Words keep their container's inset; text never touches a neighboring box (a fixed `gap`, never leftover `space-between`); a one-line row is its words plus the row's padding.

## Icons and density

- Real imagery or a heroicon, never an invented illustration; emoji are content, never icons.
- An icon button or chip in a flex row never shrinks; even glyphs sit in even boxes.
- Density follows the task: empty space can be hierarchy, and content grows before anatomy is added.
- At narrow widths keep the primary action and readable type; drop desktop anatomy rather than squeeze it.

## Review

- Put the screen beside the nearest existing screen of its kind; if it is sparser, flatter or smaller, say why.
- Real words and values sit where the eye lands; skeletons never outlive the load. Label and value are both real, or the row goes.
- Every UI finding cites a screenshot or a diff line; a predicted failure is not a finding.
