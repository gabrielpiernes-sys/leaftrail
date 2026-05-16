import {
  findCommonPlantByName,
  type PlantConfidence,
} from '../data/commonPlants'

export type PlantSearchResult = {
  searchTerm: string
  scientificName?: string
  commonName?: string
  nativeRegionName?: string
  nativeCountry?: string
  nativeLatitude?: number
  nativeLongitude?: number
  confidence: PlantConfidence
  sourceType: 'base local' | 'GBIF'
  careNotes?: string
  note: string
}

type GbifMatchResponse = {
  usageKey?: number
  scientificName?: string
  canonicalName?: string
  confidence?: number
  kingdom?: string
}

type GbifSuggestResponse = Array<{
  key?: number
  scientificName?: string
  canonicalName?: string
  kingdom?: string
}>

type GbifVernacularNameResponse = {
  results?: Array<{
    vernacularName?: string
    language?: string
  }>
}

type TaxonCandidate = {
  key: number
  scientificName: string
}

const GBIF_API_URL = 'https://api.gbif.org/v1'

const fetchJson = async <ResponseBody>(url: URL) => {
  const response = await fetch(url)

  if (!response.ok) {
    throw new Error(`GBIF returned ${response.status}`)
  }

  return (await response.json()) as ResponseBody
}

const isPlantMatch = (match: GbifMatchResponse) =>
  match.usageKey !== undefined &&
  match.kingdom === 'Plantae' &&
  match.scientificName !== undefined &&
  (match.confidence ?? 0) >= 80

const findTaxon = async (searchTerm: string): Promise<TaxonCandidate | null> => {
  const matchUrl = new URL(`${GBIF_API_URL}/species/match`)
  matchUrl.searchParams.set('name', searchTerm)
  matchUrl.searchParams.set('kingdom', 'Plantae')

  const match = await fetchJson<GbifMatchResponse>(matchUrl)

  if (isPlantMatch(match)) {
    return {
      key: match.usageKey as number,
      scientificName: match.canonicalName ?? match.scientificName ?? searchTerm,
    }
  }

  const suggestUrl = new URL(`${GBIF_API_URL}/species/suggest`)
  suggestUrl.searchParams.set('q', searchTerm)
  suggestUrl.searchParams.set('rank', 'SPECIES')
  suggestUrl.searchParams.set('limit', '5')

  const suggestions = await fetchJson<GbifSuggestResponse>(suggestUrl)
  const plantSuggestion = suggestions.find(
    (suggestion) =>
      suggestion.key !== undefined &&
      suggestion.kingdom === 'Plantae' &&
      suggestion.scientificName !== undefined,
  )

  if (!plantSuggestion) {
    return null
  }

  return {
    key: plantSuggestion.key as number,
    scientificName:
      plantSuggestion.canonicalName ??
      plantSuggestion.scientificName ??
      searchTerm,
  }
}

const findCommonName = async (taxonKey: number) => {
  const vernacularNamesUrl = new URL(
    `${GBIF_API_URL}/species/${taxonKey}/vernacularNames`,
  )
  const vernacularNames =
    await fetchJson<GbifVernacularNameResponse>(vernacularNamesUrl)
  const names = vernacularNames.results ?? []
  const preferredName =
    names.find((name) => name.language === 'por') ??
    names.find((name) => name.language === 'eng') ??
    names.find((name) => Boolean(name.vernacularName))

  return preferredName?.vernacularName
}

const searchLocalPlantData = (searchTerm: string): PlantSearchResult | null => {
  const localPlant = findCommonPlantByName(searchTerm)

  if (!localPlant) {
    return null
  }

  const canUseCoordinates = localPlant.confidence !== 'baixa'

  return {
    searchTerm,
    scientificName: localPlant.scientificName,
    commonName: localPlant.commonNames[0],
    nativeRegionName: localPlant.nativeRegionName,
    nativeCountry: localPlant.nativeCountry,
    nativeLatitude: canUseCoordinates ? localPlant.nativeLatitude : undefined,
    nativeLongitude: canUseCoordinates ? localPlant.nativeLongitude : undefined,
    confidence: localPlant.confidence,
    sourceType: localPlant.sourceType,
    careNotes: localPlant.careNotes,
    note: localPlant.originNote,
  }
}

const searchGbifPlantData = async (
  searchTerm: string,
): Promise<PlantSearchResult | null> => {
  const taxon = await findTaxon(searchTerm)

  if (!taxon) {
    return null
  }

  const commonName = await findCommonName(taxon.key).catch(() => undefined)

  return {
    searchTerm,
    scientificName: taxon.scientificName,
    commonName,
    confidence: 'baixa',
    sourceType: 'GBIF',
    note:
      'GBIF encontrou uma identificação taxonômica, mas a origem nativa não foi encontrada com confiança. Preencha origem e coordenadas manualmente.',
  }
}

export const searchPlantData = async (
  searchTerm: string,
): Promise<PlantSearchResult | null> => {
  const normalizedSearchTerm = searchTerm.trim()

  if (!normalizedSearchTerm) {
    return null
  }

  const localPlant = searchLocalPlantData(normalizedSearchTerm)

  if (localPlant) {
    return localPlant
  }

  try {
    return await searchGbifPlantData(normalizedSearchTerm)
  } catch {
    return null
  }
}
