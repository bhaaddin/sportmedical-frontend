/* The company that issues an invoice: what an invoice cannot go out without, and whether it can carry a QR payment. */
import { useQuery } from '@tanstack/react-query';
import { COMPANY_SETTINGS_QUERY_KEY, companySettingsApi } from '../../api/companySettings';
import type { CompanySettings } from '../../api/companySettings';

/** The same five the server asks for (`CompanyProfileRules.MissingOnInvoice`). */
const REQUIRED: [keyof CompanySettings, string][] = [
  ['legalName', 'název firmy'],
  ['ico', 'IČO'],
  ['address', 'ulice a číslo'],
  ['city', 'obec'],
  ['postalCode', 'PSČ'],
];

export interface InvoiceCompany {
  missing: string[];
  noAccount: boolean;
}

/** Nothing is missing while the company is not known (loading, or it cannot be read): the server still refuses. */
export function invoiceCompanyOf(company: CompanySettings | undefined): InvoiceCompany {
  if (company === undefined) return { missing: [], noAccount: false };
  return {
    missing: REQUIRED.filter(([key]) => String(company[key]).trim() === '').map(([, label]) => label),
    noAccount: company.bankAccount.trim() === '' && company.iban.trim() === '',
  };
}

export function useInvoiceCompany(enabled = true): InvoiceCompany {
  const { data } = useQuery({ queryKey: COMPANY_SETTINGS_QUERY_KEY, queryFn: companySettingsApi.get, enabled, retry: false });
  return invoiceCompanyOf(data);
}
