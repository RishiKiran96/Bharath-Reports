import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import EmptyState from "@/components/ui/EmptyState";
import LoadingState from "@/components/ui/LoadingState";
import PageHeader from "@/components/ui/PageHeader";
import { renderWithProviders } from "../render";
import { IconActivity } from "@tabler/icons-react";

describe("EmptyState (adapted from MediKeep shared/EmptyState)", () => {
  it("renders the icon variant with a title and no-data message", () => {
    renderWithProviders(
      <EmptyState
        icon={IconActivity}
        title="No allergies found"
        hasActiveFilters={false}
        noDataMessage="Add your first record."
      />
    );
    expect(screen.getByText("No allergies found")).toBeInTheDocument();
    expect(screen.getByText("Add your first record.")).toBeInTheDocument();
  });

  it("prefers the filtered message when filters are active", () => {
    renderWithProviders(
      <EmptyState
        title="No matches"
        hasActiveFilters
        filteredMessage="Adjust your search."
        noDataMessage="Add your first record."
      />
    );
    expect(screen.getByText("Adjust your search.")).toBeInTheDocument();
    expect(screen.queryByText("Add your first record.")).not.toBeInTheDocument();
  });

  it("renders the emoji variant and hides the action when filters are active", () => {
    renderWithProviders(
      <EmptyState
        emoji="🧪"
        title="No lab results"
        hasActiveFilters
        filteredMessage="Try again."
        actionButton={<button>Add result</button>}
      />
    );
    expect(screen.getByText("🧪")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add result" })).not.toBeInTheDocument();
  });
});

describe("LoadingState (adapted from MediKeep shared/MedicalPageLoading)", () => {
  it("renders the message and hint", () => {
    renderWithProviders(<LoadingState message="Loading records" hint="One moment" />);
    expect(screen.getByText("Loading records")).toBeInTheDocument();
    expect(screen.getByText("One moment")).toBeInTheDocument();
  });
});

describe("PageHeader (adapted from MediKeep layout/PageHeader)", () => {
  it("renders title, icon and actions", () => {
    renderWithProviders(
      <PageHeader title="Reports" icon={IconActivity} actions={<button>Export</button>} />
    );
    expect(screen.getByRole("heading", { name: /Reports/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();
  });
});
