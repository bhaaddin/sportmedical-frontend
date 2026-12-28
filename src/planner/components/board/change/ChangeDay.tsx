/*
 * One day of "Změnit rezervaci" as a list: the seven days of the week as calendar leaves with their free times counted, then
 * the free times of the chosen day as tiles. It stands in for the "Den" list - and is what a phone shows, where the week
 * board's places would be too small for a finger.
 */
import type { IsoDate } from '../../../model';
import { longDate } from '../../../../components/booking/grid/periodTitle';
import { formatMinutes } from '../../../../components/booking/grid/timeRange';
import { freeCount, placesOn, type FreePlace } from './changeModel';

const NOON = 12 * 60;

export function ChangeDay({
  days, day, places, chosen, loading, names, onDay, onChoose,
}: {
  days: readonly { date: IsoDate; weekName: string; label: string }[];
  day: IsoDate;
  places: readonly FreePlace[];
  chosen: FreePlace | null;
  loading: boolean;
  /** Calendar names, only when places of more than one calendar are offered. */
  names: ReadonlyMap<string, string> | null;
  onDay: (day: IsoDate) => void;
  onChoose: (place: FreePlace) => void;
}) {
  const today = placesOn(places, day);
  const parts = [
    { title: 'Dopoledne', list: today.filter((p) => p.start < NOON) },
    { title: 'Odpoledne', list: today.filter((p) => p.start >= NOON) },
  ].filter((part) => part.list.length > 0);
  return (
    <div className="change-day" data-testid="change-day">
      <div className="change-leaves" role="group" aria-label="Den">
        {days.map((d) => {
          const count = placesOn(places, d.date).length;
          return (
            <button key={d.date} type="button" className={`change-leaf${count === 0 ? ' is-full' : ''}`} aria-pressed={d.date === day} aria-label={`${longDate(d.date, false)}, ${loading ? 'hledám' : freeCount(count)}`} onClick={() => onDay(d.date)}>
              <span>{d.weekName}</span>
              <strong>{Number(d.date.slice(8))}</strong>
              <small>{loading ? '…' : count === 0 ? 'není' : `volno ${count}×`}</small>
            </button>
          );
        })}
      </div>
      <h3>{longDate(day, false)}</h3>
      {parts.map((part) => (
        <div key={part.title} className="change-part">
          <h4>{part.title}</h4>
          <div className="change-tiles">
            {part.list.map((p) => (
              <button key={p.key} type="button" className="change-tile" aria-pressed={p.key === chosen?.key} onClick={() => onChoose(p)}>
                <strong>{formatMinutes(p.start)}</strong>
                {p.original ? <small>původní čas</small> : null}
                {names ? <small>{names.get(p.calendarId)}</small> : null}
              </button>
            ))}
          </div>
        </div>
      ))}
      {parts.length === 0 ? <p className="change-empty">{loading ? 'Hledám volné časy…' : 'V tento den není volno. Vyberte jiný den.'}</p> : null}
    </div>
  );
}
