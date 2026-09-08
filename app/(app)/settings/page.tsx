"use client";

// Settings (VF4/VF5/VF6): family management (rename, invite, member roles,
// authorization revoke), app language, account deletion lifecycle, feedback.
import { useCallback, useEffect, useState } from "react";
import {
  Stack,
  Paper,
  Group,
  Text,
  Title,
  Button,
  TextInput,
  Select,
  ActionIcon,
  Badge,
  Alert,
  Divider,
  Modal,
} from "@mantine/core";
import { IconUsers, IconTrash, IconPencil, IconCopy, IconShieldCheck } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import PageHeader from "@/components/ui/PageHeader";
import LoadingState from "@/components/ui/LoadingState";
import LanguageSwitcher from "@/components/ui/LanguageSwitcher";
import {
  listMyFamilies,
  listFamilyMembers,
  renameFamily,
  inviteMember,
  changeMemberRole,
  removeMember,
  revokePersonAuthorization,
  listPersonAuthorizations,
  type InviteRole,
} from "@/lib/data/families";
import { listPersons } from "@/lib/data/persons";
import { listMyMemberships } from "@/lib/data/families";
import {
  requestAccountDeletion,
  cancelAccountDeletion,
  getDeletionStatus,
} from "@/lib/data/account";
import { isIndianMobile, normalizePhone } from "@/lib/data/auth";
import { describeError } from "@/lib/data/errors";
import type { Family, FamilyMembership, PersonAuthorization } from "@/lib/domain/types";

type ConfirmationAction =
  | { kind: "remove-member"; memberUserId: string }
  | { kind: "revoke-authorization"; personId: string; authorizedUserId: string }
  | { kind: "delete-account" };

