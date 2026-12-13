"use client";

import { SidebarSimple } from "@phosphor-icons/react/ssr";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { SkipLink } from "@/components/shell/app-chrome";
import { cn } from "@/components/ui/cn";
import { Tooltip } from "@/components/ui/tooltip";
import { useQueue } from "./queue-context";
import { QueuePane } from "./queue-pane";

export function QueueFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const onTicket = pathname.startsWith("/tickets/");
  const { collapsed, setCollapsed } = useQueue();
  const hideQueue = onTicket && collapsed;

  return (
    <div className="lg:flex lg:min-h-app lg:flex-col lg:pt-2 lg:pr-2 lg:pb-2 xl:relative xl:h-app">
      <SkipLink href="#ticket">Skip to ticket</SkipLink>
      <div
        data-testid="work-panel"
        className="lg:flex-1 lg:overflow-clip lg:rounded-lg lg:border lg:border-line lg:bg-surface lg:shadow-xs xl:relative xl:flex xl:min-h-0 xl:overflow-hidden"
      >
        <div
          className={cn(
            "border-line xl:block xl:w-queue xl:shrink-0 xl:border-r 2xl:w-queue-wide",
            onTicket ? "hidden" : "block",
            hideQueue && "xl:hidden",
          )}
        >
          <QueuePane onTicketRoute={onTicket} />
        </div>
        {hideQueue ? (
          <div className="hidden shrink-0 border-line border-r bg-surface p-1 xl:block">
            <Tooltip content="Show queue" shortcut="[" side="bottom">
              <button
                type="button"
                aria-label="Show queue"
                aria-expanded={false}
                aria-keyshortcuts="["
                onClick={() => setCollapsed(false)}
                className="color-motion inline-flex size-control items-center justify-center rounded-md text-icon hover:bg-surface-hover hover:text-fg"
              >
                <SidebarSimple size={16} aria-hidden="true" />
              </button>
            </Tooltip>
          </div>
        ) : null}
        <div
          id="ticket"
          tabIndex={-1}
          data-detail-scroll
          className={cn(
            "relative min-w-0 outline-none lg:bg-surface xl:h-full xl:flex-1 xl:overflow-y-auto",
            onTicket ? "block" : "hidden xl:block",
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
