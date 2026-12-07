import { Button, Segmented, Slider, Switch, VisualTile } from "@mehan-studio/ui";
import { useEffect, useState } from "react";
import { STUDIO_COPY } from "../i18n/copy.js";
import { type MehanAtmosphere, useStudioStore } from "../store/studioStore.js";

export function StylesBrandTab() {
  const locale = useStudioStore((s) => s.locale);
  const scene = useStudioStore((s) => s.scene);
  const stylePacks = useStudioStore((s) => s.stylePacks);
  const channelBrand = useStudioStore((s) => s.channelBrand);
  const patchScene = useStudioStore((s) => s.patchScene);
  const saveChannelBrand = useStudioStore((s) => s.saveChannelBrand);
  const atmosphere = useStudioStore((s) => s.atmosphere);
  const setAtmosphere = useStudioStore((s) => s.setAtmosphere);

  const [channelName, setChannelName] = useState(channelBrand?.channelName ?? "Mehan Studio");
  const [watermarkHandle, setWatermarkHandle] = useState(
    channelBrand?.watermarkHandle ?? "@mehanstudio",
  );
  const [defaultFormat, setDefaultFormat] = useState<"9:16" | "16:9" | "1:1">(
    channelBrand?.defaultCanvasFormat ?? "9:16",
  );

  useEffect(() => {
    if (channelBrand) {
      setChannelName(channelBrand.channelName);
      setWatermarkHandle(channelBrand.watermarkHandle ?? "@mehanstudio");
      setDefaultFormat(channelBrand.defaultCanvasFormat);
    }
  }, [channelBrand]);

  const t = STUDIO_COPY[locale].stylesBrand;
  const activePack = stylePacks.find((p) => p.id === scene?.styleId) ?? stylePacks[0];

  return (
    <div className="mh-stack" data-testid="panel-styles-brand">
      <div>
        <h2 className="mh-h2">{t.stylesHeading}</h2>
        <p className="mh-muted">{t.stylesSubtitle}</p>
      </div>

      <div className="mh-grid-4">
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

      <div className="mh-grid-2">
        {/* Dynamic StylePack Parameter Controls */}
        <div className="mh-card mh-stack">
          <strong className="mh-h3">{t.tuneLookHeading}</strong>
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
                    min={param.min ?? 0}
                    max={param.max ?? 1}
                    step={0.05}
                    onChange={(next) =>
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
                  <div key={param.key} className="mh-between">
                    <span className="mh-label">{label}</span>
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
            <p className="mh-muted">—</p>
          )}
        </div>

        {/* Channel Brand Defaults */}
        <div className="mh-card mh-stack">
          <strong className="mh-h3">{t.brandHeading}</strong>
          <label className="mh-field">
            <span className="mh-label">{t.channelNameLabel}</span>
            <input
              type="text"
              className="mh-input"
              value={channelName}
              onChange={(e) => setChannelName(e.target.value)}
              data-testid="brand-channel-name-input"
            />
          </label>

          <label className="mh-field">
            <span className="mh-label">{t.watermarkLabel}</span>
            <input
              type="text"
              className="mh-input"
              value={watermarkHandle}
              onChange={(e) => setWatermarkHandle(e.target.value)}
              data-testid="brand-watermark-input"
            />
          </label>

          <div className="mh-field">
            <span className="mh-label">{t.defaultFormatLabel}</span>
            <Segmented
              ariaLabel={t.defaultFormatLabel}
              value={defaultFormat}
              onChange={setDefaultFormat}
              options={[
                { value: "9:16", label: "9:16" },
                { value: "16:9", label: "16:9" },
                { value: "1:1", label: "1:1" },
              ]}
            />
          </div>

          <div className="mh-field">
            <span className="mh-label">
              {locale === "id" ? "Atmosfer Mehan Design System" : "Mehan DS Surface Atmosphere"}
            </span>
            <Segmented<MehanAtmosphere>
              ariaLabel="Mehan Surface Atmosphere"
              value={atmosphere}
              onChange={setAtmosphere}
              options={[
                { value: "porcelain", label: "Porcelain" },
                { value: "confectionery", label: "Cream" },
                { value: "stone", label: "Stone" },
                { value: "matcha", label: "Matcha" },
                { value: "obsidian", label: "Obsidian" },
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