export default function SettingsPage() {
  const { t } = useTranslation(["settings", "common", "nav"]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [families, setFamilies] = useState<Family[]>([]);
  const [members, setMembers] = useState<FamilyMembership[]>([]);
  const [myMemberships, setMyMemberships] = useState<FamilyMembership[]>([]);
  const [persons, setPersons] = useState<Record<string, PersonAuthorization[]>>({});
  const [invitePhone, setInvitePhone] = useState("");
  const [inviteRole, setInviteRole] = useState<InviteRole>("member");
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [deletionStatus, setDeletionStatus] = useState<Awaited<ReturnType<typeof getDeletionStatus>>>(null);
  const [renaming, setRenaming] = useState(false);
  const [newFamilyName, setNewFamilyName] = useState("");
  const [confirmation, setConfirmation] = useState<ConfirmationAction | null>(null);
  const [confirming, setConfirming] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [fam, mine, people] = await Promise.all([
        listMyFamilies(),
        listMyMemberships(),
        listPersons(),
      ]);
      // First family (V1 single-family) drives the management UI.
      const targetFamily = fam[0];
      const mems = targetFamily ? await listFamilyMembers(targetFamily.id) : [];
      const targetRole = targetFamily
        ? mine.find((membership) => membership.family_id === targetFamily.id)?.role
        : null;
      const mayManageFamily = targetRole === "owner" || targetRole === "manager";
      const authorizationEntries = mayManageFamily
        ? await Promise.all(
            people.map(async (person) => [person.id, await listPersonAuthorizations(person.id)] as const)
          )
        : [];
      const authz = Object.fromEntries(authorizationEntries.filter(([, rows]) => rows.length > 0));

      setFamilies(fam);
      setMyMemberships(mine);
      setMembers(mems);
      setPersons(authz);
      setDeletionStatus(await getDeletionStatus());
    } catch (err) {
      setError(t(describeError(err).key));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    (async () => {
      await reload();
    })();
  }, [reload]);

  const family = families[0];
  const myRole = myMemberships.find((m) => m.family_id === family?.id)?.role ?? null;
  const isOwner = myRole === "owner";
  const isManager = myRole === "owner" || myRole === "manager";

  const handleRename = async () => {
    if (!family || !newFamilyName.trim()) return;
    try {
      await renameFamily(family.id, newFamilyName.trim());
      await reload();
      setRenaming(false);
      setNewFamilyName("");
    } catch (err) {
      setError(t(describeError(err).key));
    }
  };

  const handleInvite = async () => {
    if (!family || !isIndianMobile(invitePhone)) return;
    try {
      const token = await inviteMember(family.id, normalizePhone(invitePhone), inviteRole, "");
      setInviteToken(token);
      setInvitePhone("");
    } catch (err) {
      setError(t(describeError(err).key));
    }
  };

  const handleRoleChange = async (memberUserId: string, role: InviteRole) => {
    if (!family) return;
    try {
      await changeMemberRole(family.id, memberUserId, role);
      await reload();
    } catch (err) {
      setError(t(describeError(err).key));
    }
  };

  const handleRemoveMember = async (memberUserId: string) => {
    if (!family) return;
    try {
      await removeMember(family.id, memberUserId);
      await reload();
    } catch (err) {
      setError(t(describeError(err).key));
    }
  };

  const handleRevokeAuth = async (personId: string, authorizedUserId: string) => {
    try {
      await revokePersonAuthorization(personId, authorizedUserId);
      await reload();
    } catch (err) {
      setError(t(describeError(err).key));
    }
  };

  const handleDeleteAccount = async () => {
    try {
      await requestAccountDeletion();
      await reload();
    } catch (err) {
      setError(t(describeError(err).key));
    }
  };

  const handleCancelDeletion = async () => {
    try {
      await cancelAccountDeletion();
      setDeletionStatus(null);
    } catch (err) {
      setError(t(describeError(err).key));
    }
  };

  const handleConfirmation = async () => {
    if (!confirmation) return;
    setConfirming(true);
    try {
      if (confirmation.kind === "remove-member") {
        await handleRemoveMember(confirmation.memberUserId);
      } else if (confirmation.kind === "revoke-authorization") {
        await handleRevokeAuth(confirmation.personId, confirmation.authorizedUserId);
      } else {
        await handleDeleteAccount();
      }
      setConfirmation(null);
    } finally {
      setConfirming(false);
    }
  };

  if (loading && families.length === 0) return <LoadingState message={t("common:loading")} />;

  const deletionActive = Boolean(deletionStatus && ["requested", "processing", "data_purged"].includes(deletionStatus.status));
  const deletionMessage = deletionStatus?.status === "data_purged"
    ? t("settings:deletionComplete")
    : t("settings:deletionActive");
  const confirmationTitle = confirmation?.kind === "delete-account"
    ? t("settings:deleteAccount")
    : confirmation?.kind === "remove-member"
      ? t("settings:removeMember")
      : t("settings:revokeAccess");
  const confirmationBody = confirmation?.kind === "delete-account"
    ? t("settings:deleteAccountBody")
    : confirmation?.kind === "remove-member"
      ? t("settings:removeMemberBody")
      : t("settings:revokeAccessBody");

  return (
    <Stack gap="lg">
      <PageHeader title={t("settings:title")} icon={IconUsers} />

      {error && <Alert color="red">{error}</Alert>}
      {notice && <Alert color="teal">{notice}</Alert>}
      {deletionActive && (
        <Alert color="red" icon={<IconShieldCheck size={16} />}>
          {deletionMessage}
        </Alert>
      )}

      {/* Family & access */}
      <Paper withBorder p="lg" radius="xl">
        <Title order={4} mb="md">
          {t("settings:familySection")}
        </Title>
        {family ? (
          <Stack gap="md">
            <Group justify="space-between">
              <Group gap="sm">
                <Text fw={600}>{family.name}</Text>
                <ActionIcon variant="subtle" color="plum" aria-label={t("settings:renameFamily")} onClick={() => setRenaming((v) => !v)}>
                  <IconPencil size={16} />
                </ActionIcon>
              </Group>
              <Badge color="plum" variant="light">
                {isOwner ? "Owner" : isManager ? "Manager" : "Member"}
              </Badge>
            </Group>

            {renaming && (
              <Group gap="sm">
                <TextInput value={newFamilyName} onChange={(e) => setNewFamilyName(e.currentTarget.value)} placeholder={family.name} />
                <Button size="xs" onClick={() => void handleRename()}>
                  {t("settings:renameFamily")}
                </Button>
              </Group>
            )}

            <Divider />

            <Text fw={600} size="sm">
              {t("settings:members")}
            </Text>
            {members.length === 0 ? (
              <Text size="sm" c="dimmed">
                {t("settings:noMembers")}
              </Text>
            ) : (
              <Stack gap="xs">
                {members.map((m) => (
                  <Group key={m.id} justify="space-between" p="xs" style={{ borderRadius: 10, background: "var(--mantine-color-plum-1)" }}>
                    <Group gap="sm">
                      <Text size="sm" fw={500}>
                        {m.display_name || m.user_id.slice(0, 8)}
                      </Text>
                      <Badge size="xs" variant="light" color={m.role === "owner" ? "plum" : m.role === "manager" ? "teal" : "gray"}>
                        {m.role}
                      </Badge>
                    </Group>
                    {isOwner && m.role !== "owner" && (
                      <Group gap={4}>
                        {m.role === "member" ? (
                          <Button size="xs" variant="light" onClick={() => void handleRoleChange(m.user_id, "manager")}>
                            {t("settings:promote")}
                          </Button>
                        ) : (
                          <Button size="xs" variant="light" onClick={() => void handleRoleChange(m.user_id, "member")}>
                            {t("settings:demote")}
                          </Button>
                        )}
                        <ActionIcon color="red" variant="subtle" aria-label={t("settings:removeMember")} onClick={() => setConfirmation({ kind: "remove-member", memberUserId: m.user_id })}>
                          <IconTrash size={16} />
                        </ActionIcon>
                      </Group>
                    )}
                  </Group>
                ))}
              </Stack>
            )}

            {isManager && (
              <Divider />
            )}
            {isManager && (
              <Stack gap="sm">
                <Text fw={600} size="sm">
                  {t("settings:inviteMember")}
                </Text>
                <Group grow>
                  <TextInput
                    label={t("settings:invitePhone")}
                    placeholder="+91 98765 43210"
                    value={invitePhone}
                    onChange={(e) => setInvitePhone(e.currentTarget.value)}
                    inputMode="tel"
                  />
                  <Select label={t("settings:inviteRole")} value={inviteRole} data={[{ value: "member", label: "Member" }, { value: "manager", label: "Manager" }]} onChange={(v) => setInviteRole((v as InviteRole) ?? "member")} />
                  <Button mt={26} disabled={!isIndianMobile(invitePhone) || deletionActive} onClick={() => void handleInvite()}>
                    {t("settings:sendInvite")}
                  </Button>
                </Group>
                {inviteToken && (
                  <Alert color="plum">
                    <Group justify="space-between">
                      <Text size="xs" style={{ wordBreak: "break-all" }}>
                        {t("settings:inviteLink")}: /login?invite={inviteToken}
                      </Text>
                      <ActionIcon
                        variant="light"
                        color="plum"
                        aria-label="copy"
                        onClick={() => {
                          void (async () => {
                            try {
                              await navigator.clipboard.writeText(`${window.location.origin}/login?invite=${inviteToken}`);
                              setNotice(t("settings:copied"));
                            } catch {
                              setError(t("common:errors.unknown"));
                            }
                          })();
                        }}
                      >
                        <IconCopy size={16} />
                      </ActionIcon>
                    </Group>
                  </Alert>
                )}
                <Text size="xs" c="dimmed">
                  {t("settings:inviteSentNote")}
                </Text>
              </Stack>
            )}

            {/* Person authorization revokes */}
            {isManager && Object.entries(persons).length > 0 && (
              <>
                <Divider />
                <Text fw={600} size="sm">
                  {t("settings:authorizedTo")}
                </Text>
                {Object.entries(persons).flatMap(([personId, rows]) =>
                  rows.map((a) => (
                    <Group key={`${personId}-${a.authorized_user_id}`} justify="space-between" p="xs" style={{ borderRadius: 10, background: "var(--mantine-color-plum-1)" }}>
                      <Text size="sm">
                        {personId.slice(0, 8)} → {a.authorized_user_id.slice(0, 8)}
                      </Text>
                      <Button size="xs" color="red" variant="light" onClick={() => setConfirmation({ kind: "revoke-authorization", personId, authorizedUserId: a.authorized_user_id })}>
                        {t("settings:revokeAccess")}
                      </Button>
                    </Group>
                  ))
                )}
              </>
            )}
          </Stack>
        ) : (
          <Text size="sm" c="dimmed">
            {t("settings:noMembers")}
          </Text>
        )}
      </Paper>

      {/* Account */}
      <Paper withBorder p="lg" radius="xl">
        <Title order={4} mb="md">
          {t("settings:accountSection")}
        </Title>
        <Stack gap="md">
          <Group justify="space-between">
            <Text size="sm">{t("settings:language")}</Text>
            <LanguageSwitcher />
          </Group>
          <Divider />
          <Group justify="space-between">
            <Stack gap={2}>
              <Text size="sm" fw={500}>
                {t("settings:deleteAccount")}
              </Text>
              <Text size="xs" c="dimmed">
                {t("settings:deleteAccountBody")}
              </Text>
            </Stack>
            {deletionStatus?.status === "requested" || deletionStatus?.status === "failed" ? (
              <Button color="teal" variant="light" onClick={() => void handleCancelDeletion()}>
                {t("settings:cancelDeletion")}
              </Button>
            ) : (
              <Button color="red" variant="light" disabled={deletionActive} onClick={() => setConfirmation({ kind: "delete-account" })}>
                {t("settings:deleteAccount")}
              </Button>
            )}
          </Group>
          {deletionStatus?.status === "requested" && (
            <Alert color="teal">{t("settings:deleteRequested")}</Alert>
          )}
        </Stack>
      </Paper>

      <Modal
        opened={confirmation !== null}
        onClose={() => !confirming && setConfirmation(null)}
        title={confirmationTitle}
        centered
      >
        <Stack gap="md">
          <Text size="sm">{confirmationBody}</Text>
          <Group justify="flex-end">
            <Button variant="default" disabled={confirming} onClick={() => setConfirmation(null)}>
              {t("common:actions.cancel")}
            </Button>
            <Button color="red" loading={confirming} onClick={() => void handleConfirmation()}>
              {t("common:actions.confirm")}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
