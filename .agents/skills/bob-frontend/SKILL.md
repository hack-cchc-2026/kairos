---
name: bob-frontend
description: Build or review Next.js pages, shared React components, accessibility, and product copy for the KAI and Bob workspace.
---

# Workspace UI

Read [DESIGN.md](../../../DESIGN.md) and the installed Next.js guide for the feature. KAI and Bob share navigation, layout and styling. The server selects the agent by role.

- Default to Server Components. Keep the client boundary close to interactive controls. Derive values during render and handle user actions in event handlers. Isolate effects and timers for browser or SDK synchronization in hooks with cleanup.
- Check the [component map](../../../DESIGN.md) and [shared primitives](../../../src/components/ui/) before adding UI. Compose screens in the route folder. Add missing shadcn primitives using the [radix-nova preset](../../../components.json). Use semantic [theme tokens](../../../src/app/globals.css) and existing variants. Keep literal colors and profile-specific styles out of primitives.
- Use Chilean Spanish with tuteo for instructions and infinitives for actions. Match the [domain glossary](../../../GLOSSARY.md). Place actionable errors next to the failed task.
- Preserve keyboard composition, focus return, stream status announcements and unsaved draft edits. Keep tool arguments and private instructions out of activity labels.

Check WCAG 2.1 AA, keyboard navigation and mobile touch targets of at least 44 px. Exercise the affected flow in light and dark themes at 390 px and 1440 px. Check long filenames, scrolling and composer access. Follow [bob-testing](../bob-testing/SKILL.md) for browser tests. Update the design guide when a pattern changes.
