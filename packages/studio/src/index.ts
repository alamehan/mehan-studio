export { App } from "./App.js";
export {
  applySoftNoiseGate,
  type MicDspMetrics,
  processMicBufferOffline,
  runMicChainSelfTest,
} from "./audio/MicDspProcessor.js";
export {
  type ByoaiSalvageReport,
  buildByoaiEpisodePrompt,
  buildLineNumberedRepairPrompt,
  normalizeSmartQuotesAndInnerQuotes,
  preserveUserLockedPaths,
  repairTrailingCommasAndTruncation,
  salvageByoaiResponse,
  stripMarkdownAndProse,
} from "./handoff/byoaiSalvage.js";
export { STUDIO_COPY, type StudioCopy, type StudioLocale } from "./i18n/copy.js";
