---
name: install-anti-slop
description: Install and configure the anti-slop Oxlint plugin in a local TypeScript or JavaScript repository. Use whenever a user asks to add anti-slop lint rules, copy the anti-slop plugin, configure opinionated Oxlint rules, or migrate an existing local anti-slop setup.
---

# Install anti-slop

Install the bundled Oxlint plugin into the current repository and integrate it with the repository's existing lint setup. Preserve unrelated work and adapt to the project's package manager and configuration style.

## Procedure

1. Inspect the repository before changing it:
   - Read its agent instructions.
   - Check `git status` and preserve unrelated changes.
   - Identify the package manager from `packageManager` and lockfiles.
   - Find Oxlint configuration (`oxlint.config.*`, `.oxlintrc*`, or a Vite+ config).
   - Check whether anti-slop files or rules already exist. Do not overwrite them without reviewing the diff.

2. Copy the bundled plugin from this skill. Run from the target repository:

   ```bash
   node <skill-directory>/scripts/install.mjs
   ```

   This creates `tools/oxlint/anti-slop/`. Pass another relative destination as the first argument when the repository has an established tooling layout. The script refuses to replace an existing destination; only use `--force` after backing up and reviewing existing files.

3. Install current compatible dependencies rather than trusting versions remembered by the agent:
   - Query `npm view oxlint version` and `npm view @oxlint/plugins version`.
   - Install the same current version of both packages with the repository's package manager.
   - `oxlint` is a development dependency. The copied source imports `@oxlint/plugins`, so install it as a development dependency for a local-only plugin.
   - Do not replace the package manager or rewrite unrelated dependency ranges.

4. Register the plugin and enable all rules. For `oxlint.config.ts` or `.oxlintrc.json`, add:

   ```ts
   jsPlugins: [
     { name: "anti-slop", specifier: "./tools/oxlint/anti-slop/index.ts" },
   ],
   ```

   For Vite+, add that same entry to `lint.jsPlugins`. Merge it with existing entries instead of replacing them.

   Also add Oxlint's built-in `"import"` plugin to `plugins` (`lint.plugins` for Vite+), merged with the existing list, so the ruleset's `import/no-cycle` runs. A `plugins` list replaces Oxlint's default plugins, so when the config has none yet, write `["typescript", "unicorn", "oxc", "import"]`, not `["import"]` alone.

   Enable these rules at `"error"`:

   ```json
   {
     "anti-slop/no-boolean-literal-argument": "error",
     "anti-slop/no-chained-type-assertions": "error",
     "anti-slop/no-complex-ternary": "error",
     "anti-slop/no-conditional-empty-object-spread": "error",
     "anti-slop/no-known-value-widening": "error",
     "anti-slop/no-mocking": "error",
     "anti-slop/no-fake-timers": "error",
     "anti-slop/no-forwarding-wrapper": "error",
     "anti-slop/no-object-parameters": "error",
     "anti-slop/no-reflect-apply": "error",
     "anti-slop/no-reflect-get": "error",
     "anti-slop/no-runtime-typeof": "error",
     "anti-slop/no-shape-in-symbol-names": "error",
     "anti-slop/no-unexplained-swallowed-error": "error",
     "anti-slop/no-unknown-parameters": "error",
     "anti-slop/no-unknown-returns": "error",
     "anti-slop/no-unknown-type-aliases": "error",
     "anti-slop/no-unsafe-dictionary-type": "error",
     "anti-slop/no-unsafe-map-type": "error",
     "anti-slop/no-unsafe-utility-type": "error",
     "anti-slop/no-widen-then-assert": "error",
     "anti-slop/require-safety-comment-for-type-assertion": "error",
     "import/no-cycle": "error"
   }
   ```

5. Run the repository's lint command and typecheck. If findings appear, report them and fix them only when the user asked for migration/cleanup. Do not suppress rules, weaken rule severity, add unsafe casts, or mechanically launder types to make lint pass.

   Apply the Kaia rule semantics while migrating:
   - Preserve exact object contracts and genuinely dynamic dictionary accumulators; do not widen fixed populated values to open dictionaries.
   - Decode explicitly `unknown` inputs with the project's schema library instead of branching on runtime `typeof`.
   - Rename locally controlled declarations containing `shape`; external member access such as `schema.shape` is allowed.
   - Keep an `unknown` parameter only for unavoidable raw ingress. Add a nearby, substantive `BOUNDARY:` comment naming the external source and decode it immediately.
   - Cut each import loop by deciding which module belongs at which layer and moving the shared piece down to a module both can import, or by importing a name from its owner instead of through a module that re-exports it. A dynamic `import()`, an inlined copy or a disable comment only hides the loop.
   - Remove avoidable assertions. For the rare assertion backed by a checked invariant, place a specific `SAFETY:` comment immediately before it.

6. Review the final diff and clearly report:
   - copied path,
   - dependency versions installed,
   - configuration changed,
   - checks run and any remaining findings.

## Migration guidance

When replacing an older local copy, compare its rules and diagnostics before overwriting. Keep project-specific rules in their own plugin; anti-slop is intentionally generic. Prefer inference, `as const`, `satisfies`, named owner contracts, schema decoding, typed dependency seams, and constructor-injected test doubles when resolving findings.
