import { MaterialRoleSchema } from "@mehan-studio/schema";
import ts from "typescript";

export type CustomModuleKind =
  | "episode_beat"
  | "episode_prop"
  | "library_prop"
  | "library_style";

export interface AstDiagnostic {
  code:
    | "SYNTAX_ERROR"
    | "DISALLOWED_IMPORT"
    | "DYNAMIC_IMPORT"
    | "NONDETERMINISTIC_API"
    | "FORBIDDEN_GLOBAL"
    | "CONSTRUCTOR_ESCAPE"
    | "COMPUTED_PROPERTY_ACCESS"
    | "MUTABLE_MODULE_STATE"
    | "VAR_DECLARATION"
    | "RAW_THREE_MATERIAL"
    | "INVALID_MATERIAL_ROLE";
  message: string;
  line: number;
  column: number;
}

export interface AstGateResult {
  ok: boolean;
  moduleKind: CustomModuleKind;
  elapsedMs: number;
  diagnostics: AstDiagnostic[];
}

const VALID_MATERIAL_ROLES = new Set<string>(MaterialRoleSchema.options);

const FORBIDDEN_GLOBALS = new Set([
  "window",
  "document",
  "globalThis",
  "self",
  "top",
  "parent",
  "frames",
  "process",
  "Buffer",
  "require",
  "__dirname",
  "__filename",
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
  "Worker",
  "SharedWorker",
  "BroadcastChannel",
  "navigator",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "eval",
  "Function",
  "Reflect",
  "Proxy",
  "setTimeout",
  "clearTimeout",
  "setInterval",
  "clearInterval",
  "setImmediate",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "queueMicrotask",
  "Date",
  "performance",
]);

const FORBIDDEN_THREE_EXPORTS = new Set([
  "FileLoader",
  "TextureLoader",
  "ImageLoader",
  "AudioLoader",
  "ObjectLoader",
  "BufferGeometryLoader",
  "WebGLRenderer",
]);

const FORBIDDEN_MEMBER_NAMES = new Set(["constructor", "__proto__", "prototype"]);

export function detectCustomModuleKind(filePath: string): CustomModuleKind {
  const norm = filePath.replace(/\\/g, "/");
  if (norm.includes("custom-library/styles/") || norm.includes("/styles/packs/")) {
    return "library_style";
  }
  if (norm.includes("custom-library/props/")) {
    return "library_prop";
  }
  if (norm.includes("/props/") || norm.includes("/custom-props/")) {
    return "episode_prop";
  }
  return "episode_beat";
}

function getLineCol(sf: ts.SourceFile, pos: number): { line: number; column: number } {
  const lc = sf.getLineAndCharacterOfPosition(pos);
  return { line: lc.line + 1, column: lc.character + 1 };
}

function hasRawMaterialAnnotation(sourceText: string, sf: ts.SourceFile, node: ts.Node): boolean {
  const startLine = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line;
  const lines = sourceText.split(/\r?\n/);
  const currentLine = lines[startLine] ?? "";
  const prevLine = startLine > 0 ? (lines[startLine - 1] ?? "") : "";
  return (
    currentLine.includes("@ms-allow-raw-material") ||
    prevLine.includes("@ms-allow-raw-material")
  );
}

