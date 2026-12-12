import { UPSTREAM_STEM_PACKS } from "@mehan-studio/assets-core";
import { CAPTION_PRESET_IDS, type CaptionPresetId } from "@mehan-studio/engine";
import { Button, Collapsible, Segmented, Select, Switch } from "@mehan-studio/ui";
import { Settings2, SlidersHorizontal } from "lucide-react";
import { useMemo, useState } from "react";
import { BRAND_COPY } from "../i18n/brandCopy.js";
import { DESK_COPY } from "../i18n/deskCopy.js";
import { characterLibrary, useFilmSetup } from "../settings/filmSetup.js";
import type { FilmAspect, FilmLanguage, FilmLength } from "../settings/studioSettings.js";
import { useStudioStore } from "../store/studioStore.js";
import { DeskStepHead } from "./deskParts.js";

const STYLE_FALLBACK = [
  { id: "cinema-3d", titleEn: "Cinema 3D", titleId: "Sinema 3D" },
  { id: "illustrated-2d", titleEn: "Illustrated 2.5D", titleId: "Ilustrasi 2.5D" },
  { id: "ink-storybook", titleEn: "Ink Storybook", titleId: "Buku Cerita Tinta" },
  { id: "pixel-diorama", titleEn: "Pixel Diorama", titleId: "Diorama Piksel" },
  { id: "whitebox-lab", titleEn: "Whitebox Lab", titleId: "Lab Whitebox" },
];

/**
 * Step ① Setup: the recommended defaults, already filled in, shown as one line. "Change" opens
 * the choices for this film; "Save as my default" keeps them for every new film.
 */
