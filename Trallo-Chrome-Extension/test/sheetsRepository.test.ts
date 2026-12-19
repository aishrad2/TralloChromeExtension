import { beforeEach, describe, expect, it } from 'vitest'
import { SheetsTripRepository } from '../src/services/SheetsTripRepository'
import type { GoogleApiClient } from '../src/services/GoogleApiClient'
import type { Trip } from '../src/core/types/trip'
import { indexHeaders, toRow } from '../src/core/sheets/mappers'
import { READ_WIDTH, TAB_SPECS } from '../src/core/sheets/schema'
import type { FlightLeg } from '../src/core/types/items'

type Call = { url: string; options: { method?: string; query?: unknown; body?: unknown } }

const TRIP: Trip = {
  id: 'trip_1',
  sheetFileId: 'file_1',
  sheetName: 'Trallo – Spring Break',
  name: 'Spring Break',
  cities: ['Kyoto, Japan'],
  startDate: '2026-03-15',
  endDate: '2026-03-22',
  travelers: [],
  budget: 4000,
  currency: 'USD',
  isActive: true,
  createdAt: '',
  lastSyncedAt: '',
  lastModifiedTime: '',
}

/**
 * The Flights tab as a person might leave it: an extra column of their own in
 * the middle, and the rows sorted so positions no longer match insert order.
 */
const MANAGED_FLIGHT_HEADERS = TAB_SPECS.Flights.fields.map((field) => field.header)
const FLIGHT_HEADERS = [
  ...MANAGED_FLIGHT_HEADERS.slice(0, 3),
  'Who booked it',
  ...MANAGED_FLIGHT_HEADERS.slice(3),
]

const leg = (airlineFlight: string, patch: Partial<FlightLeg> = {}): FlightLeg => ({
  airlineFlight,
  departAirport: '',
  arriveAirport: '',
  departTime: '',
  arriveTime: '',
  ...patch,
})

function flightRow(item: Record<string, unknown>, bookedBy = '') {
  const row = toRow(
    TAB_SPECS.Flights,
    item,
    indexHeaders(MANAGED_FLIGHT_HEADERS),
    MANAGED_FLIGHT_HEADERS.length,
  )
  return [...row.slice(0, 3), bookedBy, ...row.slice(3)]
}

const FLIGHT_ROWS = [
  FLIGHT_HEADERS,
  flightRow(
    { rowId: 'fl_zzz', cost: 980, departureLegs: [leg('JL 002', { departAirport: 'SFO', arriveAirport: 'HND' })] },
    'Sam',
  ),
  flightRow(
    {
      rowId: 'fl_aaa',
      cost: 1284,
      departureLegs: [leg('ANA NH 007', { departAirport: 'SFO', arriveAirport: 'HND' })],
      returnLegs: [leg('JL 002')],
      notes: 'Window',
    },
    'Alexis',
  ),
]

class FakeApi {
  readonly calls: Call[] = []
  flightRows: unknown[][] = FLIGHT_ROWS.map((r) => [...r])

  async request(url: string, options: Call['options'] = {}): Promise<unknown> {
    this.calls.push({ url, options })

    if (url.includes('/values/') && url.includes('Flights')) {
      return { values: this.flightRows }
    }
    if (url.includes('/values:batchUpdate')) {
      return { totalUpdatedCells: 1 }
    }
    if (url.includes(':batchUpdate')) {
      return { replies: [] }
    }
    if (url.includes('fields=sheets.properties') || options.query) {
      const query = options.query as { fields?: string } | undefined
      if (query?.fields === 'sheets.properties(sheetId,title)') {
        return { sheets: [{ properties: { sheetId: 1, title: 'Flights' } }] }
      }
    }
    return {}
  }

  lastBody(match: string): Record<string, unknown> {
    const call = [...this.calls].reverse().find((c) => c.url.includes(match) && c.options.body)
    if (!call) throw new Error(`no call matching ${match}`)
    return call.options.body as Record<string, unknown>
  }
}

let api: FakeApi
let repo: SheetsTripRepository

beforeEach(() => {
  api = new FakeApi()
  repo = new SheetsTripRepository(api as unknown as GoogleApiClient)
  repo.prime([TRIP])
})

describe('updating a row by id', () => {
  it('finds the row wherever the sort left it and writes only what changed', async () => {
    const saved = await repo.updateRowById(TRIP.id, 'Flights', 'fl_aaa', { cost: 1100 })
    expect(saved.rowId).toBe('fl_aaa')

    const body = api.lastBody('/values:batchUpdate') as {
      valueInputOption: string
      data: { range: string; values: unknown[][] }[]
    }
    expect(body.valueInputOption).toBe('RAW')
    // fl_aaa is the second data row, so row 3; Cost ($) stays in column C.
    expect(body.data).toEqual([{ range: "'Flights'!C3", values: [[1100]] }])
  })

  it('keeps fields it was not asked to change', async () => {
    const saved = (await repo.updateRowById(TRIP.id, 'Flights', 'fl_aaa', {
      notes: 'Aisle',
    })) as { airlineFlight: string; cost?: number; notes?: string }
    expect(saved.airlineFlight).toBe('ANA NH 007')
    expect(saved.cost).toBe(1284)
    expect(saved.notes).toBe('Aisle')
  })

  it('refuses to guess when the row is gone', async () => {
    await expect(repo.updateRowById(TRIP.id, 'Flights', 'fl_missing', {})).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })
})

