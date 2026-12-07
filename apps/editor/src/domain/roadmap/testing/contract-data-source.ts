/**
 * What only an adapter's data source decides about the shared contract's fixtures
 * (ADR-002, test code only): the id it holds each one by. A fixture names what it holds
 * (`"producta"`, `"k7q2xw"`, `"national"`), and the setup says what that name is in its
 * data source: a spreadsheet holds the name itself, the API a UUID. Every other rule a
 * fixture relies on is one the adapters share.
 */
export interface ContractDataSource {
  /**
   * The id the data source holds a fixture by: a roadmap's items' location, an item, a
   * family, a category or an organisation. The same name always gives the same id, and
   * ids sort as their names do, so a list the data source orders by id keeps a fixture's
   * order when its names are in order.
   */
  readonly id: (name: string) => string
  /**
   * The id a tag of this English name is read back with: a spreadsheet's tags are text
   * alone, `null`; the API's are its tenant's list's own.
   */
  readonly tagId: (en: string) => string | null
}

/** A spreadsheet's: every fixture held by its own name, every tag by text alone. */
export const SPREADSHEET_DATA_SOURCE: ContractDataSource = {
  id: (name) => name,
  tagId: () => null,
}
