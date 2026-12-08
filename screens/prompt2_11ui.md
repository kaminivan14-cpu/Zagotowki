# Senior Frontend Engineer & Lead UI/UX Designer — UI/UX Improvement Task

You are acting as a **Senior Frontend Engineer and Lead UI/UX Designer**. Your task is to thoroughly review, refine, and improve the UI/UX of the existing application, focusing on the screenshots provided in the `uifixes` directory.

Screenshots are located at:

`/Users/nazarii/Desktop/Zagotowki/uifixes/`

There are 13 screenshots (`1.png` through `13.png`), each highlighting specific UI/UX problems that need to be addressed.

## General Requirements

- Carefully inspect all 13 screenshots before making changes.
- Analyze the existing frontend architecture, components, styles, design system, and interactions before implementing fixes.
- Treat this as a comprehensive UI/UX refinement task, not a collection of isolated CSS patches.
- Follow the application's existing design language, styling conventions, component architecture, spacing system, typography, color palette, borders, shadows, and interaction patterns.
- Maintain consistency across all modules, pages, dialogs, panels, dropdowns, buttons, forms, and interactive elements.
- Reuse existing components whenever possible. If a reusable component needs improvement, fix it at the component level rather than introducing inconsistent one-off solutions.
- Avoid unnecessary redesigns or changes to the application's existing functionality.
- Do not break any existing business logic, API integrations, state management, permissions, or workflows.
- Ensure the UI is responsive and behaves correctly on desktop, tablet, and mobile.
- Pay particular attention to alignment, spacing, overflow, sizing, visual hierarchy, usability, and consistency.
- Implement the fixes directly in the codebase. Do not just provide suggestions or a visual mockup.

---

## UI/UX Fixes — Based on the Screenshots

### 1. Header Cleanup and Alignment — Screenshot 1

- Remove duplicated "Admin Panel" and "Settings" elements from the header.
- Ensure these elements are displayed only once and in the appropriate location.
- Reorganize and align the remaining header elements cleanly.
- Improve spacing, vertical alignment, and visual balance.
- Ensure the header follows the existing design system and behaves consistently across screen sizes.

### 2. Task Type Selection and Action Buttons — Screenshot 2

- Improve the visual state of the task type selector:
  - Regular Task
  - Recurring Task
  - Process
- The currently selected option must be clearly highlighted and visually distinguishable from unselected options.
- Use a consistent active state aligned with the existing design system (background, border, text color, or other established selection patterns).
- Ensure selection states are accessible and visually intuitive.
- Position the **Cancel** button next to the **Create** button.
- Add an appropriate and consistent gap between the two buttons.
- Improve the button grouping, alignment, and responsive behavior.

### 3. Improve the UI/UX of the Block — Screenshot 3

- Redesign and refine the highlighted block to make it cleaner, more intuitive, and visually consistent with the rest of the application.
- Improve its visual hierarchy, spacing, alignment, typography, and interaction states.
- Avoid unnecessary visual clutter.
- Ensure the block feels like a native part of the existing interface.

### 4. Prevent Screen Expansion in the Search/Dropdown Element — Screenshot 4

- Fix the component so that it does not expand or stretch the screen when its content is long.
- Its dimensions should remain visually consistent with the search field.
- Constrain the component's width to the appropriate available space.
- Long titles or labels should be truncated using ellipsis (`...`) instead of expanding the component.
- Use proper overflow handling (`min-width`, `max-width`, `overflow`, `text-overflow`, etc.) where appropriate.
- Clicking outside the component should close it.
- Ensure the behavior is intuitive and consistent with other dropdowns or popovers in the application.

### 5. Subtask Creation Overflow — Screenshot 5

- Fix the layout when adding subtasks.
- The component must not expand beyond its parent container or viewport.
- Prevent horizontal overflow, layout shifting, and unwanted screen stretching.
- Ensure nested subtasks and their input controls remain properly aligned and contained.
- Make the layout responsive and stable.

