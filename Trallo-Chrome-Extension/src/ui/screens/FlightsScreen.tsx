import { useState } from 'react'
import { formatDateTime, parseLocalDateTime } from '../../core/dates'
import { money, parseAmount } from '../../core/format'
import type { FlightItem, FlightLeg, Layover } from '../../core/types/items'
import { useTrip } from '../../state/useTrip'
import { GhostButton, LinkButton, PrimaryButton, IconButton } from '../components/Buttons'
import { Badge } from '../components/Cards'
import { Field, FormRow, TextArea, TextInput } from '../components/Form'
import { SavedList, SavedRow } from '../components/SavedList'
import { CloseIcon, DollarIcon, LinkIcon, PlusIcon, SaveIcon, UndoIcon } from '../components/icons'
import { useCurrentTabUrl, useDirtyForm } from '../hooks'
import { ModuleShell, UseCurrentUrl } from './ModuleShell'

const MAX_FLIGHT_LEGS = 3

type FlightForm = {
  link: string
  cost: string
  departureLegs: FlightLeg[]
  returnLegs: FlightLeg[]
  departAirport: string
  arriveAirport: string
  layovers: Layover[]
  departTime: string
  arriveTime: string
  notes: string
}

const blankLeg = (): FlightLeg => ({
  airlineFlight: '',
  departAirport: '',
  arriveAirport: '',
  departTime: '',
  arriveTime: '',
})

function legDateErrors(leg: FlightLeg) {
  const depart = leg.departTime ? parseLocalDateTime(leg.departTime) : null
  const arrive = leg.arriveTime ? parseLocalDateTime(leg.arriveTime) : null
  return {
    depart:
      leg.departTime && !depart ? 'Enter a valid date and time.' : undefined,
    arrive:
      leg.arriveTime && !arrive
        ? 'Enter a valid date and time.'
        : depart && arrive && arrive <= depart
          ? 'Arrival must be after departure.'
          : undefined,
  }
}

const blankForm = (): FlightForm => ({
  link: '',
  cost: '',
  departureLegs: [blankLeg()],
  returnLegs: [blankLeg()],
  departAirport: '',
  arriveAirport: '',
  layovers: [],
  departTime: '',
  arriveTime: '',
  notes: '',
})

function fromItem(item: FlightItem): FlightForm {
  return {
    link: item.link ?? '',
    cost: item.cost === undefined ? '' : String(item.cost),
    departureLegs: item.departureLegs?.length
      ? item.departureLegs
      : [{
          ...blankLeg(),
          airlineFlight: item.airlineFlight ?? '',
          departAirport: item.departAirport ?? '',
          arriveAirport: item.arriveAirport ?? '',
          departTime: item.departTime ?? '',
          arriveTime: item.arriveTime ?? '',
        }],
    returnLegs: item.returnLegs ?? [],
    departAirport: item.departAirport ?? '',
    arriveAirport: item.arriveAirport ?? '',
    layovers: item.layovers ?? [],
    departTime: item.departTime ?? '',
    arriveTime: item.arriveTime ?? '',
    notes: item.notes ?? '',
  }
}

function stopLabel(flight: FlightItem): string {
  const stops = flight.departureLegs?.length
    ? flight.departureLegs.length - 1
    : flight.layovers.length
  return stops === 0 ? 'Nonstop' : `${stops} stop${stops === 1 ? '' : 's'}`
}

