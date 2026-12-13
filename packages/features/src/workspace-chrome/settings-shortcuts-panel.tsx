import React from "react"
import { useMemo, useState } from "react"
import { RotateCcw, Search, X } from "lucide-react"

import { ShortcutBindingInput } from "@imify/ui/ui/shortcut-binding-input"
import { SettingsItemHeader } from "@imify/ui/ui/settings-item-header"
import { SettingsSectionHeader } from "@imify/ui/ui/settings-section-header"
import { Button } from "@imify/ui/ui/button"
import { useShortcutPreferences } from "@imify/stores/use-shortcut-preferences"
import {
  DEFAULT_SHORTCUT_PREFERENCES,
  formatShortcutBinding,
  shortcutBindingToIdentifier,
  type ShortcutActionId,
  type ShortcutDefinition
} from "@imify/stores/shortcuts"
import { BodyText, MutedText } from "@imify/ui/index"
import { useTranslation } from "@imify/i18n"

export function SettingsShortcutsPanel({ isMobile }: { isMobile?: boolean }) {
  const [searchQuery, setSearchQuery] = useState("")
  const {
    isLoading,
    definitions,
    preferences,
    setShortcutBinding,
    resetShortcutBinding,
    resetAllShortcutBindings
  } = useShortcutPreferences()

  const groupedDefinitions = useMemo(() => {
    const grouped = new Map<ShortcutDefinition["category"], ShortcutDefinition[]>()
    for (const definition of definitions) {
      const current = grouped.get(definition.category) ?? []
      current.push(definition)
      grouped.set(definition.category, current)
    }
    return Array.from(grouped.entries())
  }, [definitions])

  const conflictMap = useMemo(() => {
    const actionToConflicts = new Map<ShortcutActionId, ShortcutActionId[]>()
    const definitionsByScope = new Map<ShortcutDefinition["scope"], ShortcutDefinition[]>()
    for (const definition of definitions) {
      const scopedList = definitionsByScope.get(definition.scope) ?? []
      scopedList.push(definition)
      definitionsByScope.set(definition.scope, scopedList)
    }

    for (const scopedDefinitions of definitionsByScope.values()) {
      const shortcutIdToActions = new Map<string, ShortcutActionId[]>()
      for (const definition of scopedDefinitions) {
        const identifier = shortcutBindingToIdentifier(preferences[definition.id])
        if (!identifier) continue
        const list = shortcutIdToActions.get(identifier) ?? []
        list.push(definition.id)
        shortcutIdToActions.set(identifier, list)
      }
      for (const actionIds of shortcutIdToActions.values()) {
        if (actionIds.length <= 1) continue
        for (const actionId of actionIds) {
          actionToConflicts.set(
            actionId,
            actionIds.filter((id) => id !== actionId)
          )
        }
      }
    }
    return actionToConflicts
  }, [definitions, preferences])

  const definitionMap = useMemo(() => {
    return definitions.reduce<Record<ShortcutActionId, ShortcutDefinition>>((acc, definition) => {
      acc[definition.id] = definition
      return acc
    }, {} as Record<ShortcutActionId, ShortcutDefinition>)
  }, [definitions])

  const filteredGroupedDefinitions = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase()
    if (!normalizedQuery) return groupedDefinitions
    return groupedDefinitions
      .map(([category, items]) => {
        const filteredItems = items.filter((definition) => {
          const currentBindingLabel = formatShortcutBinding(preferences[definition.id]).toLowerCase()
          const defaultBindingLabel = formatShortcutBinding(
            DEFAULT_SHORTCUT_PREFERENCES[definition.id]
          ).toLowerCase()
          const searchableText = [definition.label, definition.description, definition.scope, category]
            .join(" ")
            .toLowerCase()
          return (
            searchableText.includes(normalizedQuery) ||
            currentBindingLabel.includes(normalizedQuery) ||
            defaultBindingLabel.includes(normalizedQuery)
          )
        })
        return [category, filteredItems] as const
      })
      .filter(([, items]) => items.length > 0)
  }, [groupedDefinitions, preferences, searchQuery])

  const filteredDefinitionCount = useMemo(
    () => filteredGroupedDefinitions.reduce((total, [, items]) => total + items.length, 0),
    [filteredGroupedDefinitions]
  )

  const { t } = useTranslation(["settings", "common"])

  return (
    <div className="animate-in fade-in duration-300 space-y-5">
      {!isMobile && (
        <SettingsSectionHeader
          title={t("shortcuts.sectionTitle", "Shortkeys")}
          description={t("shortcuts.sectionDesc", "Review and rebind keyboard shortcuts used across preview workspaces and Pattern Generator tools.")}
        />
      )}

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <SettingsItemHeader
            title={t("shortcuts.shortcutsTitle", "KEYBOARD SHORTCUTS")}
            description={t("shortcuts.shortcutsDesc", "Click a shortcut and press a key combination. Press Esc to cancel or Backspace/Delete to clear.")}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="shrink-0 rounded-md border-slate-200 dark:border-slate-700"
            onClick={resetAllShortcutBindings}
          >
            <RotateCcw size={13} />
            {t("shortcuts.resetAll", "Reset All")}
          </Button>
        </div>

        <div className="relative">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            aria-label={t("shortcuts.searchLabel", "Search shortcuts")}
            placeholder={t("shortcuts.searchPlaceholder", "Search by action name or key combination (e.g. Ctrl+Shift+E)")}
            className="h-9 w-full rounded-md border border-slate-200 bg-white pl-9 pr-9 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          {searchQuery.length > 0 ? (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label={t("shortcuts.clearSearch", "Clear Search")}
              title={t("shortcuts.clearSearch", "Clear Search")}
              className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X size={13} />
            </button>
          ) : null}
        </div>

        {!isLoading && searchQuery.trim() ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300">
            {filteredDefinitionCount === 1
              ? t("shortcuts.showingResults", { count: filteredDefinitionCount, query: searchQuery.trim() })
              : t("shortcuts.showingResultsPlural", { count: filteredDefinitionCount, query: searchQuery.trim() })
            }
          </div>
        ) : null}

        {isLoading ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300">
            {t("shortcuts.loading", "Loading shortcut preferences...")}
          </div>
        ) : null}

        {!isLoading && filteredDefinitionCount === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300">
            {t("shortcuts.noResults", "No shortcuts matched your search.")}
          </div>
        ) : null}

        {filteredGroupedDefinitions.map(([category, items]) => (
          <div key={category} className="space-y-2">
            <MutedText className="text-[11px] font-semibold uppercase tracking-wider">
              {t(`shortcuts.categories.${category}`, category)}
            </MutedText>
            <div className="divide-y divide-slate-200/80 overflow-hidden rounded-lg border border-slate-200 bg-white dark:divide-slate-800/80 dark:border-slate-800 dark:bg-slate-900/40">
              {items.map((definition) => {
                const conflicts = conflictMap.get(definition.id) ?? []
                const currentBinding = preferences[definition.id]
                const defaultBinding = DEFAULT_SHORTCUT_PREFERENCES[definition.id]
                const isDefault =
                  shortcutBindingToIdentifier(currentBinding) ===
                  shortcutBindingToIdentifier(defaultBinding)
                const clearLabel = t("shortcuts.clear", "Clear")
                const resetLabel = t("shortcuts.reset", "Reset")

                return (
                  <div
                    key={definition.id}
                    className="px-3.5 py-2.5 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                  >
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <BodyText className="text-sm font-medium">
                            {t(`shortcuts.actions.${definition.id}.label`, definition.label)}
                          </BodyText>
                          <MutedText className="font-mono text-[11px]">
                            {t("shortcuts.defaultLabel", {
                              binding: formatShortcutBinding(defaultBinding).replace(
                                "Unassigned",
                                t("shortcuts.unassigned", "Unassigned")
                              ),
                            })}
                          </MutedText>
                        </div>
                        <MutedText className="text-xs leading-relaxed">
                          {t(`shortcuts.actions.${definition.id}.description`, definition.description)}
                        </MutedText>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <ShortcutBindingInput
                          value={currentBinding}
                          onChange={(nextBinding) => setShortcutBinding(definition.id, nextBinding)}
                          className="w-[132px]"
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={clearLabel}
                          title={clearLabel}
                          className="h-8 w-8 rounded-md p-0 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                          onClick={() => setShortcutBinding(definition.id, null)}
                          disabled={!currentBinding}
                        >
                          <X size={14} />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={resetLabel}
                          title={resetLabel}
                          className="h-8 w-8 rounded-md p-0 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                          onClick={() => resetShortcutBinding(definition.id)}
                          disabled={isDefault}
                        >
                          <RotateCcw size={13} />
                        </Button>
                      </div>
                    </div>
                    {conflicts.length ? (
                      <MutedText className="mt-1.5 text-xs !text-amber-700 dark:!text-amber-300">
                        {t("shortcuts.conflict", {
                          actions: conflicts
                            .map((actionId) =>
                              t(`shortcuts.actions.${actionId}.label`, definitionMap[actionId]?.label ?? actionId)
                            )
                            .join(", "),
                        })}
                      </MutedText>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </section>
    </div>
  )
}