### 6. Task Details Panel Improvements — Screenshot 6

Improve the UI/UX of the task details panel and its sections.

- Replace the current inconvenient three-dot menu interaction for primary task actions where appropriate.
- Place **Start Task** and **Mark as Completed** actions in a clear, accessible horizontal row.
- Position these actions consistently toward the right side of the panel, maintaining a balanced layout.
- Remove the redundant **Close** button if a close icon (X) is already present.
- Keep a single, intuitive close interaction.
- Reduce excessive bottom padding and unnecessary whitespace in:
  - Description
  - Subtasks
  - Other content sections within the panel
- Ensure section spacing is compact but still comfortable and readable.
- Maintain clear visual separation between sections without excessive empty space.
- Ensure the panel works well on different viewport sizes.

### 7. Action Buttons and Horizontal Scroll Indicators — Screenshot 7

- Improve the UI/UX of the **Edit**, **Duplicate**, and **Archive** actions.
- The current layout and interaction are inconvenient and visually inconsistent.
- Reorganize these actions into a cleaner, more intuitive, and visually balanced layout.
- Ensure action buttons are easy to discover, accessible, and properly aligned.
- Use appropriate button styles, icon placement, spacing, and interaction states.
- Avoid overcrowded layouts and awkward dropdown positioning.
- Across all large project components that contain horizontal scrolling, ensure the horizontal scrollbar is visibly identifiable.
- Use a subtle, consistently styled gray scrollbar where appropriate so users can clearly understand that the content can be horizontally scrolled.
- Do not hide horizontal scrollbars in components where discoverability is important.
- Ensure scrollbar styling is consistent across the application and browsers where possible.

### 8. Layout Alignment and Responsiveness — Screenshot 8

- Fix the alignment and layout issues in the highlighted area.
- Ensure all elements, including arrows, icons, controls, and text, are properly aligned.
- Improve spacing and sizing consistency.
- Ensure elements do not appear awkward, distorted, or uneven at different viewport sizes.
- Implement responsive behavior where necessary.
- Fix layout issues caused by flexbox, grid, fixed widths, or incorrect positioning.

### 9. Action Buttons and Responsive Layout — Screenshot 9

- Improve the layout and UI/UX of the **Edit**, **Send Invitation**, and other actions.
- Ensure buttons and controls are aligned and properly spaced.
- Make the layout responsive and prevent elements from appearing misaligned or awkward.
- Improve button grouping, visual hierarchy, and interaction states.
- Ensure the interface remains clean and usable at narrower viewport widths.
- Avoid overlapping, wrapping issues, or unnecessary horizontal overflow.

### 10. UI/UX Refinement — Screenshot 10

- Review the highlighted component and improve its overall UI/UX.
- Identify and fix visual inconsistencies, poor alignment, unnecessary spacing, awkward interactions, and layout issues.
- Apply the existing design system consistently.
- Ensure the component is intuitive, responsive, and visually polished.
- Avoid introducing unnecessary complexity or visual elements.

### 11. Remove Unnecessary Scrolling — Screenshot 11

- Fix the component so that unnecessary scrolling is eliminated.
- Make the content fit within the intended viewport or container wherever reasonably possible.
- Do not introduce fixed dimensions that break responsiveness.
- Truncate long titles or labels with ellipsis (`...`) when necessary.
- Ensure the component remains compact, clean, and easy to use.
- Preserve the essential content and functionality.
- Prevent unnecessary scrollbars, especially when the content can be accommodated through better layout, spacing, and text handling.

### 12. UI/UX Refinement — Screenshot 12

- Review and improve the highlighted component.
- Fix alignment, spacing, visual hierarchy, sizing, and usability issues.
- Improve responsiveness and consistency with the application's existing design system.
- Ensure controls and interactions are intuitive.
- Avoid unnecessary visual clutter.

### 13. UI/UX Refinement — Screenshot 13

