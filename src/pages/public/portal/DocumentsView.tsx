/* The documents the clinic released, and what was billed. */

import { Box, Button, Typography } from '@mui/material';
import { portalDocumentUrl } from '../../../api/patientPortal';
import type { PortalDocument, PortalInvoice } from '../../../api/patientPortal';
import { ARCHIVO, czk } from '../../../components/public/brand';
import { ghostSx } from '../../../components/public/kit';
import { Pill, Quiet, Row, Section, plainList } from './parts';
import { shortDay } from './portalText';

export function DocumentsCard({ token, person, documents }: { token: string; person: string | null; documents: PortalDocument[] }) {
  return (
    <Section id="portal-documents" title="Zprávy a posudky">
      {documents.length === 0 ? (
        <Quiet>Zatím tu nejsou žádné dokumenty. Jakmile vám je ordinace uvolní, objeví se zde.</Quiet>
      ) : (
        <Box component="ul" sx={plainList}>
          {documents.map((document) => (
            <Row
              key={document.id}
              action={(
                <Button
                  component="a"
                  href={portalDocumentUrl(token, document.id, person)}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="outlined"
                  aria-label={`Otevřít dokument ${document.title}`}
                  sx={ghostSx(44)}
                >
                  Otevřít
                </Button>
              )}
            >
              <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{document.title}</Typography>
              <Quiet>Zpřístupněno {shortDay(document.issuedAtUtc)}</Quiet>
            </Row>
          ))}
        </Box>
      )}
    </Section>
  );
}

export function InvoicesCard({ invoices }: { invoices: PortalInvoice[] }) {
  return (
    <Section id="portal-invoices" title="Doklady">
      {invoices.length === 0 ? <Quiet>Zatím tu nejsou žádné doklady.</Quiet> : (
        <Box component="ul" sx={plainList}>
          {invoices.map((invoice, index) => {
            const unpaid = invoice.remainingCzk > 0;
            return (
              <Row
                key={invoice.number || `inv-${index}`}
                action={(
                  <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 0.5 }}>
                    <Typography sx={{ fontFamily: ARCHIVO, fontWeight: 800 }}>{czk(invoice.totalCzk) ?? ''}</Typography>
                    <Pill tone={unpaid ? 'soon' : 'ok'}>
                      {!unpaid ? 'Zaplaceno' : invoice.remainingCzk < invoice.totalCzk ? `Zbývá ${czk(invoice.remainingCzk)}` : 'Nezaplaceno'}
                    </Pill>
                  </Box>
                )}
              >
                <Typography sx={{ fontWeight: 600 }}>{invoice.number}</Typography>
                <Quiet>Vystaveno {shortDay(invoice.issuedAtUtc)}{unpaid ? ` · splatnost ${shortDay(invoice.dueAtUtc)}` : ''}</Quiet>
              </Row>
            );
          })}
        </Box>
      )}
    </Section>
  );
}
