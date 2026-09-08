"use client";

// Adapted from afairgiant/MediKeep@0638d50,
// frontend/src/components/shared/EmptyState.jsx.
// Licensed under Apache-2.0; modified for Bharath Reports.
//
// Changes: TypeScript; removed prop-types; removed actionButton-only-in-emoji
// restriction (action renders for the icon variant too); colour from the
// Bharath Reports plum theme instead of grey.
import { Paper, Card, Center, Stack, Title, Text, type MantineRadius } from "@mantine/core";
import { IconAlertTriangle, type Icon as TablerIconType } from "@tabler/icons-react";

export interface EmptyStateProps {
  /** Tabler icon component (icon variant). */
  icon?: TablerIconType;
  /** Emoji string (emoji variant). Takes precedence over icon. */
  emoji?: string;
  title: string;
  /** Static message; takes precedence over filteredMessage/noDataMessage. */
  message?: string;
  hasActiveFilters?: boolean;
  filteredMessage?: string;
  noDataMessage?: string;
  /** Optional action rendered when no filters are active. */
  actionButton?: React.ReactNode;
  radius?: MantineRadius;
}

export default function EmptyState({
  icon: Icon,
  emoji,
  title,
  message,
  hasActiveFilters = false,
  filteredMessage,
  noDataMessage,
  actionButton,
  radius = "lg",
}: EmptyStateProps) {
  const displayMessage = message || (hasActiveFilters ? filteredMessage : noDataMessage);
  const isEmojiVariant = Boolean(emoji);
  const Wrapper = isEmojiVariant ? Card : Paper;
  const wrapperProps = isEmojiVariant
    ? { withBorder: true, p: "xl", radius }
    : { shadow: "sm", p: "xl", radius };

  const renderVisual = () => {
    if (isEmojiVariant) {
      return <Text size="3rem">{emoji}</Text>;
    }
    const IconComponent = Icon || IconAlertTriangle;
    return <IconComponent size={64} stroke={1} color="var(--mantine-color-plum-5)" />;
  };

  if (isEmojiVariant) {
    return (
      <Wrapper {...wrapperProps}>
        <Stack align="center" gap="md" role="status" aria-live="polite">
          {renderVisual()}
          <Text size="xl" fw={600}>
            {title}
          </Text>
          {displayMessage && (
            <Text ta="center" c="dimmed">
              {displayMessage}
            </Text>
          )}
          {!hasActiveFilters && actionButton}
        </Stack>
      </Wrapper>
    );
  }

  return (
    <Wrapper {...wrapperProps}>
      <Center py="xl">
        <Stack align="center" gap="md" role="status" aria-live="polite">
          {renderVisual()}
          <Stack align="center" gap="xs">
            <Title order={3}>{title}</Title>
            {displayMessage && (
              <Text c="dimmed" ta="center">
                {displayMessage}
              </Text>
            )}
          </Stack>
          {!hasActiveFilters && actionButton}
        </Stack>
      </Center>
    </Wrapper>
  );
}
