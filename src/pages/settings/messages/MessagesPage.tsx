/* ══════════════════════════════════════════════════════════════
   KOMUNIKACE  (route: /nastaveni/zpravy)

   Everything the clinic says by e-mail on one screen, by category: appointments and validity reminders (each with its own
   designer), registration, clubs, the clinic's own messages,
   the calendar file and reminder, and how the mail is sent. It replaces three screens (Šablony, E-mail, Připomínky); their
   old addresses redirect here.
   ══════════════════════════════════════════════════════════════ */
import { useMemo, useState } from 'react';
import { Alert, Button, Chip, Snackbar, Stack } from '@mui/material';
import { Add } from '@mui/icons-material';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { emailTemplatesApi } from '../../../api/emailTemplates';
import type { EmailTemplate } from '../../../api/emailTemplates';
import { validityApi } from '../../../api/validity';
import { usePermission } from '../../../auth/usePermission';
import { errorText } from '../../../components/booking/errorText';
import { TARGET_SX } from '../../../ui/shelf';
import { SettingsScreen } from '../SettingsFrame';
import { SettingsBoard } from '../SettingsBoard';
import { bookingEmailLink, bookingKindOf } from '../bookingEmails/bookingKinds';
import { CalendarReminders } from './CalendarReminders';
import { CommunicationTabs } from './CommunicationTabs';
import { LayoutEditor } from './LayoutEditor';
import { AutoRows, CustomRows, GroupLabel, Row, TEMPLATES_KEY } from './MessageRows';
import { NOT_DEPLOYED_TEXT, customOnly, groupBuiltIn, isNotDeployed } from './messagesModel';
import { SelfServiceSwitch } from './SelfServiceSwitch';
import { PauseSwitch } from './PauseSwitch';
import { SendingStatus } from './SendingStatus';
import { TemplateEditor } from './TemplateEditor';

/** `undefined` = closed, `null` = a new custom message, a template = edit it. */
type Editing = EmailTemplate | null | undefined;

