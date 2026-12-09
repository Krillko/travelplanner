import type { City } from '../../types'

/** A routing/geocoding backend. ORS for now; Google etc. can be added behind the same interface. */
export interface TravelTimeProvider {
  /** City search for autocomplete. */
  searchCities(text: string, signal?: AbortSignal): Promise<City[]>
  /**
   * Driving time in minutes (unrounded, typical – not live traffic) from each origin to each
   * destination. `null` where no route exists.
   */
  durations(origins: City[], destinations: City[]): Promise<(number | null)[][]>
}
