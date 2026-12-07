import { Segmented, Tabs } from "@mehan-studio/ui";
import { useEffect } from "react";
import { ByoaiDrawer } from "./handoff/ByoaiDrawer.js";
import { STUDIO_COPY } from "./i18n/copy.js";
import { type StudioTabId, useStudioStore } from "./store/studioStore.js";
import { FilmsTab } from "./tabs/FilmsTab.js";
import { GuidesTab } from "./tabs/GuidesTab.js";
import { SettingsTab } from "./tabs/SettingsTab.js";
import { StudioTab } from "./tabs/StudioTab.js";
import { StylesBrandTab } from "./tabs/StylesBrandTab.js";

export function App() {
  const locale = useStudioStore((s) => s.locale);
  const setLocale = useStudioStore((s) => s.setLocale);
  const theme = useStudioStore((s) => s.theme);
  const setTheme = useStudioStore((s) => s.setTheme);
  const activeTab = useStudioStore((s) => s.activeTab);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const loadState = useStudioStore((s) => s.loadState);
  const toastMessage = useStudioStore((s) => s.toastMessage);
  const showToast = useStudioStore((s) => s.showToast);

  useEffect(() => {
    document.documentElement.dataset.theme = useStudioStore.getState().theme;
    document.documentElement.lang = useStudioStore.getState().locale;
    void loadState();
  }, [loadState]);

  useEffect(() => {
    if (!toastMessage) return undefined;
    const timer = setTimeout(() => showToast(null), 3600);
    return () => clearTimeout(timer);
  }, [toastMessage, showToast]);

  const t = STUDIO_COPY[locale];

  const tabItems: readonly { id: StudioTabId; label: string }[] = [
    { id: "studio", label: t.tabs.studio },
    { id: "films", label: t.tabs.films },
    { id: "styles-brand", label: t.tabs.stylesBrand },
    { id: "guides", label: t.tabs.guides },
    { id: "settings", label: t.tabs.settings },
  ];

  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <style>{`
        @media (max-width: 860px) {
          .ms-ws-stage-first { order: -1; }
          .mh-tabs { gap: 12px; }
        }
      `}</style>
      <header className="mh-topbar" style={{ flexWrap: "wrap" }}>
        <div className="mh-row" style={{ gap: 10, minWidth: 0 }}>
          <span className="mh-avatar" aria-hidden="true">
            MS
          </span>
          <div style={{ minWidth: 0 }}>
            <strong className="mh-h3" style={{ display: "block" }}>
              Mehan Studio
            </strong>
            <span className="mh-muted" style={{ fontSize: 11.5 }}>
              {t.brandSubtitle}
            </span>
          </div>
        </div>

        <div className="mh-row" style={{ gap: 8 }}>
          <Segmented
            ariaLabel="Language"
            value={locale}
            onChange={setLocale}
            testIdPrefix="locale"
            options={[
              { value: "en", label: "EN" },
              { value: "id", label: "ID" },
            ]}
          />
          <Segmented
            ariaLabel="Theme"
            value={theme}
            onChange={setTheme}
            testIdPrefix="theme"
            options={[
              { value: "light", label: t.topbar.light },
              { value: "dark", label: t.topbar.dark },
            ]}
          />
        </div>
      </header>

      <div
        style={{
          width: "100%",
          maxWidth: 1380,
          margin: "0 auto",
          padding: "12px 16px 28px",
          display: "flex",
          flexDirection: "column",
          gap: 16,
          minWidth: 0,
        }}
      >
        <Tabs
          tabs={tabItems}
          activeId={activeTab}
          onSelect={setActiveTab}
          ariaLabel="Studio Navigation"
        />

        {activeTab === "studio" ? <StudioTab /> : null}
        {activeTab === "films" ? <FilmsTab /> : null}
        {activeTab === "styles-brand" ? <StylesBrandTab /> : null}
        {activeTab === "guides" ? <GuidesTab /> : null}
        {activeTab === "settings" ? <SettingsTab /> : null}
      </div>

      <ByoaiDrawer />

      {toastMessage ? (
        <div className="mh-toast-stack" role="status" aria-live="polite">
          <div className="mh-toast" data-testid="studio-toast">
            {toastMessage}
          </div>
        </div>
      ) : null}
    </div>
  );
}