// Deterministic <15ms TypeScript AST security & style-portability gate for:
// - episodes/<slug>/beats/*.ts and props/*.ts
// - custom-library/props/<name>.ts and custom-library/styles/<pack>/*.ts
export function runAstGate(sourceText: string, filePath = "episodes/demo/beats/b01.ts"): AstGateResult {
  const t0 = performance.now();
  const moduleKind = detectCustomModuleKind(filePath);
  const diagnostics: AstDiagnostic[] = [];

  const sf = ts.createSourceFile(
    filePath,
    sourceText,
    ts.ScriptTarget.ES2023,
    true,
    ts.ScriptKind.TS,
  );

  // Check TypeScript parse errors via internal parseDiagnostics if present
  const parseDiags = (sf as unknown as { parseDiagnostics?: ts.DiagnosticWithLocation[] })
    .parseDiagnostics;
  if (Array.isArray(parseDiags)) {
    for (const d of parseDiags) {
      const { line, column } = getLineCol(sf, d.start ?? 0);
      diagnostics.push({
        code: "SYNTAX_ERROR",
        message: ts.flattenDiagnosticMessageText(d.messageText, " "),
        line,
        column,
      });
    }
  }

  // Track locally declared binding names per lexical scope so local parameter/variable names
  // (other than forbidden globals) are distinguished accurately, while still blocking shadowing tricks on critical globals.
  for (const stmt of sf.statements) {
    if (ts.isVariableStatement(stmt)) {
      const flags = stmt.declarationList.flags;
      const isConst = (flags & ts.NodeFlags.Const) !== 0;
      if (!isConst) {
        const { line, column } = getLineCol(sf, stmt.declarationList.getStart(sf));
        diagnostics.push({
          code: "MUTABLE_MODULE_STATE",
          message:
            "Mutable module-scope `let`/`var` bindings corrupt out-of-order `renderAt(t)` scrubbing. Use `const` at module scope.",
          line,
          column,
        });
      }
    }
  }

  const visit = (node: ts.Node): void => {
    // 1. Import declarations allowlist
    if (ts.isImportDeclaration(node)) {
      const spec = ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : "";
      const allowedSpecifiers = new Set<string>(["@mehan-studio/sdk-sandbox", "three"]);
      if (moduleKind === "library_style") {
        allowedSpecifiers.add("@mehan-studio/styles");
      }
      if (!allowedSpecifiers.has(spec)) {
        const { line, column } = getLineCol(sf, node.moduleSpecifier.getStart(sf));
        diagnostics.push({
          code: "DISALLOWED_IMPORT",
          message: `Disallowed import '${spec}'. Only '@mehan-studio/sdk-sandbox' and 'three' math/geometry primitives are permitted.`,
          line,
          column,
        });
      } else if (spec === "three" && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)) {
        for (const el of node.importClause.namedBindings.elements) {
          const importedName = (el.propertyName ?? el.name).text;
          if (FORBIDDEN_THREE_EXPORTS.has(importedName)) {
            const { line, column } = getLineCol(sf, el.getStart(sf));
            diagnostics.push({
              code: "DISALLOWED_IMPORT",
              message: `Disallowed Three.js loader/renderer '${importedName}' in sandbox module.`,
              line,
              column,
            });
          }
        }
      }
    }

    // 2. Dynamic import(...) or export ... from '...'
    if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      const { line, column } = getLineCol(sf, node.moduleSpecifier.getStart(sf));
      diagnostics.push({
        code: "DISALLOWED_IMPORT",
        message: "Re-exporting external modules is disallowed in sandbox modules.",
        line,
        column,
      });
    }

    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const { line, column } = getLineCol(sf, node.getStart(sf));
      diagnostics.push({
        code: "DYNAMIC_IMPORT",
        message: "Dynamic `import()` is prohibited inside deterministic sandbox modules.",
        line,
        column,
      });
    }

    // 3. Ban `var` declarations anywhere
    if (ts.isVariableDeclarationList(node)) {
      const isLetOrConst = (node.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const)) !== 0;
      if (!isLetOrConst) {
        const { line, column } = getLineCol(sf, node.getStart(sf));
        diagnostics.push({
          code: "VAR_DECLARATION",
          message: "Function-scoped `var` is disallowed; use `const` (or local `let` inside functions).",
          line,
          column,
        });
      }
    }

    // 4. PropertyAccessExpression checks (Math.random, THREE.*Loader, .constructor, ctx.material)
    if (ts.isPropertyAccessExpression(node)) {
      const propName = node.name.text;
      if (FORBIDDEN_MEMBER_NAMES.has(propName)) {
        const { line, column } = getLineCol(sf, node.name.getStart(sf));
        diagnostics.push({
          code: "CONSTRUCTOR_ESCAPE",
          message: `Member access '.${propName}' is prohibited inside sandbox modules.`,
          line,
          column,
        });
      }

      if (ts.isIdentifier(node.expression) && node.expression.text === "Math" && propName === "random") {
        const { line, column } = getLineCol(sf, node.getStart(sf));
        diagnostics.push({
          code: "NONDETERMINISTIC_API",
          message: "`Math.random()` breaks `renderAt(t)` frame determinism. Use `ctx.rand(index)` instead.",
          line,
          column,
        });
      }

      if (ts.isIdentifier(node.expression) && FORBIDDEN_THREE_EXPORTS.has(propName)) {
        const { line, column } = getLineCol(sf, node.getStart(sf));
        diagnostics.push({
          code: "DISALLOWED_IMPORT",
          message: `Disallowed Three.js class '.${propName}' in sandbox module.`,
          line,
          column,
        });
      }
    }

    // 5. Computed ElementAccessExpression: allow numeric literals only (`arr[0]`); reject `obj[dynamicKey]`
    if (ts.isElementAccessExpression(node)) {
      const arg = node.argumentExpression;
      const isNumericIndex =
        ts.isNumericLiteral(arg) ||
        (ts.isPrefixUnaryExpression(arg) &&
          arg.operator === ts.SyntaxKind.PlusToken &&
          ts.isNumericLiteral(arg.operand));
      if (!isNumericIndex) {
        const { line, column } = getLineCol(sf, arg.getStart(sf));
        diagnostics.push({
          code: "COMPUTED_PROPERTY_ACCESS",
          message:
            "Non-numeric computed property access (`obj[key]`) is disallowed to prevent prototype/global sandbox escapes. Use `.at(i)` for arrays or static dot properties.",
          line,
          column,
        });
      }
    }

    // 6. Validate `ctx.material(role)` literal roles
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "material" &&
      node.arguments.length >= 1
    ) {
      const firstArg = node.arguments[0]!;
      if (ts.isStringLiteral(firstArg) && !VALID_MATERIAL_ROLES.has(firstArg.text)) {
        const { line, column } = getLineCol(sf, firstArg.getStart(sf));
        diagnostics.push({
          code: "INVALID_MATERIAL_ROLE",
          message: `Unknown semantic material role '${firstArg.text}'. Expected one of: ${[...VALID_MATERIAL_ROLES].join(", ")}.`,
          line,
          column,
        });
      }
    }

    // 7. Block unannotated `new THREE.*Material()` / `new Mesh*Material()` outside StylePack definitions
    if (ts.isNewExpression(node) && moduleKind !== "library_style") {
      let ctorName = "";
      if (ts.isIdentifier(node.expression)) {
        ctorName = node.expression.text;
      } else if (ts.isPropertyAccessExpression(node.expression)) {
        ctorName = node.expression.name.text;
      }
      if (/Material$/.test(ctorName) && !hasRawMaterialAnnotation(sourceText, sf, node)) {
        const { line, column } = getLineCol(sf, node.getStart(sf));
        diagnostics.push({
          code: "RAW_THREE_MATERIAL",
          message: `Raw \`new ${ctorName}()\` breaks StylePack portability. Use \`ctx.material(role)\` (${[...VALID_MATERIAL_ROLES].join(" | ")}) instead.`,
          line,
          column,
        });
      }
    }

    // 8. Forbidden global identifiers (excluding property names on the RHS of `obj.prop` or object keys `{ window: 1 }`)
    if (ts.isIdentifier(node) && FORBIDDEN_GLOBALS.has(node.text)) {
      const parent = node.parent;
      const isPropertyNamePos =
        (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
        (ts.isPropertyAssignment(parent) && parent.name === node) ||
        (ts.isPropertySignature(parent) && parent.name === node) ||
        (ts.isMethodDeclaration(parent) && parent.name === node);

      if (!isPropertyNamePos) {
        const { line, column } = getLineCol(sf, node.getStart(sf));
        const isClock = node.text === "Date" || node.text === "performance";
        diagnostics.push({
          code: isClock ? "NONDETERMINISTIC_API" : "FORBIDDEN_GLOBAL",
          message: isClock
            ? `Wall-clock API \`${node.text}\` breaks \`renderAt(t)\` determinism. Derive motion strictly from frame timestamp \`t\`.`
            : `Global \`${node.text}\` is prohibited inside sandboxed custom modules.`,
          line,
          column,
        });
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sf);

  return {
    ok: diagnostics.length === 0,
    moduleKind,
    elapsedMs: Number((performance.now() - t0).toFixed(3)),
    diagnostics,
  };
}
