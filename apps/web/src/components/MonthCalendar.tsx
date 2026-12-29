import { useMemo, useState } from 'react';
import './MonthCalendar.css';

interface Props {
  /** Nombre de créneaux par jour, indexé par clé AAAA-MM-JJ. */
  marks: Record<string, number>;
  selected: string | null;
  onSelect: (dateKey: string) => void;
  minDate: string;
  maxDate: string;
}

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

const pad = (value: number) => String(value).padStart(2, '0');
const monthOf = (dateKey: string) => dateKey.slice(0, 7);

function shiftMonth(month: string, delta: number): string {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7)) - 1 + delta;
  return `${year + Math.floor(index / 12)}-${pad((((index % 12) + 12) % 12) + 1)}`;
}

function monthLabel(month: string): string {
  const date = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1);
  return date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Grille de sept colonnes, semaine commençant lundi. */
function buildGrid(month: string): (string | null)[] {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7)) - 1;
  const lead = (new Date(year, index, 1).getDay() + 6) % 7;
  const length = new Date(year, index + 1, 0).getDate();

  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= length; day += 1) cells.push(`${year}-${pad(index + 1)}-${pad(day)}`);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/**
 * Calendrier mensuel.
 *
 * Une liste de jours dit « voici les quinze prochains » ; un mois affiché d'un
 * bloc dit « quand puis-je ». Les clés restent des chaînes AAAA-MM-JJ : aucune
 * conversion de fuseau ne vient décaler une case.
 */
export function MonthCalendar({ marks, selected, onSelect, minDate, maxDate }: Props) {
  const firstMarked = useMemo(() => Object.keys(marks).sort()[0] ?? null, [marks]);
  const [cursor, setCursor] = useState(() => monthOf(selected ?? firstMarked ?? minDate));

  const canPrev = cursor > monthOf(minDate);
  const canNext = cursor < monthOf(maxDate);
  const cells = useMemo(() => buildGrid(cursor), [cursor]);
  const today = todayKey();

  return (
    <div className="calendar card">
      <div className="calendar__head">
        <button
          type="button"
          className="calendar__nav"
          onClick={() => canPrev && setCursor(shiftMonth(cursor, -1))}
          disabled={!canPrev}
          aria-label="Mois précédent"
        >
          ‹
        </button>
        <strong className="calendar__month">{monthLabel(cursor)}</strong>
        <button
          type="button"
          className="calendar__nav"
          onClick={() => canNext && setCursor(shiftMonth(cursor, 1))}
          disabled={!canNext}
          aria-label="Mois suivant"
        >
          ›
        </button>
      </div>

      <div className="calendar__weekdays" aria-hidden="true">
        {WEEKDAYS.map((letter, index) => (
          <span key={index}>{letter}</span>
        ))}
      </div>

      <div className="calendar__grid">
        {cells.map((key, index) => {
          if (!key) return <span key={`void-${index}`} className="calendar__cell" />;

          const count = marks[key] ?? 0;
          const open = count > 0;
          const on = key === selected;

          return (
            <button
              key={key}
              type="button"
              className={`calendar__cell calendar__day ${on ? 'is-on' : ''} ${
                !on && key === today ? 'is-today' : ''
              }`}
              onClick={() => open && onSelect(key)}
              disabled={!open}
              aria-pressed={on}
              aria-label={`${key}${open ? `, ${count} créneaux` : ', aucun créneau'}`}
            >
              <span className="calendar__number">{Number(key.slice(8))}</span>
              <span
                className={`calendar__dot ${open ? 'is-open' : ''} ${
                  open && count >= 5 ? 'is-full' : ''
                }`}
              />
            </button>
          );
        })}
      </div>

      <p className="calendar__legend">
        <span className="calendar__dot is-open" /> Quelques créneaux
        <span className="calendar__dot is-full" /> Large choix
      </p>
    </div>
  );
}
