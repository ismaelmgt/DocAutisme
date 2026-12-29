import { useEffect, useMemo, useState } from 'react';
import {
  APPOINTMENT_PURPOSES,
  APPOINTMENT_PURPOSE_LABELS,
  CONSULTATION_TYPES,
  CONSULTATION_TYPE_LABELS,
  type ConsultationType,
  type DaySlotsDto,
  type SlotDto,
} from '@paps/shared';
import { ApiError } from '../api/client';
import { BOOKING_WINDOW_DAYS, useBook, useSlots } from '../api/hooks';
import {
  capitalizeFirst,
  formatLongDateTime as formatSlot,
  formatShortDateTime as formatShort,
  formatTime,
} from '../format';
import { MonthCalendar } from './MonthCalendar';
import './BookingFlow.css';

interface Props {
  specialistId: string;
  specialistName: string;
  onBooked: () => void;
  onClose: () => void;
}

/** Midi coupe la journée en deux : c'est ainsi qu'on choisit une heure. */
function splitHalves(slots: SlotDto[]) {
  const morning: SlotDto[] = [];
  const afternoon: SlotDto[] = [];
  for (const slot of slots) {
    (new Date(slot.startsAt).getHours() < 13 ? morning : afternoon).push(slot);
  }
  return [
    { label: 'Matin', slots: morning },
    { label: 'Après-midi', slots: afternoon },
  ];
}

/**
 * Prise de rendez-vous, en trois temps : comment, quand, pourquoi.
 *
 * Le mode de consultation n'est pas un détail du créneau mais la première
 * décision : se déplacer au cabinet ou ouvrir une visio n'engage pas la même
 * journée. La grille ne montre ensuite que ce qui correspond.
 */
