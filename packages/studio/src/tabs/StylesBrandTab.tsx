import { type AssetAssemblyPolicy, ChannelBrandSchema } from "@mehan-studio/schema";
import {
  AspectRatioGlyph,
  Button,
  ChoiceTiles,
  Segmented,
  Slider,
  Switch,
  TextField,
  VisualTile,
} from "@mehan-studio/ui";
import { Download, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { STUDIO_COPY } from "../i18n/copy.js";
import { useStudioStore } from "../store/studioStore.js";

export function StylesBrandTab() {
  const locale = useStudioStore((s) => s.locale);
  const scene = useStudioStore((s) => s.scene);
  const stylePacks = useStudioStore((s) => s.stylePacks);
  const channelBrand = useStudioStore((s) => s.channelBrand);
  const patchScene = useStudioStore((s) => s.patchScene);
  const saveChannelBrand = useStudioStore((s) => s.saveChannelBrand);
  const showToast = useStudioStore((s) => s.showToast);

  const [channelName, setChannelName] = useState(channelBrand?.channelName ?? "Mehan Studio");
  const [watermarkHandle, setWatermarkHandle] = useState(
    channelBrand?.watermarkHandle ?? "@mehanstudio",
  );
  const [defaultFormat, setDefaultFormat] = useState<"9:16" | "16:9" | "1:1">(
    channelBrand?.defaultCanvasFormat ?? "9:16",
  );
  const [defaultAssetPolicy, setDefaultAssetPolicy] = useState<AssetAssemblyPolicy>(
    channelBrand?.defaultAssetPolicy ?? "smart_hybrid",
  );

  useEffect(() => {
    if (channelBrand) {
      setChannelName(channelBrand.channelName);
      setWatermarkHandle(channelBrand.watermarkHandle ?? "@mehanstudio");
      setDefaultFormat(channelBrand.defaultCanvasFormat);
      setDefaultAssetPolicy(channelBrand.defaultAssetPolicy ?? "smart_hybrid");
    }
  }, [channelBrand]);

  const t = STUDIO_COPY[locale].stylesBrand;
  const activePack = stylePacks.find((p) => p.id === scene?.styleId) ?? stylePacks[0];

  const handleExportBrandJson = () => {
    const payload = ChannelBrandSchema.parse({
      ...(channelBrand ?? {
        schemaVersion: 1,
        defaultEpisodeLang: locale,
      }),
      channelName: channelName.trim() || "Mehan Studio",
      watermarkHandle: watermarkHandle.trim() || undefined,
      defaultCanvasFormat: defaultFormat,
      defaultAssetPolicy,
      defaultStyleId: scene?.styleId ?? channelBrand?.defaultStyleId ?? "cinema-3d",
    });
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(payload.channelName || "mehan-studio")
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")}.mehan-brand.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportBrandJson = () => {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = ".json,application/json";
    picker.onchange = async () => {
      const file = picker.files?.[0];
      if (!file) return;
      try {
        const raw = await file.text();
        const parsed = ChannelBrandSchema.parse(JSON.parse(raw));
        setChannelName(parsed.channelName);
        setWatermarkHandle(parsed.watermarkHandle ?? "@mehanstudio");
        setDefaultFormat(parsed.defaultCanvasFormat);
        setDefaultAssetPolicy(parsed.defaultAssetPolicy ?? "smart_hybrid");
        await saveChannelBrand(parsed);
        showToast(t.brandImportedToast);
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    };
    picker.click();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }} data-testid="panel-styles-brand">
      <div className="ms-page-head">
        <div>
          <h2>{t.stylesHeading}</h2>
          <p>{t.stylesSubtitle}</p>
        </div>
      </div>

      <div className="ms-grid-4">
        {stylePacks.map((pack) => {
          const selected = scene?.styleId === pack.id;
          return (
            <VisualTile
              key={pack.id}
              selected={selected}
              titleText={locale === "id" ? pack.titleId : pack.titleEn}
              subtitleText={locale === "id" ? pack.taglineId : pack.taglineEn}
              previewSrc={pack.previewUrl}
              badgeText={selected ? t.activeStyleBadge : undefined}
              onSelectTile={() => {
                if (scene) {
                  void patchScene([{ path: "styleId", value: pack.id }]);
                }
              }}
              testId={`style-tile-${pack.id}`}
            />
          );
        })}
      </div>

      <div className="ms-grid-2">
        {/* Dynamic StylePack Parameter Controls (align-items: start prevents vertical blank stretch!) */}
        <div className="ms-panel" style={{ padding: 18, gap: 14 }}>
          <div>
            <strong style={{ fontSize: 16, fontWeight: 750, display: "block", marginBottom: 3 }}>
              {t.tuneLookHeading}
            </strong>
            <span className="ms-help">{t.tuneLookHint}</span>
          </div>

          {activePack && scene ? (
            activePack.params.map((param) => {
              const label = locale === "id" ? param.labelId : param.labelEn;
              const currentVal = scene.styleParams[param.key] ?? param.defaultValue;

              if (param.type === "number") {
                return (
                  <Slider
                    key={param.key}
                    label={label}
                    value={Number(currentVal)}
                    defaultValue={Number(param.defaultValue)}
                    min={param.min ?? 0}
                    max={param.max ?? 1}
                    step={0.05}
                    onChange={() => {}}
                    onCommit={(next) =>
                      void patchScene([
                        {
                          path: `styleParams.${param.key}`,
                          value: next,
                        },
                      ])
                    }
                  />
                );
              }

              if (param.type === "boolean") {
                return (
                  <div
                    key={param.key}
                    style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
                  >
                    <span className="ms-label">{label}</span>
                    <Switch
                      checked={Boolean(currentVal)}
                      ariaLabel={label}
                      onChange={(next) =>
                        void patchScene([
                          {
                            path: `styleParams.${param.key}`,
                            value: next,
                          },
                        ])
                      }
                    />
                  </div>
                );
              }

              return null;
            })
          ) : (
            <p className="ms-help" style={{ margin: 0 }}>
              —
            </p>
          )}
        </div>

        {/* Channel Brand Kit + Portable .mehan-brand.json Export/Import */}
        <div className="ms-panel" style={{ padding: 18, gap: 14 }}>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
            <div>
              <strong style={{ fontSize: 16, fontWeight: 750, display: "block", marginBottom: 3 }}>
                {t.brandHeading}
              </strong>
              <span className="ms-help">{t.brandHint}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleExportBrandJson}
                data-testid="export-brand-json-btn"
              >
                <Download size={13} />
                <span>{t.exportBrandBtn}</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleImportBrandJson}
                data-testid="import-brand-json-btn"
              >
                <Upload size={13} />
                <span>{t.importBrandBtn}</span>
              </Button>
            </div>
          </div>

          <TextField
            label={t.channelNameLabel}
            value={channelName}
            onChange={(e) => setChannelName(e.target.value)}
            testId="brand-channel-name-input"
          />

          <TextField
            label={t.watermarkLabel}
            value={watermarkHandle}
            onChange={(e) => setWatermarkHandle(e.target.value)}
            testId="brand-watermark-input"
          />

          <div className="ms-field">
            <span className="ms-label">{t.defaultFormatLabel}</span>
            <ChoiceTiles<"9:16" | "16:9" | "1:1">
              ariaLabel={t.defaultFormatLabel}
              columns={3}
              inline
              value={defaultFormat}
              onChange={setDefaultFormat}
              testIdPrefix="brand-format"
              items={[
                { value: "9:16", label: "9:16 Shorts", glyph: <AspectRatioGlyph ratio="9:16" /> },
                { value: "16:9", label: "16:9 Cinema", glyph: <AspectRatioGlyph ratio="16:9" /> },
                { value: "1:1", label: "1:1 Square", glyph: <AspectRatioGlyph ratio="1:1" /> },
              ]}
            />
          </div>

          <div className="ms-field">
            <span className="ms-label">{STUDIO_COPY[locale].assetPolicies.label}</span>
            <Segmented<AssetAssemblyPolicy>
              ariaLabel={STUDIO_COPY[locale].assetPolicies.label}
              value={defaultAssetPolicy}
              onChange={setDefaultAssetPolicy}
              testIdPrefix="brand-asset-policy"
              options={[
                { value: "local_only", label: STUDIO_COPY[locale].assetPolicies.localOnlyLabel },
                { value: "smart_hybrid", label: STUDIO_COPY[locale].assetPolicies.smartHybridLabel },
                { value: "custom_code", label: STUDIO_COPY[locale].assetPolicies.customCodeLabel },
              ]}
            />
          </div>

          <Button
            variant="primary"
            onClick={() => {
              if (!channelBrand) return;
              void saveChannelBrand({
                ...channelBrand,
                channelName: channelName.trim() || "Mehan Studio",
                watermarkHandle: watermarkHandle.trim() || undefined,
                defaultCanvasFormat: defaultFormat,
                defaultAssetPolicy,
                defaultStyleId: scene?.styleId ?? channelBrand.defaultStyleId,
              });
            }}
            data-testid="save-brand-btn"
          >
            {t.saveBrandBtn}
          </Button>
        </div>
      </div>
    </div>
  );
}
