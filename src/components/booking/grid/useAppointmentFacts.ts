/*
 * What the desk reads about one booking in the calendar: the owner's `hoverFields`, worded once - for the small card under the
 * mouse (`AppointmentHoverCard`) and for the window a click opens (`BookingWindow`).
 */
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { patientsApi } from "../../../api/patients";
import { activitiesApi } from "../../../api/activities";
import { statusName, type DayAppointment } from "../../../api/bookingContracts";
import { formatPragueDate } from "../../../utils/time";
import { clubLine } from "./clubLine";
import { GRID_TEXT } from "./gridText";
import { shownPrice } from "./appointmentPrice";

/** What the card shows when the server sent no hover-field choice of its own. */
const DEFAULT_HOVER_FIELDS = [
  "patientName", "activity", "price", "registrationStatus", "questionnaire", "status", "phone", "email", "paperwork",
];

/** A paperwork gap code → the words the desk reads. */
const PAPERWORK_REASON_LABEL: Record<string, string> = {
  questionnaire_missing: "chybí dotazník",
  questionnaire_expired: "dotazník propadlý — nový souhlas",
  report_missing: "chybí výpis",
  registration_incomplete: "nedokončená registrace",
  consent_missing: "chybí souhlasy",
  document_missing: "chybí požadovaný dokument",
};
const paperworkReasonLabel = (code: string): string =>
  PAPERWORK_REASON_LABEL[code] ?? code;

/**
 * The questionnaire's own status, read from the paperwork gaps — so the desk
 * sees "vyplněn / chybí / propadlý" distinctly, not folded into one Podklady line.
 * `null` when the server could not judge (no paperwork answer for this patient).
 */
const questionnaireStatus = (
  paperwork: { ready: boolean; missing: string[] } | null | undefined,
): string | null => {
  if (!paperwork) return null;
  if (paperwork.missing.includes("questionnaire_expired")) return "propadlý — nový souhlas";
  if (paperwork.missing.includes("questionnaire_missing")) return "chybí";
  return "vyplněn";
};

/** The patient's registration standing, in words rather than the raw code. */
const REGISTRATION_STATUS_LABELS: Record<string, string> = {
  Active: "Registrovaný",
  Registered: "Registrovaný",
  Provisional: "Předběžná registrace",
  PreRegistered: "Předběžná registrace",
  Draft: "Rozepsaná registrace",
  Incomplete: "Nedokončená registrace",
  Archived: "Archivovaný",
};

export interface AppointmentFact {
  key: string;
  label: string;
  val: string | null;
  note: string | null;
}

