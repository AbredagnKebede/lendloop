"use client";

import { useAuth } from "@clerk/nextjs";
import { usePreloadedQuery, useQuery, type Preloaded } from "convex/react";
import { useState } from "react";
import { CATEGORIES, CATEGORY_LABELS, CONDITION_LABELS } from "@shared/categories";
import type { Category } from "@shared/categories";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { EmptyState, LoadingBlock, StatusBadge, TrustedBadge } from "./feedback";
import { RequestDialog, ToolFormDialog } from "./forms";
import { SignInCta } from "./shell";

function CategoryFilter({
  value,
  onChange,
}: {
  value: Category | "all";
  onChange: (value: Category | "all") => void;
}) {
  const options: { id: Category | "all"; label: string }[] = [
    { id: "all", label: "All" },
    ...CATEGORIES.map((category) => ({ id: category, label: CATEGORY_LABELS[category] })),
  ];
  return (
    <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={value === option.id}
          className={`rounded-full px-3 py-1.5 text-sm ${
            value === option.id ? "bg-ink text-white" : "bg-white text-ink"
          }`}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function PublicList({ tools }: { tools: { name: string; category: Category }[] | undefined }) {
  const [category, setCategory] = useState<Category | "all">("all");
  const visible =
    tools?.filter((tool) => category === "all" || tool.category === category) ?? [];

  return (
    <section className="mt-10" aria-labelledby="available-tools">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="available-tools" className="font-serif text-3xl">
            Available tools
          </h2>
          <p className="mt-1 text-sm text-mist">Names and categories only. Sign in to see who has them.</p>
        </div>
        <CategoryFilter value={category} onChange={setCategory} />
      </div>
      <div className="mt-6">
        {tools === undefined ? (
          <LoadingBlock label="Loading tools" />
        ) : visible.length === 0 ? (
          <EmptyState
            title={tools.length === 0 ? "Nothing listed yet" : "No tools in this category"}
            body={
              tools.length === 0
                ? "When neighbors add tools, they show up here without any owner details."
                : "Try another category."
            }
            action={tools.length === 0 ? <SignInCta>Sign in to lend or borrow</SignInCta> : undefined}
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {visible.map((tool) => (
              <li key={`${tool.category}-${tool.name}`} className="card">
                <h3 className="font-serif text-xl">{tool.name}</h3>
                <p className="mt-2 text-sm text-mist">{CATEGORY_LABELS[tool.category]}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export function PublicCatalog({
  preloaded,
}: {
  preloaded: Preloaded<typeof api.tools.listPublic> | null;
}) {
  if (preloaded) return <PreloadedPublicCatalog preloaded={preloaded} />;
  return <LivePublicCatalog />;
}

function PreloadedPublicCatalog({
  preloaded,
}: {
  preloaded: Preloaded<typeof api.tools.listPublic>;
}) {
  const tools = usePreloadedQuery(preloaded);
  return <PublicList tools={tools} />;
}

function LivePublicCatalog() {
  const tools = useQuery(api.tools.listPublic, {});
  return <PublicList tools={tools} />;
}

export function Board() {
  const { isLoaded, isSignedIn } = useAuth();
  const [category, setCategory] = useState<Category | "all">("all");
  const tools = useQuery(api.tools.listBoard, isLoaded && isSignedIn ? {} : "skip");
  const visible = tools?.filter((tool) => category === "all" || tool.category === category);
  const [listingOpen, setListingOpen] = useState(false);
  const [request, setRequest] = useState<{ id: Id<"tools">; name: string } | null>(null);

  if (!isLoaded || (isSignedIn && tools === undefined)) {
    return <LoadingBlock label="Loading the board" />;
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-4xl">The board</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-mist">
            See what is free, reserved, out, or overdue. Ask for a date range and the lender decides.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setListingOpen(true)}>
          List a tool
        </button>
      </div>
      <div className="mt-6">
        <CategoryFilter value={category} onChange={setCategory} />
      </div>
      <div className="mt-6">
        {visible && visible.length === 0 ? (
          <EmptyState
            title="No tools in this category"
            body="Try another category, or list something you are willing to lend."
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {visible?.map((tool) => (
              <li key={tool.id} className="card flex flex-col">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-serif text-2xl">{tool.name}</h2>
                  <StatusBadge status={tool.availability} />
                </div>
                <p className="mt-2 text-sm text-mist">
                  {CATEGORY_LABELS[tool.category]} · {CONDITION_LABELS[tool.condition]}
                </p>
                <p className="mt-3 text-sm leading-6">{tool.description}</p>
                <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                  <span>{tool.ownerName}</span>
                  {tool.trustedLender ? <TrustedBadge /> : null}
                </p>
                <div className="mt-4">
                  {tool.isMine ? (
                    <p className="text-sm text-mist">This is your listing.</p>
                  ) : (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => setRequest({ id: tool.id, name: tool.name })}
                    >
                      Request this tool
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <ToolFormDialog
        key={listingOpen ? "new-listing" : "closed"}
        open={listingOpen}
        onClose={() => setListingOpen(false)}
      />
      {request ? (
        <RequestDialog
          open
          toolId={request.id}
          toolName={request.name}
          onClose={() => setRequest(null)}
        />
      ) : null}
    </div>
  );
}