function FlightLegFields({
  direction,
  legs,
  touched,
  requiredFirstLeg,
  onChange,
}: {
  direction: string
  legs: FlightLeg[]
  touched: boolean
  requiredFirstLeg: boolean
  onChange: (legs: FlightLeg[]) => void
}) {
  const updateLeg = (index: number, patch: Partial<FlightLeg>) =>
    onChange(legs.map((leg, i) => (i === index ? { ...leg, ...patch } : leg)))

  return (
    <>
      {legs.map((leg, index) => {
        const id = `${direction.toLowerCase()}-leg-${index + 1}`
        const required = requiredFirstLeg && index === 0
        const flightError =
          required && !leg.airlineFlight.trim() ? 'This field is required' : undefined
        const dateErrors = legDateErrors(leg)
        return (
          <div className="flight-leg" key={id}>
            <div className="section__label">Leg {index + 1}</div>
            {index > 0 ? (
              <Field label={`Layover Length before Leg ${index + 1}`} htmlFor={`${id}-layover`}>
                <TextInput
                  id={`${id}-layover`}
                  value={legs[index - 1].layoverLength ?? ''}
                  onChange={(v) => updateLeg(index - 1, { layoverLength: v })}
                  placeholder="e.g. 1h 30m"
                />
              </Field>
            ) : null}
            <Field
              label={`Leg ${index + 1}: Airline & Flight #`}
              htmlFor={`${id}-flight`}
              required={required}
              error={touched ? flightError : undefined}
            >
              <TextInput
                id={`${id}-flight`}
                value={leg.airlineFlight}
                onChange={(v) => updateLeg(index, { airlineFlight: v })}
                placeholder="ANA NH 007"
                invalid={touched && !!flightError}
                required={required}
              />
            </Field>
            <FormRow>
              <Field label="Departing Airport" htmlFor={`${id}-from`}>
                <TextInput
                  id={`${id}-from`}
                  value={leg.departAirport}
                  onChange={(v) => updateLeg(index, { departAirport: v })}
                  placeholder="SFO – San Francisco"
                />
              </Field>
              <Field label="Arriving Airport" htmlFor={`${id}-to`}>
                <TextInput
                  id={`${id}-to`}
                  value={leg.arriveAirport}
                  onChange={(v) => updateLeg(index, { arriveAirport: v })}
                  placeholder="HND – Tokyo Haneda"
                />
              </Field>
            </FormRow>
            <FormRow>
              <Field
                label="Departing Date & Time (Local)"
                htmlFor={`${id}-depart`}
                error={touched ? dateErrors.depart : undefined}
              >
                <TextInput
                  id={`${id}-depart`}
                  type="datetime-local"
                  value={leg.departTime}
                  onChange={(v) => updateLeg(index, { departTime: v })}
                  invalid={touched && !!dateErrors.depart}
                />
              </Field>
              <Field
                label="Arrival Date & Time (Local)"
                htmlFor={`${id}-arrive`}
                error={touched ? dateErrors.arrive : undefined}
              >
                <TextInput
                  id={`${id}-arrive`}
                  type="datetime-local"
                  value={leg.arriveTime}
                  onChange={(v) => updateLeg(index, { arriveTime: v })}
                  invalid={touched && !!dateErrors.arrive}
                />
              </Field>
            </FormRow>
            {index > 0 ? (
              <IconButton
                label={`Remove ${direction.toLowerCase()} leg ${index + 1}`}
                danger
                onClick={() => onChange(legs.filter((_, i) => i !== index))}
              >
                <CloseIcon size={14} />
              </IconButton>
            ) : null}
          </div>
        )
      })}
      {legs.length < MAX_FLIGHT_LEGS ? (
        <LinkButton onClick={() => onChange([...legs, blankLeg()])}>
          <PlusIcon size={12} /> Add another leg
        </LinkButton>
      ) : null}
    </>
  )
}

