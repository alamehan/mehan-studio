---
trigger: model_decision
description: Enforce deterministic renderAt(t) purity and semantic ctx.material(role) slots inside beats/*.ts, props/*.ts, and custom-library/**.
---

# sandbox-ast-guard

- Every custom module must remain a pure function of `(t, ctx)` with zero `Math.random`, `Date.now`, `performance.now`, timers, network calls, DOM globals, or module-scope `let` state.
- Always obtain Three.js materials via `ctx.material(role)` (`metal`, `glass`, `liquid`, `wood`, `fabric`, `stone`, `paper`, `skin`, `emissive`) so all StylePack swaps work 1:1 without rebuilding geometry.
