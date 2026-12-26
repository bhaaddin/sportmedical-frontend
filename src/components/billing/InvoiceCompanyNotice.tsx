/*
 * An invoice names the company that issues it. Without its name, IČO and seat the server refuses the invoice, so the
 * person is told before filling the form in, with the way to fix it. A missing account only takes the QR payment away.
 * When the company cannot be read nothing is said here: the server still refuses, in its own words.
 */
import { Alert, Button } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { COMPANY_SETTINGS_PATH } from '../../api/companySettings';
import { usePermission } from '../../auth/usePermission';
import type { InvoiceCompany } from './invoiceCompany';

export function InvoiceCompanyNotice({ company }: { company: InvoiceCompany }) {
  const navigate = useNavigate();
  const mayFill = usePermission('settings.clinic.manage');
  const blocked = company.missing.length > 0;
  if (!blocked && !company.noAccount) return null;

  return (
    <Alert
      severity={blocked ? 'error' : 'warning'}
      data-testid={blocked ? 'invoice-company-missing' : 'invoice-company-no-account'}
      sx={{ mb: 2, flexWrap: 'wrap' }}
      action={mayFill ? (
        <Button color="inherit" variant="outlined" onClick={() => navigate(COMPANY_SETTINGS_PATH)} sx={{ minHeight: 44 }}>
          {blocked ? 'Doplnit firemní údaje' : 'Doplnit účet'}
        </Button>
      ) : undefined}
    >
      {blocked
        ? <>Fakturu nelze vystavit. Chybí firemní údaje: <strong>{company.missing.join(', ')}</strong>.</>
        : 'Není vyplněný bankovní účet, na faktuře nebude QR platba.'}
      {mayFill ? null : ' Doplní je vedení ordinace v Nastavení → Firma a faktury.'}
    </Alert>
  );
}

export default InvoiceCompanyNotice;
