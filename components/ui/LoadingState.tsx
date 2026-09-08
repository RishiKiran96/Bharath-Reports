"use client";

// Adapted from afairgiant/MediKeep@0638d50,
// frontend/src/components/shared/MedicalPageLoading.jsx.
// Licensed under Apache-2.0; modified for Bharath Reports.
//
// Changes: TypeScript; removed prop-types; plum loader colour.
import { Container, Center, Stack, Loader, Text } from "@mantine/core";

export interface LoadingStateProps {
  message?: string;
  hint?: string;
}

export default function LoadingState({ message = "Loading…", hint }: LoadingStateProps) {
  return (
    <Container size="xl" py="md">
      <Center h={200} role="status" aria-live="polite">
        <Stack align="center" gap="xs">
          <Loader size="lg" color="plum" aria-hidden="true" />
          <Text>{message}</Text>
          {hint && (
            <Text size="sm" c="dimmed">
              {hint}
            </Text>
          )}
        </Stack>
      </Center>
    </Container>
  );
}