export function FlightsScreen() {
  const { state, actions, items, activeTrip } = useTrip()
  const [editingId, setEditingId] = useState<string>()
  const [baseline, setBaseline] = useState<FlightForm>(blankForm)
  const [form, setForm] = useState<FlightForm>(blankForm)
  const [returningEnabled, setReturningEnabled] = useState(true)
  const [touched, setTouched] = useState(false)
  const currentUrl = useCurrentTabUrl()

  useDirtyForm('Flights', form, baseline)

  const set = <K extends keyof FlightForm>(key: K, value: FlightForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }))

  const costError = form.cost.trim() ? undefined : 'This field is required'
  const linkError = form.link.trim() ? undefined : 'This field is required'

  const reset = () => {
    const blank = blankForm()
    setForm(blank)
    setBaseline(blankForm())
    setEditingId(undefined)
    setReturningEnabled(true)
    setTouched(false)
  }

  const startEdit = (item: FlightItem) => {
    const next = fromItem(item)
    setForm(next)
    setBaseline(next)
    setEditingId(item.rowId)
    setReturningEnabled(next.returnLegs.length > 0)
    setTouched(false)
  }

  const save = () => {
    setTouched(true)
    const legs = [...form.departureLegs, ...(returningEnabled ? form.returnLegs : [])]
    const invalidDates = legs.some((leg) => {
      const errors = legDateErrors(leg)
      return !!errors.depart || !!errors.arrive
    })
    if (
      costError ||
      linkError ||
      !form.departureLegs[0]?.airlineFlight.trim() ||
      form.departureLegs.length > MAX_FLIGHT_LEGS ||
      (returningEnabled && form.returnLegs.length > MAX_FLIGHT_LEGS) ||
      invalidDates
    ) return
    const first = form.departureLegs[0] ?? blankLeg()
    const payload = {
      tab: 'Flights' as const,
      link: form.link.trim() || undefined,
      airlineFlight: first.airlineFlight.trim(),
      cost: parseAmount(form.cost),
      departAirport: first.departAirport.trim() || undefined,
      arriveAirport: first.arriveAirport.trim() || undefined,
      layovers: form.layovers,
      departTime: first.departTime || undefined,
      arriveTime: first.arriveTime || undefined,
      departureLegs: form.departureLegs,
      returnLegs: returningEnabled ? form.returnLegs : [],
      notes: form.notes.trim() || undefined,
    }
    const done = editingId
      ? actions.updateItem('Flights', editingId, payload)
      : actions.addItem(payload)
    void done.then(reset)
  }

  return (
    <ModuleShell
      title="Flights"
      below={
        <SavedList label="Saved flights" count={items.Flights.length} empty="No flights saved yet.">
          {items.Flights.map((flight) => (
            <SavedRow
              key={flight.rowId}
              title={flight.airlineFlight || 'Untitled flight'}
              badges={[
                flight.cost !== undefined ? money(flight.cost, activeTrip?.currency) : '',
                stopLabel(flight),
                flight.returnLegs?.length ? 'Round trip' : '',
              ].filter(Boolean)}
              lines={[
                [flight.departAirport, flight.arriveAirport].filter(Boolean).join(' → '),
                [formatDateTime(flight.departTime), formatDateTime(flight.arriveTime)]
                  .filter(Boolean)
                  .join('  →  '),
                flight.returnLegs?.length
                  ? `Return: ${flight.returnLegs.map((leg) => leg.airlineFlight).filter(Boolean).join(' → ')}`
                  : '',
                flight.notes,
              ]}
              link={flight.link}
              onEdit={() => startEdit(flight)}
              onDelete={() => void actions.deleteItem('Flights', flight.rowId)}
            />
          ))}
        </SavedList>
      }
    >
      {editingId ? <Badge tone="green">Editing a saved flight</Badge> : null}

      <FormRow>
        <Field
          label="Total Price ($)"
          htmlFor="flight-cost"
          required
          error={touched ? costError : undefined}
        >
          <TextInput
            id="flight-cost"
            value={form.cost}
            onChange={(v) => set('cost', v)}
            placeholder="1284"
            inputMode="decimal"
            icon={<DollarIcon size={14} />}
            invalid={touched && !!costError}
            required
          />
        </Field>
        <Field
          label="URL"
          htmlFor="flight-url"
          required
          error={touched ? linkError : undefined}
          action={
            currentUrl.available ? (
              <UseCurrentUrl onPick={() => void currentUrl.fetch().then((u) => u && set('link', u))} />
            ) : undefined
          }
        >
          <TextInput
            id="flight-url"
            type="url"
            value={form.link}
            onChange={(v) => set('link', v)}
            placeholder="https://www.google.com/travel/flights…"
            icon={<LinkIcon size={14} />}
            invalid={touched && !!linkError}
            required
          />
        </Field>
      </FormRow>

      <div className="section__label">Departure Flight</div>
      <FlightLegFields
        direction="Departure"
        legs={form.departureLegs}
        touched={touched}
        requiredFirstLeg
        onChange={(legs) => set('departureLegs', legs)}
      />

      {returningEnabled ? (
        <>
          <div className="section__label" style={{ display: 'flex', justifyContent: 'space-between' }}>
            Returning Flight
            <IconButton
              label="Close returning flight section"
              onClick={() => {
                setReturningEnabled(false)
                set('returnLegs', [])
              }}
            >
              <CloseIcon size={14} />
            </IconButton>
          </div>
          <FlightLegFields
            direction="Return"
            legs={form.returnLegs}
            touched={touched}
            requiredFirstLeg={false}
            onChange={(legs) => set('returnLegs', legs)}
          />
        </>
      ) : (
        <LinkButton
          onClick={() => {
            setReturningEnabled(true)
            set('returnLegs', [blankLeg()])
          }}
        >
          <PlusIcon size={12} /> Add returning flight
        </LinkButton>
      )}

      <Field label="Notes" htmlFor="flight-notes">
        <TextArea
          id="flight-notes"
          value={form.notes}
          onChange={(v) => set('notes', v)}
          placeholder="Transfers, baggage, seat choices…"
        />
      </Field>

      <div className="buttonstack">
        <PrimaryButton block icon={<SaveIcon size={15} />} onClick={save} disabled={state.busy}>
          {state.busy ? 'Saving…' : editingId ? 'Update in Sheets' : 'Save to Sheets'}
        </PrimaryButton>
        <GhostButton
          block
          icon={editingId ? <CloseIcon size={15} /> : <UndoIcon size={15} />}
          onClick={reset}
          disabled={state.busy}
        >
          {editingId ? 'Cancel Edit' : 'Clear Form'}
        </GhostButton>
      </div>

      {!editingId ? (
        <p className="field__hint" style={{ textAlign: 'center' }}>
          <PlusIcon size={11} /> Saved flights land in the Flights tab of your trip sheet.
        </p>
      ) : null}
    </ModuleShell>
  )
}