export function BookingFlow({ specialistId, specialistName, onBooked, onClose }: Props) {
  const { from, to } = useMemo(() => {
    const now = new Date();
    const end = new Date(now.getTime() + BOOKING_WINDOW_DAYS * 86_400_000);
    return { from: now.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
  }, []);

  const { data, isLoading } = useSlots(specialistId, from, to);
  const book = useBook(specialistId);

  const [step, setStep] = useState<'mode' | 'slot' | 'details'>('mode');
  const [mode, setMode] = useState<ConsultationType | null>(null);
  const [dayKey, setDayKey] = useState<string | null>(null);
  const [slot, setSlot] = useState<SlotDto | null>(null);
  const [purpose, setPurpose] = useState<string>('FIRST_ASSESSMENT');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const days = useMemo(() => data?.days ?? [], [data]);

  /** Les modes se déduisent des créneaux réellement libres. */
  const modes = useMemo(() => {
    const seen = new Map<ConsultationType, { count: number; next: string }>();
    for (const day of days) {
      for (const entry of day.slots) {
        const found = seen.get(entry.consultationType);
        if (found) found.count += 1;
        else seen.set(entry.consultationType, { count: 1, next: entry.startsAt });
      }
    }
    return CONSULTATION_TYPES.filter((type) => seen.has(type)).map((type) => ({
      type,
      ...seen.get(type)!,
    }));
  }, [days]);

  const singleMode = modes.length === 1;

  useEffect(() => {
    if (singleMode && !mode) {
      setMode(modes[0].type);
      setStep('slot');
    }
  }, [singleMode, mode, modes]);

  const modeDays = useMemo<DaySlotsDto[]>(() => {
    if (!mode) return [];
    return days
      .map((day) => ({ ...day, slots: day.slots.filter((s) => s.consultationType === mode) }))
      .filter((day) => day.slots.length > 0);
  }, [days, mode]);

  const day = modeDays.find((entry) => entry.date === dayKey) ?? modeDays[0];
  const marks = useMemo(
    () => Object.fromEntries(modeDays.map((entry) => [entry.date, entry.slots.length])),
    [modeDays],
  );

  const submit = () => {
    if (!slot) return;
    setError(null);
    book.mutate(
      {
        startsAt: slot.startsAt,
        consultationType: slot.consultationType,
        purpose,
        note: note.trim() || undefined,
      },
      {
        onSuccess: onBooked,
        onError: (cause) => {
          setError(
            cause instanceof ApiError
              ? cause.message
              : 'La réservation n’a pas abouti. Réessayez.',
          );
          // Le créneau a pu partir pendant l'hésitation.
          setSlot(null);
          setStep('slot');
        },
      },
    );
  };

  const atRoot = step === 'mode' || (singleMode && step === 'slot');

  return (
    <div className="booking" role="dialog" aria-label={`Prendre rendez-vous avec ${specialistName}`}>
      <header className="booking__head">
        <button
          type="button"
          className="booking__back"
          onClick={() => {
            if (step === 'details') setStep('slot');
            else if (step === 'slot' && !singleMode) setStep('mode');
            else onClose();
          }}
          aria-label={atRoot ? 'Fermer' : 'Revenir'}
        >
          {atRoot ? '✕' : '‹'}
        </button>
        <div>
          <h2 className="booking__title">Prendre rendez-vous</h2>
          <p className="booking__sub">{specialistName}</p>
        </div>
      </header>

      {isLoading ? <p className="booking__empty">Chargement des disponibilités…</p> : null}

      {!isLoading && days.length === 0 ? (
        <p className="booking__empty">
          {specialistName} n’a pas publié de disponibilité pour le moment.
        </p>
      ) : null}

      {step === 'mode' && days.length > 0 ? (
        <>
          <p className="booking__question">Comment souhaitez-vous consulter&nbsp;?</p>
          <div className="booking__modes">
            {modes.map((entry) => (
              <button
                key={entry.type}
                type="button"
                className="booking__mode card"
                onClick={() => {
                  setMode(entry.type);
                  setDayKey(null);
                  setSlot(null);
                  setStep('slot');
                }}
              >
                <strong>{CONSULTATION_TYPE_LABELS[entry.type]}</strong>
                <span className="booking__modeNext">
                  {entry.count} créneau{entry.count > 1 ? 'x' : ''} · dès {formatShort(entry.next)}
                </span>
              </button>
            ))}
          </div>
          {data?.autoConfirm ? (
            <p className="booking__instant">Confirmation immédiate</p>
          ) : (
            <p className="booking__pending">
              {specialistName} confirme chaque demande avant de bloquer le créneau.
            </p>
          )}
        </>
      ) : null}

      {step !== 'mode' && mode ? (
        <button
          type="button"
          className={`chip chip--on ${singleMode ? 'chip--static' : ''}`}
          onClick={() => !singleMode && setStep('mode')}
          disabled={singleMode}
        >
          {CONSULTATION_TYPE_LABELS[mode]}
          {singleMode ? null : <span className="booking__change">Modifier</span>}
        </button>
      ) : null}

      {step === 'slot' && day ? (
        <>
          <p className="booking__question">Quel jour&nbsp;?</p>
          <MonthCalendar
            marks={marks}
            selected={day.date}
            onSelect={(key) => {
              setDayKey(key);
              setSlot(null);
            }}
            minDate={from}
            maxDate={to}
          />
          <p className="booking__day">{capitalizeFirst(day.label)}</p>
          {splitHalves(day.slots).map((group) =>
            group.slots.length === 0 ? null : (
              <section key={group.label} className="booking__halves">
                <p className="label">{group.label}</p>
                <div className="booking__slots">
                  {group.slots.map((entry) => (
                    <button
                      key={entry.startsAt}
                      type="button"
                      className={`booking__slot ${
                        slot?.startsAt === entry.startsAt ? 'is-on' : ''
                      }`}
                      onClick={() => setSlot(entry)}
                    >
                      {formatTime(entry.startsAt)}
                    </button>
                  ))}
                </div>
              </section>
            ),
          )}
        </>
      ) : null}

      {step === 'details' && slot ? (
        <>
          <button type="button" className="booking__recap" onClick={() => setStep('slot')}>
            {formatSlot(slot.startsAt)}
            <span className="booking__change">Modifier</span>
          </button>

          <section className="booking__halves">
            <p className="label">Motif</p>
            <div className="booking__slots">
              {APPOINTMENT_PURPOSES.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`chip ${purpose === value ? 'chip--on' : ''}`}
                  onClick={() => setPurpose(value)}
                >
                  {APPOINTMENT_PURPOSE_LABELS[value]}
                </button>
              ))}
            </div>
          </section>

          <section className="booking__halves">
            <label className="label" htmlFor="note">
              Un mot pour le praticien (facultatif)
            </label>
            <textarea
              id="note"
              className="field booking__note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Ce qui vous amène, en deux phrases."
              rows={3}
            />
          </section>
        </>
      ) : null}

      {error ? (
        <p className="booking__error" role="alert">
          {error}
        </p>
      ) : null}

      {days.length > 0 && step !== 'mode' ? (
        <footer className="booking__foot">
          <p className="booking__chosen">
            {slot ? formatSlot(slot.startsAt) : 'Choisissez un créneau'}
          </p>
          <button
            type="button"
            className="btn"
            disabled={!slot || book.isPending}
            onClick={() => (step === 'slot' ? setStep('details') : submit())}
          >
            {step === 'slot'
              ? 'Continuer'
              : data?.autoConfirm
                ? 'Réserver'
                : 'Envoyer la demande'}
          </button>
        </footer>
      ) : null}
    </div>
  );
}
