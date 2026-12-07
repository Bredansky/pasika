# Next Codebase Guide

This guide covers how to organize code in the repository's `src/` tree — placement, extraction, and module conventions — so structure stays consistent across contributors and reviewers.

## How To Organize a Component

Use this no matter whether you are adding a new component or extracting from existing code; the steps below apply in any case.

1. Read the Component Terms in the [Glossary Reference](references/glossary-reference.md#component-terms) so you classify each component with the terms the steps below use.
2. Read the [Application Architecture Reference](references/application-architecture-reference.md) to identify where the item belongs in `src/`.
3. Follow the [Application Structure Rule](rules/application-structure-rule.md) so the folder that holds the item is one the structure allows.
4. Pick the component's placement per the [Component Placement Rule](rules/component-placement-rule.md).
5. Classify the component as smart or dumb per the [Smart vs Dumb Component Rule](rules/smart-vs-dumb-component-rule.md).
6. Keep each component file to exactly one React component per the [No Mixed Concerns Rule](rules/no-mixed-concerns-rule.md).
7. Extract interactive elements per the [Interactive Component Rule](rules/interactive-component-rule.md).
8. Place `"use client"` at server-to-client module boundaries per the [Client Boundary Rule](rules/client-boundary-rule.md).
9. Extract sole-state-owner blocks per the [Sole State Owner Rule](rules/sole-state-owner-rule.md).
10. Extract repeated structures per the [Repeated Structure Rule](rules/repeated-structure-rule.md).
11. Extract a group of elements when one clear component name describes it per the [Nameable Visual Concept Rule](rules/nameable-visual-concept-rule.md).
12. For every component extracted in steps 7, 9, 10, and 11, repeat steps 4 to 6.
13. Repeat steps 7, 9, 10, and 11 for an extracted component only when one of those extraction conditions applies to its JSX; stop when no new component is required.
14. Nest a component when it gains exclusive children per the [Folder Nesting Rule](rules/folder-nesting-rule.md).
15. Keep the component's JSX clean per the [JSX Hygiene Rule](rules/jsx-hygiene-rule.md).
16. Follow the [Exports and Imports Rule](rules/exports-and-imports-rule.md) so every component module has predictable exports and import paths.
17. Follow the [React Render Purity Rule](rules/react-render-purity-rule.md) so components avoid imperative DOM mutations during render.
18. Follow the [Accessible Interaction Rule](rules/accessible-interaction-rule.md) so clickable surfaces remain keyboard-accessible.
19. Follow the [External Store Subscription Rule](rules/external-store-subscription-rule.md) so external-store listeners use stable subscription callbacks.

## How To Organize a Type or Schema

Use this when adding or moving a type or schema.

1. Read the [Shared Terms](references/glossary-reference.md#shared-terms) so you can place the type or schema in its support folder at the CCF of its consumers.
2. Read the [Application Architecture Reference](references/application-architecture-reference.md) to identify where the item belongs in `src/`.
3. Follow the [Application Structure Rule](rules/application-structure-rule.md) so the folder that holds the item is one the structure allows.
4. Follow the [Types and Schemas Rule](rules/types-and-schemas-rule.md) so the type or schema is extracted only once a consumer needs it independently.
5. Follow the [Redundant Aliases Rule](rules/redundant-aliases-rule.md) so an extracted type keeps one canonical name instead of introducing a redundant alias.
6. Follow the [Exports and Imports Rule](rules/exports-and-imports-rule.md) so the type or schema module has predictable exports and import paths.

## How To Organize a Constant

Use this when adding or moving a constant.

1. Read the Shared Terms in the [Glossary Reference](references/glossary-reference.md#shared-terms) so you can place the constant in its support folder at the CCF of its consumers.
2. Read the [Application Architecture Reference](references/application-architecture-reference.md) to identify where the item belongs in `src/`.
3. Follow the [Application Structure Rule](rules/application-structure-rule.md) so the folder that holds the item is one the structure allows.
4. Follow the [Constants Rule](rules/constants-rule.md) so constants are extracted only once a second file imports them.
5. Follow the [Exports and Imports Rule](rules/exports-and-imports-rule.md) so the constant module exposes only consumed exports through predictable import paths.

## How To Check Support Ownership

Use this before keeping or extracting any utility, constant, schema, type, or hook.

1. Read the [Shared Terms](references/glossary-reference.md#shared-terms) to identify the feature that owns a support value.
2. Follow the [Support Ownership Rule](rules/support-ownership-rule.md) to remove unused exports and orphaned support modules even inside feature folders.
3. Trace the real consumers through support modules to their owning feature or application entrypoint before deciding whether the support belongs at the root.

## How To Organize a Utility

Use this when adding, extracting, or moving a pure function.

1. Read the Shared Terms in the [Glossary Reference](references/glossary-reference.md#shared-terms) so you can place the function in its support folder at the CCF of its consumers.
2. Read the [Application Architecture Reference](references/application-architecture-reference.md) to identify where the item belongs in `src/`.
3. Follow the [Application Structure Rule](rules/application-structure-rule.md) so the folder that holds the item is one the structure allows.
4. Follow the [Utilities Rule](rules/utilities-rule.md) so the pure function gets its own file in its consumers' `utils/` support folder.
5. Follow the [Exports and Imports Rule](rules/exports-and-imports-rule.md) so the utility module has predictable exports and import paths.

## How To Organize Configuration

Use this when adding or moving an application configuration module.

1. Read the Shared Terms in the [Glossary Reference](references/glossary-reference.md#shared-terms) so you can tell a configuration module from a support folder before the steps below place either.
2. Read the [Application Architecture Reference](references/application-architecture-reference.md) to identify where the item belongs in `src/`.
3. Follow the [Application Structure Rule](rules/application-structure-rule.md) so the folder that holds the item is one the structure allows.
4. Follow the [Configuration Rule](rules/configuration-rule.md) so the module and the files that only support it stay together in `src/config/`.
5. Follow the [Exports and Imports Rule](rules/exports-and-imports-rule.md) so the configuration module has predictable exports and import paths.

## How To Organize a Custom Hook

Use this when extracting or moving a custom hook.

1. Read the Component Terms in the [Glossary Reference](references/glossary-reference.md#component-terms) so you can count the hook's imperative categories and read its extraction score before extracting it.
2. Read the [Application Architecture Reference](references/application-architecture-reference.md) to identify where the item belongs in `src/`.
3. Follow the [Application Structure Rule](rules/application-structure-rule.md) so the folder that holds the item is one the structure allows.
4. Follow the [Hook Extraction Rule](rules/hook-extraction-rule.md) so the hook is extracted only once two consumers use it or its extraction score reaches two.
5. Follow the [Exports and Imports Rule](rules/exports-and-imports-rule.md) so the hook module has predictable exports and import paths.

## How To Organize an API Route Handler

Use this when adding or changing a Next.js route handler.

1. Read the Route Terms in the [Glossary Reference](references/glossary-reference.md#route-terms) so the wrapper, the error type, and the delegated module the steps below name are the ones the rule defines.
2. Read the [Application Architecture Reference](references/application-architecture-reference.md) to identify where the item belongs in `src/`.
3. Follow the [Application Structure Rule](rules/application-structure-rule.md) so the folder that holds the item is one the structure allows.
4. Follow the [Route Handler Rule](rules/route-handler-rule.md) so the handler is written in `route.ts` under `withResponse` — one awaited call per step — and each delegated module throws an `HttpError` for its own failures instead of returning one.
5. For each delegated module, follow the [Utilities Rule](rules/utilities-rule.md) so it lands in a folder its real consumers justify, not `src/app/`.
6. Follow the [Exports and Imports Rule](rules/exports-and-imports-rule.md) so the route module has predictable exports and import paths.

## How To Keep Source Comments Consistent

Use this workflow when editing JavaScript, TypeScript, or CSS and checking which annotations should remain.

1. Follow the [Comments Rule](rules/comments-rule.md) to remove ordinary comments while retaining required CSS annotations and executable hashbangs.

## How To Organize a Locale String

Use this when adding or moving user-facing text.

1. Read the Shared Terms in the [Glossary Reference](references/glossary-reference.md#shared-terms) so you can tell whether the string belongs to one feature folder or to more than one.
2. Read the [Application Architecture Reference](references/application-architecture-reference.md) to identify where the item belongs in `src/`.
3. Follow the [Locales Rule](rules/locales-rule.md) to put the string in the right dictionary under `src/locales/` and expose it through `index.ts`.
4. Follow the [Exports and Imports Rule](rules/exports-and-imports-rule.md) so the locale module has predictable exports and import paths.