- Review and improve the highlighted component.
- Fix alignment, spacing, visual hierarchy, sizing, and usability issues.
- Improve responsiveness and consistency with the application's existing design system.
- Ensure controls and interactions are intuitive.
- Avoid unnecessary visual clutter.

---

## Additional Requirements

### 14. Localization and Translation Audit

Perform a comprehensive localization audit of the application, particularly the affected areas.

- Verify that all visible UI text is properly localized.
- Ensure the application supports both currently implemented languages consistently.
- Identify any untranslated text, hardcoded strings, inconsistent terminology, or missing translation keys.
- Verify that buttons, tooltips, menus, dropdowns, modal dialogs, placeholders, validation messages, status labels, task types, and other UI elements are translated.
- Add missing translation keys to both language files.
- Ensure language switching works correctly and updates all relevant UI elements.
- Do not hardcode text in either language directly into components when the application's localization system should be used.
- Keep translations natural, consistent, and contextually appropriate.

### 15. Loading State — Work Module

- Improve the loading state when entering the Work module.
- The loading indicator should be positioned centrally within the page or the main content area, both vertically and horizontally, as appropriate.
- Replace the current awkward loading indicator positioned in the top-left corner.
- Use the existing loading component or design system if available.
- Ensure the loading state is visually polished, consistent, and responsive.
- Avoid layout shifts while loading.
- Ensure the loading indicator is appropriately positioned relative to the page layout and sidebar, if present.

---

## Implementation Guidelines

### Design Consistency

Before implementing changes, identify the application's existing:

- Design tokens
- Colors
- Typography
- Spacing conventions
- Border radii
- Shadows
- Button styles
- Icon system
- Component patterns
- Responsive breakpoints
- Loading states
- Dropdown, popover, and modal patterns

All new or modified UI must align with these conventions.

### Technical Quality

- Prefer reusable components over duplicated code.
- Avoid unnecessary CSS overrides, hacks, or brittle selectors.
- Avoid using arbitrary fixed widths and heights when responsive alternatives are more appropriate.
- Use proper flexbox and grid constraints, including `min-width: 0`, `max-width`, and overflow handling where needed.
- Prevent unintended horizontal page overflow.
- Implement click-outside behavior correctly and safely.
- Ensure buttons, menus, and interactive elements remain keyboard accessible.
- Preserve appropriate focus states and accessibility.
- Ensure icons and action buttons have appropriate accessible labels.
- Avoid introducing new dependencies unless absolutely necessary.
- Maintain clean, readable, maintainable code.

### Verification

After implementing the fixes:

1. Review all 13 screenshots again and verify that each issue has been addressed.
2. Test all affected components at different viewport sizes.
3. Verify desktop and mobile behavior where applicable.
4. Test dropdowns, popovers, buttons, task creation, subtasks, task actions, invitations, editing, duplication, archiving, and closing interactions.
5. Verify horizontal scrolling and scrollbar visibility in relevant components.
6. Verify both languages and language switching.
7. Verify the Work module loading state.
8. Check for layout shifts, unintended overflow, and broken alignments.
9. Run the project's available linting, type-checking, and tests.
10. Fix any regressions introduced by the changes.

## Expected Outcome

The final result should feel like a cohesive, professionally designed application rather than a collection of patched components.

The UI should be:

- Clean and modern.
- Consistent with the existing design system.
- Responsive across screen sizes.
- Properly aligned.
- Compact without feeling cramped.
- Intuitive and easy to navigate.
- Free from unnecessary whitespace and overflow.
- Consistent in its interactions.
- Fully localized in both supported languages.

**Work directly in the codebase and implement all the improvements. Prioritize reusable, maintainable solutions and preserve the application's existing functionality. Do not stop at analysis or recommendations — complete the implementation and verify the results.**

At the end, provide a concise summary of the changes made, any files or components modified, verification performed, and any remaining issues.