export function DeskSetupCard({ done }: { done: boolean }) {
  const locale = useStudioStore((s) => s.locale);
  const stylePacks = useStudioStore((s) => s.stylePacks);
  const bank = useStudioStore((s) => s.localAssetBank);
  const exportFps = useStudioStore((s) => s.exportFps);
  const setExportFps = useStudioStore((s) => s.setExportFps);
  const showToast = useStudioStore((s) => s.showToast);
  const setup = useFilmSetup((s) => s.setup);
  const patch = useFilmSetup((s) => s.patch);
  const saveAsDefault = useFilmSetup((s) => s.saveAsDefault);
  const [open, setOpen] = useState(false);
  const desk = DESK_COPY[locale];
  const c = desk.setup;
  const b = BRAND_COPY[locale];
  const isId = locale === "id";

  const styles = stylePacks.length > 0 ? stylePacks : STYLE_FALLBACK;
  const library = useMemo(() => characterLibrary(bank), [bank]);
  const character = library.find((ch) => ch.id === setup.mainCharacter.id) ?? library[0]!;
  const styleTitle = (id: string) => {
    const sp = styles.find((x) => x.id === id);
    return sp ? (isId ? sp.titleId : sp.titleEn) : id;
  };
  const captionLabel = setup.caption === "off" ? c.captionsOff : b.presets[setup.caption];
  const characterName = isId ? character.nameId : character.nameEn;

  return (
    <section className="ms-desk-card" id="desk-step-setup" data-testid="desk-step-setup" aria-labelledby="desk-step-setup-title">
      <DeskStepHead
        n={1}
        stepOf={desk.stepOf(1)}
        title={desk.steps[0]!.title}
        titleId="desk-step-setup-title"
        icon={<SlidersHorizontal size={17} aria-hidden="true" />}
        done={done ? desk.done : null}
      />
      <div className="ms-desk-actions">
        <p className="ms-desk-text" style={{ margin: 0, flex: "1 1 240px", minWidth: 0 }} data-testid="desk-setup-summary">
          {c.summary(setup.aspect, b.lengths[setup.length], styleTitle(setup.styleId), captionLabel, characterName)}
        </p>
        <Button variant="secondary" size="sm" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="desk-setup-change">
          <Settings2 size={13} aria-hidden="true" />
          <span>{open ? c.hide : c.change}</span>
        </Button>
      </div>
      {open ? (
        <div className="mh-field" style={{ gap: 14 }} data-testid="desk-setup-form">
          <span className="mh-muted">{c.help}</span>
          <div className="ms-desk-row">
            <div className="mh-field">
              <span className="mh-label">{c.aspect}</span>
              <Segmented<FilmAspect>
                ariaLabel={c.aspect}
                value={setup.aspect}
                onChange={(aspect) => patch({ aspect })}
                options={[
                  { value: "9:16", label: "9:16" },
                  { value: "16:9", label: "16:9" },
                  { value: "1:1", label: "1:1" },
                ]}
                testIdPrefix="setup-aspect"
              />
            </div>
            <div className="mh-field" style={{ minWidth: 150 }}>
              <span className="mh-label">{c.length}</span>
              <Select<FilmLength>
                ariaLabel={c.length}
                value={setup.length}
                onChange={(length) => patch({ length })}
                options={(["test8s", "short15s", "standard", "full60s"] as const).map((v) => ({ value: v, label: b.lengths[v] }))}
                compact
                testId="setup-length"
              />
            </div>
            <div className="mh-field" style={{ minWidth: 150 }}>
              <span className="mh-label">{c.language}</span>
              <Select<FilmLanguage>
                ariaLabel={c.language}
                value={setup.language}
                onChange={(language) => patch({ language })}
                options={[
                  { value: "auto", label: c.languageAuto },
                  { value: "en", label: "English" },
                  { value: "id", label: "Bahasa Indonesia" },
                ]}
                compact
                testId="setup-language"
              />
            </div>
          </div>
          <div className="ms-desk-row">
            <div className="mh-field" style={{ minWidth: 170 }}>
              <span className="mh-label">{c.style}</span>
              <Select
                ariaLabel={c.style}
                value={setup.styleId}
                onChange={(styleId) => patch({ styleId })}
                options={styles.map((sp) => ({ value: sp.id, label: isId ? sp.titleId : sp.titleEn }))}
                compact
                testId="setup-style"
              />
            </div>
            <div className="mh-field" style={{ minWidth: 170 }}>
              <span className="mh-label">{c.captions}</span>
              <Select<CaptionPresetId | "off">
                ariaLabel={c.captions}
                value={setup.caption}
                onChange={(caption) => patch({ caption })}
                options={[...CAPTION_PRESET_IDS.map((id) => ({ value: id, label: b.presets[id] })), { value: "off" as const, label: c.captionsOff }]}
                compact
                testId="setup-caption"
              />
            </div>
            <div className="mh-field" style={{ minWidth: 170 }}>
              <span className="mh-label">{c.character}</span>
              <Select
                ariaLabel={c.character}
                value={character.id}
                onChange={(id) => patch({ mainCharacter: { id, version: "latest" } })}
                options={library.map((ch) => ({ value: ch.id, label: isId ? ch.nameId : ch.nameEn }))}
                compact
                testId="setup-character"
              />
            </div>
          </div>
          <div className="mh-field" style={{ minWidth: 170, maxWidth: 360 }}>
            <span className="mh-label">{c.music}</span>
            <Select
              ariaLabel={c.music}
              value={setup.music}
              onChange={(music) => patch({ music })}
              options={[
                { value: "auto", label: c.musicAuto },
                ...UPSTREAM_STEM_PACKS.map((p) => ({ value: p.id, label: isId ? p.titleId : p.titleEn })),
                { value: "none", label: c.musicNone },
              ]}
              compact
              testId="setup-music"
            />
          </div>
          <label className="ms-desk-actions" style={{ gap: 8 }}>
            <Switch checked={setup.pinCharacter} onChange={(pinCharacter) => patch({ pinCharacter })} ariaLabel={c.pin} testId="setup-pin-character" />
            <span className="ms-desk-text" style={{ margin: 0 }}>
              {c.pin} <span className="mh-muted">{c.pinHelp}</span>
            </span>
          </label>
          <Collapsible title={c.advanced} testId="setup-advanced">
            <label className="ms-desk-actions" style={{ gap: 8 }}>
              <Switch checked={setup.autoSfx} onChange={(autoSfx) => patch({ autoSfx })} ariaLabel={c.sfx} testId="setup-sfx" />
              <span className="ms-desk-text" style={{ margin: 0 }}>
                {c.sfx}
              </span>
            </label>
            <div className="mh-field">
              <span className="mh-label">{b.settings.fps}</span>
              <Segmented<"30" | "60">
                ariaLabel={b.settings.fps}
                value={String(exportFps) as "30" | "60"}
                onChange={(v) => setExportFps(v === "60" ? 60 : 30)}
                options={[
                  { value: "30", label: "30 fps" },
                  { value: "60", label: "60 fps" },
                ]}
                testIdPrefix="setup-fps"
              />
              <span className="mh-muted">{b.settings.fpsHelp}</span>
            </div>
          </Collapsible>
          <div className="ms-desk-actions">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                saveAsDefault();
                showToast(c.savedDefault);
              }}
              data-testid="setup-save-default"
            >
              <span>{c.saveDefault}</span>
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
