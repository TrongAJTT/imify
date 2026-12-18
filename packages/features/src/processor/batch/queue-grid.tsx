import React from "react";
import { Inbox } from "lucide-react";
import { SortableContext, rectSortingStrategy } from "@dnd-kit/sortable";
import { EmptyStateCard } from "@imify/ui";
import { useTranslation } from "@imify/i18n";
import { SortableQueueItem } from "../../shared/sortable-queue-item";
import type { BatchQueueItem } from "./types";
import { QueueItemCard } from "./queue-item-card";

interface BatchQueueGridProps {
  queue: BatchQueueItem[];
  isRunning: boolean;
  onRemoveItem: (id: string) => void;
}

export function BatchQueueGrid({
  queue,
  isRunning,
  onRemoveItem,
}: BatchQueueGridProps) {
  const { t } = useTranslation("processor");
  return (
    <SortableContext
      items={queue.map((i) => i.id)}
      strategy={rectSortingStrategy}
    >
      <div className="mt-6 grid gap-3 grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {queue.map((item) => (
          <SortableQueueItem key={item.id} id={item.id} disabled={isRunning}>
            <QueueItemCard
              item={item}
              isRunning={isRunning}
              onRemove={onRemoveItem}
            />
          </SortableQueueItem>
        ))}
        {queue.length === 0 ? (
          <EmptyStateCard
            icon={<Inbox size={40} />}
            title={t("noFilesInQueue")}
            dashed
            className="col-span-full py-12"
          />
        ) : null}
      </div>
    </SortableContext>
  );
}
