/*
 * A rendered e-mail, shown the way the recipient gets it. The body is a whole branded HTML document written by the clinic
 * (or by us) with sample or real values, so it goes into a sandboxed iframe: no script, no form, no navigation.
 * With `onMarkClick` the frame is same-origin (still no script inside) so a click on an element marked `data-missing`
 * can be heard from here.
 */
import { useCallback } from 'react';
import { Box } from '@mui/material';

interface Props {
  html: string;
  title?: string;
  height?: number | string;
  dark?: boolean;
  onMarkClick?: (mark: string) => void;
}

export function HtmlPreview({ html, title = 'Náhled e-mailu', height = 360, dark = false, onMarkClick }: Props) {
  const listen = useCallback(
    (frame: HTMLIFrameElement) => {
      const doc = frame.contentDocument;
      if (doc === null || onMarkClick === undefined) return;
      doc.addEventListener('click', (event) => {
        const mark = (event.target as Element | null)?.closest?.('[data-missing]');
        if (mark != null) {
          event.preventDefault();
          onMarkClick(mark.getAttribute('data-missing') ?? '');
        }
      });
    },
    [onMarkClick],
  );
  return (
    <Box
      component="iframe"
      title={title}
      srcDoc={html}
      sandbox={onMarkClick === undefined ? '' : 'allow-same-origin'}
      onLoad={(e: React.SyntheticEvent<HTMLIFrameElement>) => listen(e.currentTarget)}
      sx={{ display: 'block', width: '100%', height, border: '1px solid', borderColor: 'divider', borderRadius: 1, bgcolor: dark ? '#000C17' : 'common.white' }}
    />
  );
}
