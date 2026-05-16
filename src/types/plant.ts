export type Plant = {
  id: string
  name: string
  scientificName?: string
  locationInHome: string
  wateringIntervalDays: number
  lastWateredAt: string
  fertilizingIntervalDays?: number
  lastFertilizedAt?: string
  notes?: string
  nativeRegionName?: string
  nativeCountry?: string
  nativeLatitude?: number
  nativeLongitude?: number
  photoId?: string
  photoDataUrl?: string
}
