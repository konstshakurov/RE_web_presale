import { useState } from "react";
import type { KeyboardEvent } from "react";

import AccessTab from "../components/settings/AccessTab";
import BackupTab from "../components/settings/BackupTab";
import LlmTab from "../components/settings/LlmTab";
import RosTab from "../components/settings/RosTab";
import StatusGroupsTab from "../components/settings/StatusGroupsTab";

// Вкладки «Настроек» (FR-031). Реализованы «Доступ» (Dev-21), «Группы статусов» (Dev-22),
// «LLM» (Dev-10), «ROS» (Dev-53, FR-041) и «Бэкап» (Pre.Dev-98, BF-15); остальные - заглушки
// до своих задач. «Бэкап» - последняя вкладка (decision.md [BF-15] Pre.UX-28).
const TABS = [
  { key: "access", title: "Доступ" },
  { key: "groups", title: "Группы статусов" },
  { key: "llm", title: "LLM" },
  { key: "jql", title: "JQL", stub: true },
  { key: "vat", title: "НДС", stub: true },
  { key: "files", title: "Лимит файла", stub: true },
  { key: "ros", title: "ROS" },
  { key: "backup", title: "Бэкап" },
] as const;

// Экран «Настройки» в едином стиле (KON-168): вкладки - tablist со стрелками ←/→,
// заглушки - панель с одной строкой «Раздел в разработке.»
export default function SettingsPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("access");

  // Стрелки ←/→ циклически переключают вкладки и переносят фокус (эталон KON-168)
  function onTabKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const i = TABS.findIndex((t) => t.key === tab);
    const next = TABS[(i + (e.key === "ArrowRight" ? 1 : -1) + TABS.length) % TABS.length];
    setTab(next.key);
    document.getElementById(`tab-${next.key}`)?.focus();
  }

  return (
    <section>
      <div className="page-head">
        <h1>Настройки</h1>
      </div>
      <div className="tabs" role="tablist" aria-label="Настройки">
        {TABS.map((t) => (
          <button
            key={t.key}
            id={`tab-${t.key}`}
            type="button"
            role="tab"
            aria-selected={t.key === tab}
            aria-controls={`panel-${t.key}`}
            tabIndex={t.key === tab ? 0 : -1}
            className={t.key === tab ? "tabs__item tabs__item--active" : "tabs__item"}
            onClick={() => setTab(t.key)}
            onKeyDown={onTabKeyDown}
          >
            {t.title}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "access" && <AccessTab />}
        {tab === "groups" && <StatusGroupsTab />}
        {tab === "llm" && <LlmTab />}
        {tab === "ros" && <RosTab />}
        {tab === "backup" && <BackupTab />}
        {TABS.some((t) => t.key === tab && "stub" in t) && (
          <section className="stub">
            <p>Раздел в разработке.</p>
          </section>
        )}
      </div>
    </section>
  );
}