describe('deleting a row by id', () => {
  it('deletes the row the id points at, not a fixed position', async () => {
    await repo.deleteRowById(TRIP.id, 'Flights', 'fl_zzz')
    const body = api.lastBody(':batchUpdate') as {
      requests: { deleteDimension: { range: { startIndex: number; endIndex: number } } }[]
    }
    // fl_zzz is the first data row: sheet row 2, zero-based index 1.
    expect(body.requests[0].deleteDimension.range).toMatchObject({ startIndex: 1, endIndex: 2 })
  })
})

describe('reading a tab', () => {
  it('reads the full Flights header row past column Z', async () => {
    await repo.validateHeaders(TRIP.id)
    const request = api.calls.find((call) => call.url.includes('/values:batchGet'))
    const ranges = (request?.options.query as { ranges: string[] }).ranges
    expect(READ_WIDTH).toBe('AP')
    expect(ranges).toContain(`'Flights'!A1:${READ_WIDTH}1`)
  })

  it('parses rows through the header row, extra columns and all', async () => {
    const flights = await repo.readTab(TRIP.id, 'Flights')
    expect(flights.map((f) => f.rowId)).toEqual(['fl_zzz', 'fl_aaa'])
    expect(flights[1].cost).toBe(1284)
    expect(flights[1].departureLegs?.[0].airlineFlight).toBe('ANA NH 007')
    expect(flights[1].returnLegs?.[0].airlineFlight).toBe('JL 002')
  })

  it('gives a hand-typed row an id and writes that id back', async () => {
    api.flightRows.push(flightRow({ departureLegs: [leg('Hand-typed')] }))

    const flights = await repo.readTab(TRIP.id, 'Flights')
    const added = flights.find((f) => f.airlineFlight === 'Hand-typed')!
    expect(added.rowId).toMatch(/^fl_/)

    const body = api.lastBody('/values:batchUpdate') as {
      data: { range: string; values: unknown[][] }[]
    }
    expect(body.data).toEqual([{ range: "'Flights'!A4", values: [[added.rowId]] }])
  })

  it('ignores blank spacer rows', async () => {
    api.flightRows.push(new Array(FLIGHT_HEADERS.length).fill(''))
    const flights = await repo.readTab(TRIP.id, 'Flights')
    expect(flights).toHaveLength(2)
  })
})

describe('appending a row', () => {
  it('inserts a full-width unformatted row below the header', async () => {
    const saved = await repo.appendRow(TRIP.id, 'Flights', {
      tab: 'Flights',
      airlineFlight: 'UA 837',
      cost: 1050,
      layovers: [],
      departureLegs: [leg('UA 837')],
    })

    const insertBody = api.lastBody(':batchUpdate') as {
      requests: {
        insertDimension?: { range: { startIndex: number; endIndex: number } }
        repeatCell?: {
          range: { startRowIndex: number; endRowIndex: number }
          cell: { userEnteredFormat: Record<string, never> }
          fields: string
        }
      }[]
    }
    expect(insertBody.requests).toEqual([
      { insertDimension: { range: { sheetId: 1, dimension: 'ROWS', startIndex: 1, endIndex: 2 } } },
      {
        repeatCell: {
          range: { sheetId: 1, startRowIndex: 1, endRowIndex: 2 },
          cell: { userEnteredFormat: {} },
          fields: 'userEnteredFormat',
        },
      },
    ])

    const writeCall = api.calls.find((call) => call.url.includes('/values/') && call.options.method === 'PUT')
    expect(writeCall?.url).toContain(encodeURIComponent("'Flights'!A2"))
    const body = writeCall?.options.body as { values: unknown[][] }
    const row = body.values[0]
    const headerIndex = indexHeaders(FLIGHT_HEADERS)
    expect(row[headerIndex.ID]).toBe(saved.rowId)
    expect(row[headerIndex['Departing Flight 1: Airline & Flight #']]).toBe('UA 837')
    expect(row[headerIndex['Cost ($)']]).toBe(1050)
    expect(row[headerIndex['Who booked it']]).toBe('')
    expect(row).toHaveLength(FLIGHT_HEADERS.length)
  })

  it('refuses to append into a tab whose headers were broken', async () => {
    api.flightRows = [['ID', 'URL'], []]
    await expect(
      repo.appendRow(TRIP.id, 'Flights', { tab: 'Flights', airlineFlight: 'X', layovers: [] }),
    ).rejects.toMatchObject({ code: 'SHEET_STRUCTURE_BROKEN' })
  })
})
