export {
  type AstDiagnostic,
  type AstGateResult,
  type CustomModuleKind,
  detectCustomModuleKind,
  runAstGate,
} from "./lint/AstGate.js";
export {
  type RetentionDiagnostic,
  type RetentionGateResult,
  runRetentionGate,
} from "./lint/RetentionGate.js";