export default function MessagesPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const maySettings = usePermission('settings.clinic.manage');
  const mayMessages = usePermission('communication.manage');
  const [editing, setEditing] = useState<Editing>(undefined);
  const [toast, setToast] = useState<string | null>(null);

  const listQuery = useQuery({ queryKey: TEMPLATES_KEY, queryFn: emailTemplatesApi.list, retry: false, enabled: mayMessages });
  const templates = useMemo(() => listQuery.data ?? [], [listQuery.data]);
  const { bookings, portal, patients, clubs } = groupBuiltIn(templates);
  const custom = customOnly(templates);
  const builtInCount = bookings.length + portal.length + patients.length + clubs.length;
  const reminders = useQuery({ queryKey: ['validity', 'settings'], queryFn: validityApi.settings, retry: false, enabled: mayMessages });
  const notDeployed = listQuery.isError && isNotDeployed(listQuery.error);
  const failure = listQuery.isError && !notDeployed ? errorText(listQuery.error, t) : false;
  /** A designed e-mail opens in its designer, any other one in the plain editor. */
  const onDesign = (template: EmailTemplate) => {
    const kind = bookingKindOf(template.code);
    if (kind === undefined) setEditing(template); else void navigate(bookingEmailLink(kind));
  };
  const ready = !listQuery.isPending && !listQuery.isError;

  return (
    <SettingsScreen
      title="Komunikace"
      subtitle="E-maily, které ordinace posílá pacientům a klubům: zapnout, upravit nebo napsat vlastní"
      aside={false}
    >
      {mayMessages ? <CommunicationTabs /> : null}
      <Stack spacing={3}>
      {mayMessages ? <PauseSwitch onToast={setToast} /> : null}
      {notDeployed ? <Alert severity="info">{NOT_DEPLOYED_TEXT}</Alert> : null}

      {notDeployed || !mayMessages ? null : (
      <SettingsBoard
        id="auto-messages"
        title="Které e-maily posílat automaticky"
        hint="Odesílají se samy při rezervaci, přesunu nebo zrušení"
        padding={0}
        count={ready ? builtInCount : undefined}
        loading={listQuery.isPending}
        error={failure}
        onRetry={() => { void listQuery.refetch(); }}
        empty={ready && builtInCount === 0}
        emptyState={{ text: 'Zatím tu nejsou žádné zprávy.' }}
      >
        <div role="list" aria-label="Automatické zprávy">
          {bookings.length > 0 ? <GroupLabel>E-maily rezervace</GroupLabel> : null}
          <AutoRows templates={bookings} onEdit={onDesign} onToast={setToast} />
          <GroupLabel>Připomínky platnosti prohlídek</GroupLabel>
          <Row
            title="Konec platnosti prohlídky"
            line="Před koncem platnosti, v den konce, po konci a kontrola po pauze"
            chips={reminders.data !== undefined ? <Chip size="small" variant="outlined" color={reminders.data.enabled ? 'primary' : 'default'} label={reminders.data.enabled ? 'zapnuto' : 'vypnuto'} /> : null}
          >
            <Button variant="outlined" onClick={() => { void navigate('/nastaveni/platnost-prohlidek'); }} sx={TARGET_SX} aria-label="Upravit: Konec platnosti prohlídky">Upravit</Button>
          </Row>
          {patients.length > 0 ? <GroupLabel>Registrace a přístupy</GroupLabel> : null}
          <AutoRows templates={patients} onEdit={setEditing} onToast={setToast} />
          {portal.length > 0 ? <GroupLabel>E-maily portálu</GroupLabel> : null}
          <AutoRows templates={portal} onEdit={onDesign} onToast={setToast} />
          {clubs.length > 0 ? <GroupLabel>E-maily klubům</GroupLabel> : null}
          <AutoRows templates={clubs} onEdit={onDesign} onToast={setToast} />
        </div>
      </SettingsBoard>
      )}

      {notDeployed || !mayMessages ? null : (
      <SettingsBoard
        id="custom-messages"
        title="Vlastní zprávy"
        hint="Zprávy, které si napíšete sami a pošlete z karty pacienta nebo klubu"
        padding={0}
        count={ready ? custom.length : undefined}
        loading={listQuery.isPending}
        error={failure}
        empty={ready && custom.length === 0}
        emptyState={{ text: 'Zatím žádná vlastní zpráva. Napište třeba oznámení o posunu dne nebo vzkaz hráčům.' }}
        controls={(
          <Button variant="contained" startIcon={<Add />} onClick={() => setEditing(null)} sx={TARGET_SX}>Nová zpráva</Button>
        )}
      >
        <div role="list" aria-label="Vlastní zprávy">
          <CustomRows templates={custom} onEdit={setEditing} onToast={setToast} />
        </div>
      </SettingsBoard>
      )}

      {notDeployed || !mayMessages ? null : (
      <SettingsBoard id="email-layout" title="Hlavička a patička" hint="Začátek a konec ostatních e-mailů. E-maily rezervace, e-maily klubům a připomínky platnosti mají vlastní vzhled.">
        <LayoutEditor onToast={setToast} />
      </SettingsBoard>
      )}

      {notDeployed || !mayMessages ? null : (
      <SettingsBoard id="email-self-service" title="Změna termínu pacientem" hint="Zda si pacient termín sám přesune nebo zruší z e-mailu a v portálu">
        <SelfServiceSwitch onToast={setToast} />
      </SettingsBoard>
      )}

      <SettingsBoard id="calendar-reminders" title="Kalendář a připomínky" hint="Kdy zazvoní kalendář a kdy odejde připomínka">
        <CalendarReminders onToast={setToast} alarms={mayMessages && !notDeployed} />
      </SettingsBoard>

      {maySettings ? (
        <SettingsBoard id="sending" title="Odesílání" hint="Odkud e-maily odcházejí a jestli to funguje">
          <SendingStatus />
        </SettingsBoard>
      ) : null}
      </Stack>

      {editing !== undefined ? (
        <TemplateEditor
          key={editing?.code ?? 'new'}
          template={editing}
          onClose={() => setEditing(undefined)}
          onToast={setToast}
        />
      ) : null}

      <Snackbar
        open={toast !== null}
        autoHideDuration={4000}
        onClose={() => setToast(null)}
        message={toast ?? ''}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
    </SettingsScreen>
  );
}