export function useAppointmentFacts(appointment: DayAppointment, calendarName: string | undefined, fields: readonly string[]): {
  rows: AppointmentFact[];
  /** The patient's own fields are still being read. */
  loading: boolean;
  /** The patient could not be read: a missing line then says nothing about the patient. */
  unread: boolean;
} {
  const { t } = useTranslation();

  const chosenFields = fields && fields.length > 0 ? fields : DEFAULT_HOVER_FIELDS;
  /* The price is on every card whatever the owner picked (10. 10. 2026: "ceny
     doplnit všude") - in the owner's place when they chose it, last otherwise. */
  const activeFields = chosenFields.includes("price") ? chosenFields : [...chosenFields, "price"];

  /* A walk-in or event has no patient on the books — its name and phone ride on
     the row, so there is nothing to fetch and the empty id must not be queried. */
  const hasPatient =
    appointment.patientId !== "" &&
    appointment.patientId !== "00000000-0000-0000-0000-000000000000";

  const needsPatient = hasPatient && activeFields.some((f) =>
    f === "patientName" || f === "phone" || f === "birthDate"
    || f === "email" || f === "registrationStatus",
  );

  const patientQuery = useQuery({
    queryKey: ["patient", appointment.patientId],
    queryFn: () => patientsApi.getById(appointment.patientId),
    enabled: needsPatient,
    staleTime: 5 * 60 * 1000,
  });

  /* The price (Etapa 12, "ceny všude"): the agreed figure on the row, else the
     list price the row carries, else the činnost's catalogue price - the one
     cached list answers that for every booking on screen. The catalogue is
     fetched only when the row brings no price of its own. */
  const rowHasPrice = appointment.agreedPriceCzk != null || appointment.listPriceCzk != null;
  const activitiesQuery = useQuery({
    queryKey: ["activities"],
    queryFn: () => activitiesApi.list(),
    enabled: !rowHasPrice,
    staleTime: 5 * 60 * 1000,
  });
  const activityPrice = activitiesQuery.data?.activities.find(
    (a) => a.id === appointment.activityId,
  )?.priceCzk ?? null;
  const price = shownPrice(appointment, activityPrice);

  const patient = patientQuery.data;
  const statusLabel = (() => {
    const name = statusName(appointment.status);
    return name ? t(`booking.status.${name}`) : t("booking.status.unknown");
  })();

  const value = (key: string): string | null => {
    switch (key) {
      case "patientName":
        if (!hasPatient) {
          return appointment.patientName?.trim() || null;
        }
        return patient
          ? (patient.fullName || `${patient.firstName} ${patient.lastName}`.trim())
          : null;
      case "phone":
        if (!hasPatient) {
          return appointment.unregisteredPhone?.trim() || null;
        }
        return patient?.phone?.trim() || null;
      case "email":
        return (hasPatient ? patient?.email : appointment.unregisteredEmail)?.trim() || null;
      case "registrationStatus":
        if (!hasPatient) {
          return "Neregistrovaný";
        }
        return patient?.status
          ? (REGISTRATION_STATUS_LABELS[patient.status] ?? patient.status)
          : null;
      case "birthDate":
        return patient?.dateOfBirth ? formatPragueDate(patient.dateOfBirth) : null;
      case "activity":
        return appointment.activityName || null;
      case "price":
        /* Always a line, "bez ceny" included: a missing figure is a fact the desk
           acts on (fill the price list), not a blank to overlook. */
        return price.text;
      case "service":
        return calendarName || null;
      case "status":
        return statusLabel;
      case "paperwork":
        return appointment.paperwork
          ? appointment.paperwork.ready
            ? t("booking.paperwork.ready")
            : appointment.paperwork.missing.length > 0
              ? appointment.paperwork.missing.map(paperworkReasonLabel).join(" · ")
              : t("booking.paperwork.line")
          : null;
      case "questionnaire":
        return questionnaireStatus(appointment.paperwork);
      default:
        return null;
    }
  };

  const labelFor = (key: string): string => {
    switch (key) {
      case "patientName": return "Pacient";
      case "phone": return "Telefon";
      case "email": return "E-mail";
      case "birthDate": return "Narozen(a)";
      case "activity": return "Činnost";
      case "price": return "Cena";
      case "service": return "Služba";
      case "registrationStatus": return "Registrace";
      case "questionnaire": return "Dotazník";
      case "status": return "Stav objednávky";
      case "paperwork": return "Podklady";
      default: return key;
    }
  };

  const rows: AppointmentFact[] = activeFields
    .map((key) => ({
      key,
      label: labelFor(key),
      val: value(key),
      /* The one line under the price when the desk changed it: "upraveno (ceník 1 600 Kč)". */
      note: key === "price" ? price.caption : null,
    }))
    .filter((r) => r.val !== null);
  /* A club booking says so whatever fields the owner picked: the partner and its discount. */
  const club = clubLine(appointment.partnerName, appointment.clubDiscountPercent);
  if (club !== null) rows.unshift({ key: "club", label: GRID_TEXT.clubLine, val: club, note: null });

  return { rows, loading: needsPatient && patientQuery.isPending, unread: needsPatient && patientQuery.isError };
}
